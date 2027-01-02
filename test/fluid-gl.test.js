import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pick } from '../tools/lib/devices.mjs';
import { precoded } from '../tools/jets-list.mjs';
import {
  createFluidGL,
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
  FLUID_SHADERS,
} from '../src/fluid-gl.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { loop as pageLoop } from '../src/loop.js';
import { shaderCompile } from '../src/shader-compile.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { defineKnob, setKnob, knob, forceKnobs, clearForcedKnobs } from '../src/knobs.js';
import { buildFluidDomain, domainShapeKey, foldPoint, picToDomMatrix, starterSplats, strokeSplats, tcSetRetryMs, tcSigOf, unimodularLatticeRemap, viewSplatRadius } from '../src/fluid-domain.js';
import { computeBrushNormalization } from '../src/fluid-quality.js';
import { CHARTS, CHARTS_MORE } from '../src/chart.js';
import { SPHERE_CHARTS, openingZ } from '../src/sphere-chart.js';
import { EUCLID_WALLPAPERS, flatFit } from '../src/euclid-rosette.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { euclidSubtype, EUCLID_WALLPAPER_CHARTS, EUCLID_FRIEZE_CHARTS, EUCLID_ROSETTE_CHARTS } from '../src/euclid-chart.js';
import { createFluidSphereZoomGL, SPHERE_ZOOM_SHADERS } from '../src/fluid-sphere-zoom-gl.js';
import { createFluidHypZoomGL, HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS } from '../src/fluid-zoom-gl.js';
import { readCuspCadence } from '../src/fluid-gl-cusps.js';
import { createFluidBloomPass, BLOOM_SHADERS } from '../src/fluid-bloom-gl.js';
import { createHoldGL, createSphereHoldGL } from '../src/fluid-hold-gl.js';
import { resolveMaxRenderArea } from '../src/fluid-gl-programs.js';
import { INK_H_FS, INK_H_RIBBON_FS, INK_H_VS, INK_E_FS, INK_TILE } from '../src/fluid-gl-ink.js';
import { ADVECT_DYE_MIDWAY_FS, MACCORMACK_DYE_MIDWAY_FS } from '../src/fluid-shaders-sim.js';
import { jetWellPresets } from '../src/jet-wells.js';
import { buildJets, jetPackets, setJetLook, jetLook, TUNE } from '../src/jets.js';
import { makeModel, parseSignature, cutsOf, doCut, doJoin, setLen, setTw, refresh, shift, settle } from '../src/model.js';
import { mul, tx, rot, apply } from '../src/hyp.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { tcGens, tcPillowAnew, tcRows, tcTurnings } from '../src/tc-kernel.js';
import { offsetsWith } from '../src/tc-group.js';
import { FOLD_AT_HOME_GLSL, FOLD_DYE_GLSL } from '../src/fluid-shaders-common.js';
import { SPARK_UPDATE_FS, SPARK_LIT_FS } from '../src/fluid-shaders-sparks.js';
import { createMockGl, watchPasses, wholeText } from './_gl-mock.js';
import './_links-beside.js';
import { ONE_SQUARE } from './_fluid-card.js';
import { watchFirstDraws } from '../tools/lib/first-draws.mjs';
import { deviceView } from '../src/device-profile.js';
import { inkSide, SOFTER } from '../src/plan-late.js';

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

function checkBalancedDelimiters(src, name) {
  const clean = stripComments(src);
  const stack = [];
  const pairs = { '(': ')', '{': '}', '[': ']' };
  const close = new Set([')', '}', ']']);
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (pairs[ch]) {
      stack.push(pairs[ch]);
    } else if (close.has(ch)) {
      const expected = stack.pop();
      assert.equal(ch, expected, `${name}: mismatched delimiter '${ch}' (expected '${expected}')`);
    }
  }
  assert.equal(stack.length, 0, `${name}: unclosed delimiters ${stack.join('')}`);
}

test('module exports expected constants, factory, and shader registry', () => {
  assert.equal(MAX_FLUID_WALLS, 96);
  assert.equal(MAX_SPLAT_COPIES, 12);
  assert.equal(MAX_BATCH_COPIES, 80);
  assert.equal(MAX_BATCH_JETS, 12);
  assert.equal(typeof createFluidGL, 'function');
  assert.ok(FLUID_SHADERS && typeof FLUID_SHADERS === 'object');
  assert.equal(FLUID_SHADERS.uboName, 'WallBlock');
  assert.equal(FLUID_SHADERS.splatUboName, 'SplatBlock');
  assert.equal(FLUID_SHADERS.maxWalls, MAX_FLUID_WALLS);
  assert.equal(FLUID_SHADERS.maxSplatCopies, 12);
  assert.equal(FLUID_SHADERS.maxBatchCopies, 80);
  assert.equal(FLUID_SHADERS.maxBatchJets, 12);
});

test('all GLSL shaders use valid #version 300 es syntax and consistent uniforms/UBO', () => {
  const shaderEntries = Object.entries(FLUID_SHADERS).filter(([k, v]) => (k.endsWith('_VS') || k.endsWith('_FS')) && typeof v === 'string');
  assert.equal(shaderEntries.length, 26);

  for (const [name, src] of shaderEntries) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: must start with #version 300 es`);
    assert.ok(src.includes('precision highp float;'), `${name}: missing precision highp float`);
    assert.ok(src.includes('precision highp int;'), `${name}: missing precision highp int`);
    assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(src), `${name}: missing void main()`);
    checkBalancedDelimiters(src, name);

    // Must not use WebGL1 legacy tokens
    assert.ok(!/\bgl_FragColor\b/.test(src), `${name}: legacy gl_FragColor used`);
    assert.ok(!/\btexture2D\b/.test(src), `${name}: legacy texture2D used`);
    assert.ok(!/\battribute\b/.test(src), `${name}: legacy attribute used`);
    assert.ok(!/\bvarying\b/.test(src), `${name}: legacy varying used`);

    if (name.endsWith('_VS')) {
      assert.ok(/\bgl_Position\b/.test(src), `${name}: VS must assign gl_Position`);
      assert.ok(/\bgl_VertexID\b/.test(src), `${name}: VS should use gl_VertexID fullscreen triangle`);
    } else {
      assert.ok(/\bout\s+vec4\s+o\s*;/.test(src), `${name}: FS must declare out vec4 o`);
    }
  }

  for (const name of ['BAKE_FOLD_LUT_FS', 'REMAP_FS', 'DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'BAKE_DISPLAY_UV_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('layout(std140) uniform WallBlock'), `${name}: missing WallBlock std140 UBO`);
    assert.ok(src.includes('vec4 uWallW[96];'), `${name}: missing uWallW[96]`);
    assert.ok(src.includes('vec4 uWallInv0[96];'), `${name}: missing uWallInv0[96]`);
    assert.ok(src.includes('vec4 uWallInv1[96];'), `${name}: missing uWallInv1[96]`);
    assert.ok(src.includes('vec4 uWallInv2[96];'), `${name}: missing uWallInv2[96]`);
    assert.ok(src.includes('uniform int uWallCount;'), `${name}: missing uWallCount`);
    assert.ok(src.includes('uniform int uMaxFoldSteps;'), `${name}: missing uMaxFoldSteps`);
  }
  for (const name of ['BATCH_SPLAT_VEL_FS', 'BATCH_SPLAT_DYE_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('layout(std140) uniform SplatBlock'), `${name}: missing SplatBlock std140 UBO`);
    assert.ok(src.includes(`vec4 uBatchQ[${MAX_BATCH_COPIES}];`), `${name}: uBatchQ as long as MAX_BATCH_COPIES`);
    assert.ok(src.includes(`vec4 uBatchV[${MAX_BATCH_COPIES}];`), `${name}: uBatchV as long as MAX_BATCH_COPIES`);
    assert.ok(src.includes(`vec4 uJetColor[${MAX_BATCH_JETS}];`), `${name}: uJetColor as long as MAX_BATCH_JETS`);
    assert.ok(src.includes(`vec4 uJetRange[${MAX_BATCH_JETS}];`), `${name}: uJetRange as long as MAX_BATCH_JETS`);
    assert.doesNotMatch(src, /uBatch[QV]\[(?!80\])\d+\]/, `${name}: no other length written out`);
    const loops = [...src.matchAll(/for \(int i = [^;]+; (?:i < iEnd && )?i < (\d+); i\+\+\)/g)].map((m) => Number(m[1]));
    assert.ok(loops.length >= 2 && loops.every((n) => n === MAX_BATCH_COPIES), `${name}: every loop over the places goes to MAX_BATCH_COPIES (${loops.join(' ')})`);
    assert.doesNotMatch(src, /\$\{/, `${name}: the lengths are filled in`);
  }

  for (const name of ['SPLAT_VEL_FS', 'SPLAT_DYE_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('uniform vec3 uSplatQ[12];'), `${name}: missing uSplatQ[12]`);
    assert.ok(src.includes('uniform float uSplatRadius;'), `${name}: missing uSplatRadius`);
    assert.ok(src.includes('uniform vec2 uSplatUV;'), `${name}: missing uSplatUV`);
    assert.ok(src.includes('lamH(uv, uDomCenter, uDomHalf)'), `${name}: missing lamH(uv, uDomCenter, uDomHalf) local texel scale`);
    assert.ok(src.includes('float texSize'), `${name}: missing texSize local texel floor`);
    assert.ok(src.includes('float rEff = max(uSplatRadius,'), `${name}: missing rEff texel floor`);
  }

  assert.ok(FLUID_SHADERS.MACCORMACK_DYE_FS.includes('uniform sampler2D uDyeHat;'));
  assert.ok(FLUID_SHADERS.MACCORMACK_DYE_FS.includes('clamp(phiCorr, cMin, cMax)'));
  for (const name of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('uniform mat3 uPicToDom;'));
    assert.ok(src.includes('uniform int uChart;'));
    assert.ok(src.includes('uniform vec4 uUhp;'));
    assert.ok(src.includes('uniform float uDark;'));
    assert.ok(src.includes('uniform int uDyeRes;'));
    assert.ok(src.includes('uniform vec2 uDomCenter;'));
    assert.ok(src.includes('uniform vec2 uDomHalf;'));
    assert.ok(src.includes('sampleDyeClamped'));
    assert.ok(src.includes('dFdx(') && src.includes('dFdy('));
    assert.ok(src.includes('dye.rgb / inkAmt'), `${name} must unpremultiply ink color`);
  }
  assert.ok(FLUID_SHADERS.PRESSURE_FS.includes('uniform vec3 uGinv;'));
  assert.ok(FLUID_SHADERS.PRESSURE_FS.includes('uniform vec2 uDomHalf;'));
  assert.ok(FLUID_SHADERS.BAKE_FOLD_LUT_FS.includes('r2Raw >= 0.94 || onBorder'));
  assert.ok(FLUID_SHADERS.BAKE_FOLD_LUT_FS.includes('vec4(-2.0, 0.0, 0.0, 0.0)'));
  assert.ok(FLUID_SHADERS.SYNC_VEL_FS.includes('f.x < -1.5'));
  assert.ok(FLUID_SHADERS.PRESSURE_FS.includes('f.x < -1.5'));
  assert.ok(FLUID_SHADERS.GRAD_SUB_FS.includes('if (sp > 28.0) vel *= 28.0 / sp;') && FLUID_SHADERS.GRAD_SUB_FS.includes('if (!(sp >= 0.0))'));
  assert.ok(FLUID_SHADERS.ADVECT_VEL_FS.includes('if (sp > 28.0) outV *= 28.0 / sp;') && FLUID_SHADERS.ADVECT_VEL_FS.includes('if (!(sp >= 0.0))'));

  // Euclidean symmetry-group & frieze shader hooks
  for (const name of ['SPLAT_VEL_FS', 'SYNC_VEL_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('uniform int uSymCount;'), `${name}: missing uSymCount`);
    assert.ok(src.includes('uniform vec4 uSymM[12];'), `${name}: missing uSymM[12]`);
    assert.ok(src.includes('uniform vec2 uSymT[12];'), `${name}: missing uSymT[12]`);
    assert.ok(src.includes('uniform vec4 uSymA[12];'), `${name}: missing uSymA[12]`);
    assert.ok(src.includes('uniform int uFrieze;'), `${name}: missing uFrieze`);
  }
  for (const name of ['SPLAT_DYE_FS', 'SYNC_DYE_FS', 'DISPLAY_E_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('uniform int uSymCount;'), `${name}: missing uSymCount`);
    assert.ok(src.includes('uniform vec4 uSymM[12];'), `${name}: missing uSymM[12]`);
    assert.ok(src.includes('uniform vec2 uSymT[12];'), `${name}: missing uSymT[12]`);
    assert.ok(src.includes('uniform int uFrieze;'), `${name}: missing uFrieze`);
  }
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform float uStripHalf;'));
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('sampleDyeE'));
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('dye.rgb / inkAmt'), 'DISPLAY_E_FS must unpremultiply ink color');

  for (const name of ['SYNC_VEL_FS', 'SYNC_DYE_FS']) {
    assert.ok(FLUID_SHADERS[name].includes('uFold'), `${name}: missing fold LUT`);
  }

  // Premultiplied RGBA source-over dye splatting (prevents additive blowout & preserves dark ink)
  assert.ok(!FLUID_SHADERS.SPLAT_DYE_FS.includes('col + wSum * uSplatColor'), 'SPLAT_DYE_FS must not use additive blending');
  assert.ok(FLUID_SHADERS.SPLAT_DYE_FS.includes('1.0 - alpha'), 'SPLAT_DYE_FS must blend source-over');
  assert.ok(FLUID_SHADERS.ADVECT_DYE_FS.includes('vec4 outC = uDissip'), 'ADVECT_DYE_FS must preserve alpha');
  assert.ok(FLUID_SHADERS.MACCORMACK_DYE_FS.includes('vec4 outC = uDissip'), 'MACCORMACK_DYE_FS must preserve alpha');
});

test('the Jets print\'s two ways of laying ink: a well is a disc with an edge, and ink seeps in under what is there', () => {
  // (his ask of 4 Dec 2026: "ideally avoid any black space")
  const splat = FLUID_SHADERS.SPLAT_DYE_FS, seep = FLUID_SHADERS.SEEP_DYE_FS;
  assert.ok(splat.includes('uniform float uSplatHard;'));
  assert.ok(splat.includes('hard > 0.5 ? 1.0 - smoothstep(0.42, 1.0, x) : exp(-x)') && splat.includes('splatW(x, uSplatHard)'), 'a well ends at its radius; a stroke and a jet are bells');
  assert.ok(seep.includes('float need = uCap - cur.a;') && seep.includes('if (need <= 0.0) { o = cur; return; }'), 'what holds ink enough is left as it is');
  assert.ok(seep.includes('float add = min(need, uRate * a);'), 'no more than is wanting, and no faster than the ink round it allows');
  assert.ok(seep.includes('cur + add * vec4(sum.rgb / sum.a, 1.0)'), 'the new ink goes under the old, in the colour of the ink round it');
  assert.ok(seep.includes('mode == 1'), 'the seep reads across the edge of the grid (mode == 1)');
});

test('graceful no-op fallback in Node when DOM/WebGL2 is absent', () => {
  for (const arg of [null, undefined, {}]) {
    const f = createFluidGL(arg);
    assert.equal(f.canvas, null);
    assert.equal(f.isReady(), false);
    assert.equal(f.isActive(), false);
    assert.equal(f.isAwake(), false);
    assert.equal(f.step(1 / 60), false);
    assert.equal(f.render({ W: 400, H: 400, dpr: 2 }), false);
    assert.equal(f.redraw(), false);

    assert.doesNotThrow(() => {
      f.setVisible(true);
      f.setDomain({ kind: 'H', walls: [], rBox: 0.9, splatRadius: 0.12 }, { preserve: false });
      f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0] }], color: [1, 0, 0], radius: 0.12 });
      f.burst();
      f.clear();
      f.invalidateSize();
      f.setVisible(false);
    });

    const st = f.stats();
    assert.equal(st.ready, false);
    assert.equal(st.active, false);
    assert.equal(st.format, 'none');
    assert.ok(st.simRes === 128 || st.simRes === 160);
    assert.ok(st.dyeRes === 256 || st.dyeRes === 512);
  }
});

function createMockWebGL2Env({ fboFloatComplete = true, shaders = null } = {}) {
  // This file's copy: programs untagged by default; a float target incomplete when fboFloatComplete is false; uniform blocks bound,
  // uniform buffers uploaded and the wrap modes set are counted.
  const { gl, events } = createMockGl({
    shaders,
    without: ['ONE_MINUS_SRC_ALPHA', 'deleteVertexArray', 'uniform2i'],
    own: (gl, events) => {
      Object.assign(events, { getContextCalls: 0, contextAttrs: null, uniformBlockBindings: 0, uboUploads: 0, wrapModes: [] });
      return {
        FRAMEBUFFER_UNSUPPORTED: 0x8cdd,
        _lastTexInternalFormat: 0,
        uniformBlockBinding: () => { events.uniformBlockBindings++; },
        bufferSubData: () => { events.uboUploads++; },
        texParameteri: (_target, pname, param) => {
          if (pname === gl.TEXTURE_WRAP_S) events.wrapModes.push(param);
        },
        texImage2D: (_target, _lvl, internalFormat) => {
          gl._lastTexInternalFormat = internalFormat;
        },
        checkFramebufferStatus: () => {
          const fmt = gl._lastTexInternalFormat;
          if (!fboFloatComplete && (fmt === gl.RGBA16F || fmt === gl.RG16F || fmt === gl.R16F || fmt === gl.RGBA32F)) {
            return gl.FRAMEBUFFER_UNSUPPORTED;
          }
          return gl.FRAMEBUFFER_COMPLETE;
        },
      };
    },
  });

  const children = [];
  const parent = {
    insertBefore(newEl, refEl) {
      const idx = children.indexOf(refEl);
      if (idx >= 0) children.splice(idx, 0, newEl);
      else children.push(newEl);
    },
  };
  const overlayCanvas = { parentElement: parent, setAttribute() {} };
  children.push(overlayCanvas);

  const listeners = new Map();
  const createdCanvas = {
    className: '',
    width: 0,
    height: 0,
    style: {},
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(type, fn) { listeners.set(type, fn); },
    getContext(kind, attrs) {
      if (kind !== 'webgl2') return null;
      events.getContextCalls++;
      events.contextAttrs = attrs;
      return gl;
    },
  };

  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return createdCanvas;
    },
  };

  return {
    overlayCanvas,
    createdCanvas,
    children,
    events,
    listeners,
    gl,
    restore() {
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
    },
  };
}

/** How many rounds of the pressure the card is asked for: a pass makes one of them, or two (PRESSURE_FS, uRounds). → () => how many since it was last asked */
function countRounds(gl) {
  let rounds = 0; const tell = gl.uniform1i;
  gl.uniform1i = (l, x) => { if (l?.name === 'uRounds') rounds += x; return tell(l, x); };
  return () => { const n = rounds; rounds = 0; return n; };
}

// Shared by the one-pass shutter and the four Riemann sheet programs.
function isEuclidShutter(program) {
  return program?.uniforms.includes('uEuclidChart') && program.uniforms.includes('uNoJit');
}

test('3• Riemann and the other projected Euclidean charts have their shutter drawn with before the first picture; and the sheet of a sphere once one has turned, as it rests', async () => {
  // (since Wed 23 Dec 2026 ahead of the first picture, with the rest of its programs and each in a small picture of its own. Before
  //  that they were linked and drawn with in the first frames at rest, all of them in one: his ask of that day, "drops in frames, hitches")
  const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  // (Riemann's sphere twice: with the sheet of a turning sphere, src/riemann-sheet.js, for whose four programs the first picture
  //  waited too until Mon 28 Dec 2026, and with its flag off, where the one pass has every frame)
  for (const [sig, chart, sheet] of [['3•', 'riemann', true], ['3•', 'riemann', false], ['2222', 'proj'], ['2222', 'riemann', true], ['2222', 'riemann', false], ['∞×', 'ring'], ['2222', 'plane']]) {
    const env = createMockWebGL2Env();
    try {
      resetFlags();
      if (sheet === false) setFlags({ 'fluid.riemannSheet': false });
      const gl = Object.assign(env.gl, { SRGB8_ALPHA8: 0x8c43 }), watch = watchFirstDraws(gl), f = createFluidGL(env.overlayCanvas, { asyncCompile: true });
      const status = gl.checkFramebufferStatus, use = gl.useProgram, draw = gl.drawArrays, enable = gl.enable, disable = gl.disable;
      let clipped = false, shutter = false, asked = 0;
      const draws = [];
      gl.enable = key => { if (key === gl.SCISSOR_TEST) clipped = true; enable(key); };
      gl.disable = key => { if (key === gl.SCISSOR_TEST) clipped = false; disable(key); };
      gl.scissor = () => {};
      gl.useProgram = p => { shutter = isEuclidShutter(p); use(p); };
      gl.drawArrays = (...args) => { if (shutter) draws.push(clipped); draw(...args); };
      gl.checkFramebufferStatus = (...args) => { asked++; return status(...args); };
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false, chart });
      await shaderCompile.whenIdle();
      const warmed = chart === 'plane' ? 0 : 1, ahead = watch.take().filter(({ prog }) => isEuclidShutter(prog));
      assert.equal(ahead.length, warmed, sig + ' ' + chart + (sheet ? ' with the sheet' : '') + ': the program of its shutter is drawn with');
      assert.ok(ahead.every(({ into, clipped }) => into !== 'canvas' && clipped), 'in a picture of its own');
      const args = { W: 936, H: 864, dpr: 2, chart, picToDom: { kind: 'E', Vi: I }, riemannView: I, dark: true }, turn = [Math.cos(0.08), 0, Math.sin(0.08), 0, 1, 0, -Math.sin(0.08), 0, Math.cos(0.08)];
      if (sheet) {
        Object.assign(gl, { SYNC_GPU_COMMANDS_COMPLETE: 1, ALREADY_SIGNALED: 3, fenceSync: () => ({}), clientWaitSync: () => 3, deleteSync() {} });
        for (let n = 0; n < 20; n++) assert.ok(f.render(args));
        assert.deepEqual(watch.take().filter(({ prog }) => isEuclidShutter(prog)), [], 'the sheet is no matter of a sphere that stands');
        assert.ok(f.render({ ...args, before: { Vi: I, riemannView: turn }, taps: 8, open: 2, movingTouch: true }));
        assert.ok(f.stats().flowTaps?.effective >= 8 && !(f.stats().flowTaps.sheet > 0), 'the one pass has the first turn');
        const came = [];
        for (let n = 0; n < 40; n++) { assert.ok(f.render(args)); came.push(watch.take().filter(({ prog, clipped }) => clipped && isEuclidShutter(prog)).length); }
        assert.deepEqual([came.reduce((n, k) => n + k, 0), Math.max(...came)], [4, 1], 'and then it comes, one program in a frame');
      }
      const programs = env.events.programsCompiled;
      draws.length = asked = 0;
      for (let n = 0; n < 4; n++) assert.ok(f.render(args));
      assert.equal(draws.length, 0, 'and none is drawn with again at rest');
      assert.equal(clipped, false);
      assert.equal(f.stats().flowTaps, null, 'a frame at rest is sharp');
      // (the sheets are made at rest, one a frame, and the card is asked for them when it has them)
      assert.equal(asked, 0);
      if (chart === 'riemann') {
        assert.ok(f.render({ ...args, before: { Vi: I, riemannView: turn }, taps: 8, open: 2, movingTouch: true }));
        assert.equal(env.events.programsCompiled, programs, 'no linking under the first touch');
        assert.deepEqual(watch.take().filter(({ prog }) => isEuclidShutter(prog)), [], 'nor a first draw with any of them');
        assert.equal(asked, 0, 'nor a question');
        // (the one pass draws the entire picture; the sheet paints its boxes, clipped to them, and then the entire picture)
        const real = draws;
        assert.ok(real.length >= (sheet ? 2 : 1) && real.length <= (sheet ? 3 : 1) && real.at(-1) === false && real.slice(0, -1).every(Boolean), 'the real exposure uses the warmed programs, the last on the entire picture: ' + JSON.stringify(real));
        assert.ok(f.stats().flowTaps?.effective >= 8);
        assert.equal(f.stats().flowTaps.sheet > 0, !!sheet, 'the sheet has the frame where its flag is on, and the one pass where it is off');
      }
    } finally { resetFlags(); env.restore(); }
  }
});

test('an early drag is drawn sharp while the projected shutter links and is drawn with, one program at a time, and no other is made for the meantime', async () => {
  // (with the sheet of a turning Riemann sphere, whose four programs come the same way, and without)
  for (const sheet of [true, false]) {
    const env = createMockWebGL2Env();
    try {
      resetFlags();
      if (!sheet) setFlags({ 'fluid.riemannSheet': false });
      const gl = env.gl, watch = watchFirstDraws(gl), f = createFluidGL(env.overlayCanvas, { asyncCompile: true });
      let complete = true, polls = 0, waits = 0, links = 0, frame = 0;
      const query = gl.getProgramParameter;
      gl.getExtension = name => name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91B1 } : {};
      gl.getProgramParameter = (p, key) => {
        if (key === 0x91B1) { if (isEuclidShutter(p)) polls++; return complete; }
        if (key === gl.LINK_STATUS && isEuclidShutter(p)) { if (!complete) waits++; links++; }
        return query(p, key);
      };
      // (the card is through with what it was given in a frame by the next one; ahead of the first picture, at once)
      Object.assign(gl, { scissor() {}, SYNC_GPU_COMMANDS_COMPLETE: 1, ALREADY_SIGNALED: 3, fenceSync: () => ({ frame }), clientWaitSync: (sync) => (!frame || sync.frame < frame ? 3 : 2), deleteSync() {} });
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature('3•'))), { preserve: false, burst: false, chart: 'plane' });
      await shaderCompile.whenIdle();
      const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], c = Math.cos(0.1), s = Math.sin(0.1);
      const args = { W: 936, H: 864, dpr: 2, chart: 'plane', picToDom: { kind: 'E', Vi: I }, riemannView: I, dark: true };
      const drag = { ...args, chart: 'riemann', before: { Vi: I, riemannView: [c, 0, s, 0, 1, 0, -s, 0, c] }, taps: 8, open: 2, movingTouch: true };
      assert.ok(f.render(args));
      assert.equal(links, 0, 'the plane has no use for them');
      complete = false;
      watch.take();
      // the chart is changed under the hand: what a frame begins, and what it does with one that is linked
      const eachFrame = (frames) => {
        const most = { begun: 0, links: 0, drawn: 0 };
        for (let i = 0; i < frames; i++) {
          const was = env.events.programsCompiled, wasLinks = links;
          frame++;
          assert.ok(f.render(drag));
          most.begun = Math.max(most.begun, env.events.programsCompiled - was);
          most.links = Math.max(most.links, links - wasLinks);
          most.drawn = Math.max(most.drawn, watch.take().filter(({ clipped }) => clipped).length);
        }
        return most;
      };
      assert.deepEqual(eachFrame(20), { begun: 1, links: 0, drawn: 0 }, 'one is begun in a frame, and none is waited for');
      assert.equal(waits, 0);
      assert.ok(polls > 0 && f.stats().flowTaps?.effective === 1 && !(f.stats().flowTaps.sheet > 0));
      complete = true;
      // (a card that links beside its line has as many at once as leave a hand free, and the others as those are through: card-programs.js, hasHand)
      const { begun, ...then } = eachFrame(36);
      assert.deepEqual([then, begun <= 1], [{ links: 1, drawn: 1 }, true], 'then one is taken in a frame, and drawn with');
      assert.equal(waits, 0);
      // (the one pass's, the upsampler, and the sheet's four, each asked once; and the sheet has the frames from there on)
      assert.equal(links, sheet ? 5 : 1);
      assert.ok(f.stats().flowTaps?.effective > 8);
      assert.equal(f.stats().flowTaps.sheet > 0, sheet);
    } finally { resetFlags(); env.restore(); }
  }
});

test('lazy WebGL2 setup, domain baking, simulation step, render, and context loss with mock DOM/GL', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const f = createFluidGL(env.overlayCanvas);
    // Canvas inserted before overlayCanvas, initially hidden, ZERO WebGL2 context created yet
    assert.equal(env.children[0], env.createdCanvas);
    assert.equal(env.children[1], env.overlayCanvas);
    assert.equal(env.createdCanvas.className, 'fluid-gl');
    assert.equal(env.createdCanvas.getAttribute('aria-hidden'), 'true');
    assert.equal(env.createdCanvas.getAttribute('data-ss-comments'), 'off');
    assert.equal(env.createdCanvas.style.visibility, 'hidden');
    assert.equal(env.events.getContextCalls, 0);
    assert.equal(f.isReady(), false);
    assert.equal(f.isActive(), false);

    // Activate: creates WebGL2 context with required attributes
    f.setVisible(true);
    assert.equal(env.events.getContextCalls, 1);
    assert.deepEqual(env.events.contextAttrs, {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    assert.equal(f.isReady(), true);
    assert.equal(f.isActive(), true);
    assert.equal(env.createdCanvas.style.visibility, '');
    // Lightweight init compiles 0 2D shaders upfront (so spherical domains skip all 2D H/E shaders & FBOs!)
    assert.equal(env.events.programsCompiled, 0);
    assert.equal(f.stats().format, 'R16F/RG16F/RGBA16F');

    // Set hyperbolic domain (preserve: false) -> lazily batch-compiles 22 active 2D+remap+spark programs, uploads walls, bakes fold LUTs, triggers fallback burst
    // (the ink's folding, which a piece that turns under a hand takes, is one of the first since Wed 23 Dec 2026; the program that mended the ink is none since Thu 31 Dec)
    const wall = {
      w: [0.5, 0, Math.hypot(1, 0.5)],
      g: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      gInv: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      flip: false,
    };
    const hDomain = { kind: 'H', walls: [wall], rBox: 0.9, splatRadius: 0.14 };
    f.setDomain(hDomain, { preserve: false });
    assert.equal(env.events.programsCompiled, 22);
    assert.equal(env.events.uniformBlockBindings, 7, 'the walls, the pushes, and the ink by its tiles');
    assert.deepEqual(f.stats().domHalf, [0.9, 0.9]);
    f.setDomain({ ...hDomain, domCenter: [0.01, 0.3], domHalf: [0.27, 0.64] }, { preserve: true, remapM: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    assert.deepEqual(f.stats().domCenter, [0.01, 0.3]);
    assert.deepEqual(f.stats().domHalf, [0.27, 0.64]);
    assert.ok(env.events.uboUploads >= 1);
    assert.equal(f.isAwake(), true);

    // Step and render across all the charts & day/night
    assert.equal(f.step(1 / 60), true);
    for (const chart of CHARTS) {
      for (const dark of [false, true]) {
        assert.equal(
          f.render({
            W: 400,
            H: 400,
            dpr: 2,
            chart,
            uhpAngle: 0.2,
            picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1], flip: false },
            dark,
          }),
          true,
        );
      }
    }
    assert.equal(f.redraw(), true);

    // Preserve domain with remapM -> runs REMAP_FS
    const drawsBefore = env.events.drawArraysCalls;
    f.setDomain({ ...hDomain, rBox: 0.92 }, { preserve: true, remapM: [1, 0, 0, 0, 1, 0, 0, 0, 1] });
    assert.ok(env.events.drawArraysCalls > drawsBefore);

    // Flat 2222 domain -> sets REPEAT wrap and renders
    f.setDomain({
      kind: 'E',
      e1: [2, 0],
      e2: [0, 1],
      inv: [0.5, 0, 0, 1],
      Ginv: [0.25, 0, 1],
      splatRadius: 0.14,
    }, { preserve: false });
    assert.ok(env.events.wrapModes.includes(env.gl.REPEAT));
    assert.equal(f.step(1 / 60), true);
    assert.equal(
      f.render({ W: 400, H: 400, dpr: 2, picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, dark: true }),
      true,
    );

    // Awake settles after idle stepping and wakes immediately on queueSplat / burst
    for (let i = 0; i < 1300; i++) f.step(1 / 60);
    assert.equal(f.isAwake(), false);
    f.queueSplat({ kind: 'E', uv: [0.3, 0.4], v: [2, 1], color: [0.2, 0.9, 0.8], radius: 0.14 });
    assert.equal(f.isAwake(), true);
    f.clear();
    assert.equal(f.isAwake(), false);

    // WebGL context loss & restoration
    let prevented = false;
    env.listeners.get('webglcontextlost')({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(f.isReady(), false);
    assert.equal(f.isActive(), false);
    assert.equal(env.createdCanvas.style.visibility, 'hidden');

    env.listeners.get('webglcontextrestored')();
    assert.equal(f.isReady(), true);
    assert.equal(f.isActive(), true);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('a fluid shown again, or opened on another surface, while its graphics context is lost is made when the context comes back, in half floats and with its buffers', () => {
  // (until Tue 22 Dec 2026 it was made at once, on the lost context, where every format is refused: 8 bits an ink and no
  // buffers for the walls and the strokes, for as long as the page stood)
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const { gl } = env, status = gl.checkFramebufferStatus, buffer = gl.createBuffer, f = createFluidGL(env.overlayCanvas);
    let lost = false, onLost = 0;
    gl.checkFramebufferStatus = (...a) => (lost ? 0 : status(...a));
    gl.createBuffer = (...a) => { if (lost) { onLost++; return null; } return buffer(...a); };
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*2223'))));
    assert.equal(f.stats().format, 'R16F/RG16F/RGBA16F');
    lost = true;
    env.listeners.get('webglcontextlost')({ preventDefault() {} });
    f.setVisible(false); f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*237'))));
    assert.equal(f.isReady(), false, 'nothing is ready on a lost context');
    assert.equal(onLost, 0, 'and nothing is asked of it');
    lost = false;
    env.listeners.get('webglcontextrestored')();
    assert.equal(f.isReady(), true);
    assert.equal(f.isActive(), true);
    assert.equal(f.stats().format, 'R16F/RG16F/RGBA16F', 'the ink and the flow are in half floats again');
    assert.equal(f.stats().mode, 'H');
    // (put away while it was lost: not shown when it comes back, and there when it is asked for)
    lost = true; env.listeners.get('webglcontextlost')({ preventDefault() {} }); f.setVisible(false);
    lost = false; env.listeners.get('webglcontextrestored')();
    assert.equal(f.isActive(), false);
    f.setVisible(true);
    assert.equal(f.isActive(), true);
    assert.equal(f.stats().format, 'R16F/RG16F/RGBA16F');
  } finally { resetFlags(); env.restore(); }
});

test('a context that was lost and has come back is handed nothing of the one that went: no program, picture, target or array of before', () => {
  // (until Tue 22 Dec 2026 the small picture of the ink's light went on with its program and its target of before, which the card
  // refuses: the pass drew over the canvas, a square of the bare ink beside the disc, and the disc read a picture that was gone)
  for (const [sig, chart] of [['*2223', 'disc'], ['*2223', 'uhp'], ['oo', 'disc'], ['*23∞', 'disc'], ['*632', 'plane'], ['*442', 'riemann'], ['*532', 'globe']]) {
    const env = createMockWebGL2Env({ fboFloatComplete: true }), { gl } = env;
    try {
      gl.LINEAR_MIPMAP_LINEAR = 0x2703;
      for (const name of ['generateMipmap', 'scissor']) if (!gl[name]) gl[name] = () => {};
      let life = 1;
      const from = new WeakMap(), stale = new Set();
      for (const what of ['Program', 'Texture', 'Framebuffer', 'VertexArray', 'Buffer']) { const make = gl[`create${what}`]; if (make) gl[`create${what}`] = (...a) => { const o = make(...a) || {}; from.set(o, life); return o; }; }
      for (const [name, at] of [['useProgram', 0], ['bindTexture', 1], ['bindFramebuffer', 1], ['bindVertexArray', 0], ['bindBuffer', 1], ['bindBufferBase', 2]]) { const use = gl[name]; gl[name] = (...a) => { const o = a[at]; if (o && typeof o === 'object' && from.has(o) && from.get(o) !== life) stale.add(name); return use && use(...a); }; }
      const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), f = createFluidGL(env.overlayCanvas);
      f.setVisible(true); f.setDomain(d, { burst: false });
      const pic = m.kind === 'H' ? picToDomMatrix(m, d) : { kind: m.kind, Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1], view: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
      const play = (n) => { for (let i = 0; i < n; i++) { f.step(1 / 60, { playing: true }); f.render({ W: 700, H: 560, dpr: 2, chart, picToDom: pic, jets: true, playing: true, dark: true, ...(chart === 'riemann' ? { riemannView: [1, 0, 0, 0, 0, -1, 0, 1, 0] } : null) }); } };
      play(12);
      assert.deepEqual([...stale], [], `${sig} ${chart}: before the loss`);
      env.listeners.get('webglcontextlost')({ preventDefault() {} });
      life = 2; stale.clear();
      env.listeners.get('webglcontextrestored')();
      play(12);
      assert.deepEqual([...stale], [], `${sig} ${chart}: the new context was handed what the old one had`);
    } finally { resetFlags(); env.restore(); }
  }
});

test('falls back cleanly to RGBA8 when float FBO probing fails', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: false });
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(f.isReady(), true);
    assert.equal(f.stats().format, 'RGBA8');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('classifies phone vs iPad/tablet vs desktop resolutions cleanly', () => {
  const prevWindow = globalThis.window;
  const prevScreen = globalThis.screen;
  try {
    // iPad (834x1194, pointer: coarse) -> tablet: 512 dyeRes, 160 simRes, touch DRS active
    globalThis.screen = { width: 834, height: 1194 };
    globalThis.window = {
      innerWidth: 834,
      innerHeight: 1194,
      matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
    };
    const ipadStats = createFluidGL(null).stats();
    assert.equal(ipadStats.isPhone, false);
    assert.equal(ipadStats.isMobile, true);
    assert.equal(ipadStats.simRes, 160);
    assert.equal(ipadStats.dyeRes, 512);
    assert.equal(ipadStats.pressureIters, 14);
    assert.equal(ipadStats.maxFoldSteps, 40);

    // Phone (390x844, pointer: coarse) -> phone: 256 dyeRes, 128 simRes
    globalThis.screen = { width: 390, height: 844 };
    globalThis.window = {
      innerWidth: 390,
      innerHeight: 844,
      matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
    };
    const phoneStats = createFluidGL(null).stats();
    assert.equal(phoneStats.isPhone, true);
    assert.equal(phoneStats.isMobile, true);
    assert.equal(phoneStats.simRes, 128);
    assert.equal(phoneStats.dyeRes, 256);
    assert.equal(phoneStats.pressureIters, 10);
    assert.equal(phoneStats.maxFoldSteps, 28);

    // Desktop (1440x900, pointer: fine) -> desktop: 512 dyeRes, 160 simRes, non-touch
    globalThis.screen = { width: 1440, height: 900 };
    globalThis.window = {
      innerWidth: 1440,
      innerHeight: 900,
      matchMedia: () => ({ matches: false }),
    };
    const deskStats = createFluidGL(null).stats();
    assert.equal(deskStats.isPhone, false);
    assert.equal(deskStats.isMobile, false);
    assert.equal(deskStats.simRes, 160);
    assert.equal(deskStats.dyeRes, 512);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevScreen === undefined) delete globalThis.screen;
    else globalThis.screen = prevScreen;
  }
});

test('a late layout still prepares the H shutter\'s outputs before the first gesture', async () => {
  // (the light of the two passes, and the picture that is shown. Since Wed 23 Dec 2026 in small pictures of their formats, and
  //  not on the canvas: a picture that is held there while these are made would go. The display paints the first of the two alone since Wed 30 Dec 2026: what is drawn sharp is drawn from its places, fluid-display-hyp-uv.js)
  for (const [sig, w, h] of [['3333', 0, 0], ['*642', 44, 44], ['23i', 1524, 929]]) {
    const env = createMockWebGL2Env();
    try {
      const { gl, overlayCanvas } = env, watch = watchFirstDraws(gl);
      gl.scissor = () => {};
      Object.assign(gl, { SRGB8_ALPHA8: 0x8c43 });
      const f = createFluidGL(overlayCanvas, { asyncCompile: true });
      f.setVisible(true);
      const m = makeModel(sig), dom = buildFluidDomain(m);
      f.setDomain(dom, { burst: false });
      f.invalidateSize();
      Object.assign(overlayCanvas, { width: w, height: h });
      await shaderCompile.whenIdle();
      const outputs = () => watch.take().flatMap(({ prog, into, clipped }) => (prog.uniforms.includes('uOpaqueRim') ? [['display', into, clipped]] : prog.uniforms.includes('uRadiusStep') ? [['flow', into, clipped]] : []));
      assert.deepEqual(outputs(), [['display', String(gl.SRGB8_ALPHA8), true], ['flow', String(gl.SRGB8_ALPHA8), true], ['flow', String(gl.RGBA8), true]], sig);
      const opts = { W: 1524, H: 929, dpr: 2, chart: 'disc', picToDom: picToDomMatrix(m, dom) };
      assert.ok(f.render(opts));
      assert.ok(f.render(opts));
      assert.deepEqual(outputs().filter(([, , clipped]) => clipped), [], 'no repeated shutter preparation in the live frame');
    } finally { env.restore(); }
  }
});

test('async H startup stays busy until the card is through with every first draw, and cancels on context loss', async () => {
  for (const loss of [false, true]) {
    const env = createMockWebGL2Env();
    try {
      let done = 0, told = 0, released = 0, early = 0, issued, f = null;
      const inFlight = new Set(), sent = new Promise(resolve => { issued = resolve; });
      const watch = watchFirstDraws(env.gl);
      Object.assign(env.gl, {
        SYNC_GPU_COMMANDS_COMPLETE: 1, TIMEOUT_EXPIRED: 2, ALREADY_SIGNALED: 3, scissor() {},
        // (each turn of them ends when it has been asked after twice, and nothing else is asked of the card before that)
        fenceSync: () => { const sync = { polls: 0 }; inFlight.add(sync); told++; issued(); return sync; },
        clientWaitSync: (sync) => { if (f.isShadersReady()) early++; if (++sync.polls < 2) return 2; inFlight.delete(sync); return 3; },
        deleteSync: () => { released++; },
      });
      const query = env.gl.getProgramParameter;
      env.gl.getProgramParameter = (p, key) => { if (key === env.gl.LINK_STATUS && inFlight.size) early++; return query(p, key); };
      f = createFluidGL(env.overlayCanvas, { asyncCompile: true, onReady: () => done++ });
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel('3333')), { burst: false });
      const idle = shaderCompile.whenIdle();
      await sent;
      assert.equal(f.isShadersReady(), false);
      assert.ok(f.isCompiling());
      if (loss) env.listeners.get('webglcontextlost')({ preventDefault() {} });
      await idle;
      assert.equal(f.isShadersReady(), !loss);
      assert.equal(done, loss ? 0 : 1);
      assert.equal(early, 0, 'ready only after the last, and no question while the card is at one');
      assert.equal(inFlight.size, loss ? 1 : 0);
      if (!loss) assert.equal(released, told);
      assert.ok(loss || watch.take().length > 20, 'every program of a first picture has been drawn with');
    } finally { env.restore(); }
  }
});

test('late shader batches cannot switch the fluid back to a replaced domain', async () => {
  const env = createMockWebGL2Env();
  try {
    const f = createFluidGL(env.overlayCanvas, { asyncCompile: true });
    f.setVisible(true);
    // Both the first batch and a later batch for a new geometry can finish
    // after the user has picked a different, immediately accepted domain.
    for (const [pending, chosen] of [['*2223', '*532'], ['*632', '*2223']]) {
      f.setDomain(buildFluidDomain(makeModel(pending)), { burst: false });
      assert.ok(f.isCompiling(), pending);
      const next = buildFluidDomain(makeModel(chosen));
      f.setDomain(next, { burst: false });
      assert.equal(f.stats().mode, next.kind);
      await shaderCompile.whenIdle();
      assert.equal(f.stats().mode, next.kind, pending + ' → ' + chosen);
      assert.ok(f.isShadersReady(), chosen);
      assert.ok(f.step(1 / 60), chosen);
    }
  } finally { env.restore(); }
});

test('handles E wallpapers, E friezes, S spherical LUTs, and H elementary/half-funnels in mock WebGL2', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(f.isReady(), true);

    for (const sig of ['*632', '442', '*22i', '22i', '*532', '222', '1', 'ff', '*|*|*']) {
      const m = makeModel(parseSignature(sig));
      const dom = buildFluidDomain(m);
      assert.ok(dom, `expected non-null domain for ${sig}`);
      f.setDomain(dom, { preserve: false });
      const stNow = f.stats();
      assert.equal(stNow.mode, dom.kind);
      if (dom.kind === 'S') {
        assert.equal(stNow.sphereSolver, 'cubemap');
        assert.equal(stNow.dyeRes, 1024);
        assert.equal(stNow.sphereSimFaceRes, dom.group.length >= 24 ? 208 : dom.group.length >= 4 ? 160 : 96);
        assert.equal(stNow.sphereDyeFaceRes, 512);
      }

      const bursts = starterSplats(dom, 3, { scale: 200 });
      for (const pkt of bursts) f.queueSplat(pkt);
      const st = dom.kind === 'S'
        ? strokeSplats(m, dom, { p: [0, 0, 1] }, { p: [0.15, 0.1, 0.983] }, [0.2, 0.8, 0.9])
        : strokeSplats(m, dom, { p: [0.05, 0.02, 1] }, { p: [0.2, 0.14, 1] }, [0.2, 0.8, 0.9], { scale: 200 });
      for (const pkt of st) f.queueSplat(pkt);

      const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
      const okStep = f.step(1 / 60, { stepClock });
      assert.equal(okStep, true, `${sig}: step failed`);
      assert.deepEqual(stepClock, { ms: 1000 / 60, steps: 1, childMs: 0, childSteps: 0 }, sig);
      const p2d = picToDomMatrix(m, dom);
      const okRender = f.render({ W: 800, H: 600, dpr: 1, chart: 'disc', picToDom: p2d, dark: false });
      assert.equal(okRender, true, `${sig}: render failed`);
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

// (a flat or a hyperbolic piece has carried its ink and its flow over since 11 Dec 2026. A ball's were swept, for the piece's key has the
//  number of the assignment in it, and where fewer symmetries cost nothing the flow may have a coarser grid, 432 and 222: the Jets went black at
//  each press in the card and took 1 to 4 s to come back, for the loop took the ink for kept and laid none. Fri 25 Dec 2026)
test('an assignment put on, changed or taken off sweeps no ink off a ball, and its flow goes on, on another grid too: every ball of the catalogue', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    // the cubes, each with the side of its faces; which of them are swept once something was drawn there (a pass over a whole grid empties it
    // first: a clear that a draw follows sweeps nothing); and what each pass reads and writes
    const { gl } = env, was = { ...gl }, bound = new Map(), cubes = new Map(), onto = new Map();
    let unit = 0, fbo = null, begun = null, swept = [], passes = [], changes = 0, others = 0;
    const sweep = () => { if (begun?.drawn) { swept.push(begun); begun.drawn = false; } begun = null; };
    Object.assign(gl, {
      activeTexture: (u) => { unit = u - gl.TEXTURE0; },
      bindTexture: (target, tex) => { if (target === gl.TEXTURE_CUBE_MAP) bound.set(unit, tex); },
      texImage2D: (...a) => { if (a[0] >= gl.TEXTURE_CUBE_MAP_POSITIVE_X) cubes.set(bound.get(unit), { side: a[3], colors: a[2] === gl.RGBA16F }); return was.texImage2D(...a); },
      framebufferTexture2D: (_target, _at, _face, tex) => { onto.set(fbo, tex); },
      bindFramebuffer: (_target, to) => { sweep(); fbo = to; },
      clear: () => { begun = cubes.get(onto.get(fbo)) || null; },
      drawArrays: (...a) => {
        const into = cubes.get(onto.get(fbo));
        begun = null;
        if (into) { into.drawn = true; passes.push({ into, reads: [...bound.values()].map((tex) => cubes.get(tex)).filter(Boolean) }); }
        return was.drawArrays(...a);
      },
    });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    for (const sig of precoded()) {
      const m = makeModel(parseSignature(sig));
      if (m.kind !== 'S') continue;
      tcClear();
      const base = buildFluidDomain(m), rows = tcRows(base, 0), k = tcGens(base, 0).length, none = new Array(k).fill(0);
      const offsets = [2, 3, 4, 5].flatMap((n) => none.map((_, i) => ({ n, d: offsetsWith(rows, none, n, i, 1) }))).find(({ d }) => d && d.some(Boolean));
      f.setDomain(base, { preserve: false, burst: false });
      f.step(1 / 60);
      const put = (what) => {
        if (what) tcSet({ sig: tcSigOf(m), set: 0, generic: false, perms: [], n: 1, col: none, m: 1, time: none, rev: [], ...what }); else tcClear();
        const { sphereSimFaceRes: side, sphereDyeFaceRes: ink } = f.stats(), name = `${sig}, ${what ? JSON.stringify(what) : 'nothing on'}`;
        const made = env.events.programsCompiled;
        swept = []; passes = [];
        f.setDomain(buildFluidDomain(m), { preserve: true, burst: false });
        sweep();
        assert.equal(env.events.programsCompiled, made, `${name}: programs made in the frame of the press`);
        const carried = passes;
        f.step(1 / 60);
        const now = f.stats().sphereSimFaceRes;
        assert.ok(ink !== side && ink !== now, `${name}: the ink's faces and the flow's are told apart by their sides`);
        assert.deepEqual(swept.filter((c) => c.colors), [], `${name}: neither ink nor flow is swept`);
        if (now !== side) {
          others++;
          assert.ok(carried.some(({ into, reads }) => into.colors && into.side === now && reads.some((c) => c.colors && c.side === side)), `${name}: the flow is carried over from faces of ${side} to those of ${now}`);
        } else assert.deepEqual(swept, [], `${name}: nor is its pressure`);
        changes++;
      };
      if (offsets) { put({ n: offsets.n, col: offsets.d }); put({ m: offsets.n, time: offsets.d }); }
      const rev = tcTurnings(base, 0).list[1];
      if (rev) put({ m: 2, rev });
      put(null);
      swept = [];
      f.setDomain(base, { preserve: false, burst: false });
      sweep();
      assert.ok(swept.some((c) => c.colors && c.side === f.stats().sphereDyeFaceRes), `${sig}: where the loop has it made anew the ink is swept`);
    }
    assert.ok(changes >= 90 && others >= 20, `${changes} changes, ${others} of them to another grid`);
  } finally {
    tcClear();
    resetFlags();
    env.restore();
  }
});

// (the passes over the whole picture, which lay the ink where a card will not have the tiles: fluid-gl-ink.test.js)
test('Euclidean splats trim only trailing zero velocities and keep all dye ranges per batch', () => {
  const env = createMockWebGL2Env();
  try {
    setFlags({ 'fluid.batchSplat': true, 'fluid.inkTiles': false });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    function check(key, packets, expected, dyeOnly = false) {
      const domain = buildFluidDomain(makeModel(parseSignature(key)));
      f.setDomain(domain, { preserve: false, burst: false });
      const n = domain.syms.length;
      const batches = [];
      const col = MAX_BATCH_COPIES * 8, range = col + MAX_BATCH_JETS * 4;
      env.gl.bufferSubData = (_, offset, data) => {
        if (data.length === range + MAX_BATCH_JETS * 4) batches.push({ buf: data.slice(), velocity: 0 });
      };
      env.gl.uniform1i = (loc, value) => {
        if (loc?.name === 'uBatchCount') batches.at(-1).velocity = value;
        if (loc?.name === 'uJetCount' && loc.p.uniforms.includes('uFoldDye')) batches.at(-1).dye = value;
      };
      for (const p of packets) f.queueSplat({ kind: 'E', uv: [0.5, 0.2], v: [1, -2], inkOnly: p === 'w' });
      f.step(1 / 60, { dyeOnly });
      assert.deepEqual(batches.map(b => [b.velocity, b.dye]), expected);
      let packet = 0;
      for (const { buf, velocity, dye } of batches) {
        for (let i = 0; i < dye; i++) {
          assert.equal(buf[col + 4 * i + 3], packets[packet++] === 'w' ? 1 : 0);
          assert.equal(buf[range + 4 * i], i * n);
          assert.equal(buf[range + 4 * i + 1], (i + 1) * n);
        }
        if (!dyeOnly) for (let i = velocity; i < n * dye; i++) {
          const v = 4 * (MAX_BATCH_COPIES + i);
          assert.deepEqual([buf[v], buf[v + 1]], [0, 0]);
        }
      }
      assert.equal(packet, packets.length);
    }
    check('*ii', 'jjjjjjjjwwwwww', [[16, 12], [0, 2]]); // jet limit
    setFlags({ 'fluid.fusePasses': false });
    check('4*2', 'wjwjwwwwwwjw', [[32, 10], [8, 2]]); // copy limit
    check('4*2', 'wwj', [[24, 3]]);
    check('4*2', 'jww', [[0, 3]], true);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('batchSplat, fusePasses, and fastDisplay cut FBO passes and cache static hyperbolic uvDom', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const drawVerts = [];
  const origDraw = env.gl.drawArrays;
  env.gl.drawArrays = (mode, first, count) => {
    drawVerts.push(count);
    return origDraw(mode, first, count);
  };
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('3333'));
    const dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });

    const queueFourJets = () => {
      for (let j = 0; j < 4; j++) {
        f.queueSplat({
          kind: 'H',
          copies: [{ q: [0.1 * j, 0.05, Math.hypot(1, 0.1 * j, 0.05)], v: [1.5, -0.5] }],
          color: [0.2, 0.6, 0.9],
          radius: 0.08,
          dyeRadius: 0.06,
        });
      }
    };

    // Baseline: batchSplat=0, fusePasses=0, roundsTogether=0 -> 35 FBO passes (10 splat + 21 pressure + 4 advect; two more until Thu 31 Dec 2026, when the ink at rest went in two passes)
    setFlags({ 'fluid.batchSplat': false, 'fluid.fusePasses': false, 'fluid.roundsTogether': false });
    queueFourJets();
    let before = env.events.drawArraysCalls;
    f.step(1 / 60);
    const passesUnopt = env.events.drawArraysCalls - before;
    assert.equal(passesUnopt, 35);

    // Optimized: batchSplat=1, fusePasses=1 -> 22 FBO passes (2 splat + 18 pressure + 2 advect); and 15 with two of the pressure's 14 rounds to a pass (since Sun 27 Dec 2026)
    setFlags({ 'fluid.batchSplat': true, 'fluid.fusePasses': true });
    queueFourJets();
    before = env.events.drawArraysCalls;
    f.step(1 / 60);
    assert.equal(env.events.drawArraysCalls - before, 22);
    setFlags({ 'fluid.roundsTogether': true });
    const rounds = countRounds(env.gl);
    queueFourJets();
    before = env.events.drawArraysCalls;
    f.step(1 / 60);
    assert.deepEqual([env.events.drawArraysCalls - before, rounds()], [15, 14]);

    // 12 jets still batch into 2 passes (all <= 64 copies)
    for (let k = 0; k < 3; k++) queueFourJets();
    before = env.events.drawArraysCalls;
    f.step(1 / 60);
    assert.deepEqual([env.events.drawArraysCalls - before, rounds()], [15, 14]);

    // fastDisplay uses 12-gon chord mesh (30 verts), UHP quad (6 verts), and caches static uvDom right on frame 1 of a fresh domain!
    // Isolate fastDisplay draw count by disabling hypZoom (which now legitimately activates on UHP top at 800x600).
    setFlags({ 'fluid.bloom': false, 'fluid.hypZoom': false });
    const p2d = picToDomMatrix(m, dom);
    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [30, 30]); // frame 1 of fresh domain: bake uvDom FBO + cached draw (inside GRACE_FRAMES!)
    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [30]); // frame 2: cached draw only (zero fold!)
    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [30]); // frame 3: cached draw only (zero fold!)

    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'uhp', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [3, 3, 6, 6]); // frame 1 of UHP upgrades dyeRes 512 -> 1024 (2 remap draws) + bake UHP displayUvFbo + cached UHP quad
    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'uhp', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [6]); // frame 2: cached UHP quad only
    drawVerts.length = 0;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'uhp', picToDom: p2d, dark: false });
    assert.deepEqual(drawVerts, [6]); // frame 3: cached UHP bounding quad only
  } finally {
    resetFlags();
    env.restore();
  }
});

for (const [programme, name] of [['waves', 'Ripples'], ['fields', 'Waves']]) test(`each flat and elementary ${name} slider step reaches the picture, including while paused`, () => {
  const env = createMockWebGL2Env();
  try {
    for (const slack of [false, true]) {
      setFlags({ 'fluid.deferSliderDomain': true, 'fluid.sliderDomainSlack': slack });
      for (const sig of [...EUCLID_WALLPAPERS, '2222', 'ff', 'fx', 'f*']) {
        const m = makeModel(parseSignature(sig));
        if (m.euclid && !m.st.dim) continue;
        const loop = createFluidLoop({
          canvas: env.overlayCanvas,
          getModel: () => m, getPrintKind: () => 'jets', getProgramme: () => programme,
          getChartKind: () => m.kind === 'E' ? 'plane' : 'disc',
          getUhpAngle: () => 0, isDark: () => false, isShown2: () => true,
          isDecomposing: () => true, isPrintPaused: () => true,
          getDisc: () => ({ stop() {} }), request() {}, later() {},
        });
        loop.applyOnLoad(0.25);
        const base = m.kind === 'E' ? m.st.len : m.st.cuts[1].len;
        for (let i = 1; i <= 12; i++) {
          setLen(m, 1, base + i * 0.01);
          if (sig === 'o' || sig === '2222') setTw(m, 1, i * 0.001);
          const domain = loop.ensureDomain(true);
          assert.equal(loop.getDomainKey(), domainShapeKey(m), sig + ' step ' + i);
          assert.ok(Math.abs(loop.getWaveTime() - 0.25) < 1e-10, sig + ' moved the clock');
          assert.equal(loop.ensureDomain(true), domain, 'an unchanged input reuses the domain');
        }
      }
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

test('general hyperbolic Ripples and Waves queue the next search promptly while liquid simulations keep their stride', () => {
  const env = createMockWebGL2Env();
  try {
    setFlags({ 'fluid.deferSliderDomain': true, 'fluid.sliderDomainSlack': true });
    for (const [sig, print] of [['3333', 'waves'], ['oo', 'waves'], ['*2223', 'waves'], ['3333', 'fields'], ['oo', 'fields'], ['*2223', 'fields'], ['xx', 'jets'], ['ff', 'jets'], ['xx', 'fluid']]) {
      const stands = print === 'waves' || print === 'fields';
      const m = makeModel(parseSignature(sig));
      let next;
      const loop = createFluidLoop({
        canvas: env.overlayCanvas,
        getModel: () => m, getPrintKind: () => stands ? 'jets' : print, getProgramme: () => print,
        getChartKind: () => m.kind === 'E' ? 'plane' : 'disc',
        getUhpAngle: () => 0, isDark: () => false, isShown2: () => true, isDecomposing: () => true,
        getDisc: () => ({ stop() {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
        request() {},
        later: (key, fn) => { if (key === 'fluid.domain') next = fn; },
      });
      loop.applyOnLoad();
      for (let i = 1; i <= 2; i++) {
        const old = loop.getDomain();
        setLen(m, 1, 2 + 0.01 * i);
        assert.equal(loop.ensureDomain(true), old, sig + ' stays off the input path');
        assert.equal(!!next, stands, sig + ' ' + print);
        if (next) {
          for (let j = 0; j < 3; j++) if (!next()) break;
          next = null;
          assert.equal(loop.getDomainKey(), domainShapeKey(m));
        }
      }
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

// (On a screen of 120 Hz whose pictures come late no time is left over between them: the ink kept the walls of the surface before the slider, 24 Dec 2026.)
test('the piece under a slider is made within a time, whether or not the pictures leave any over', (t) => {
  const env = createMockWebGL2Env(), prevWin = globalThis.window, asked = [];
  t.mock.method(pageLoop, 'soon', (key, fn, withinMs) => { asked.push({ key, fn, withinMs }); return () => {}; });
  t.mock.method(pageLoop, 'later', (key) => { asked.push({ key }); return () => {}; });
  try {
    resetFlags();
    globalThis.window = { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
    for (const [sig, print] of [['oo', 'jets'], ['3333', 'waves'], ['3333', 'fields'], ['ff', 'jets']]) {
      const m = makeModel(parseSignature(sig));
      const loop = createFluidLoop({
        canvas: env.overlayCanvas,
        getModel: () => m, getPrintKind: () => 'jets', getProgramme: () => print,
        getChartKind: () => 'disc', getUhpAngle: () => 0, isDark: () => false, isShown2: () => true, isDecomposing: () => true,
        getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop() {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
        request() {},
      });
      loop.applyOnLoad();
      for (let w = 0; w < 8; w++) loop.stepAndRender(1 / 60);
      asked.length = 0;
      setLen(m, 1, 2.01);
      loop.ensureDomain(true);
      // (under the Jets of a hyperbolic surface the pictures show the new shape at once, and the fluid goes over once the slider has stood: fluid-loop-slide.js)
      const shows = m.kind === 'H' && print === 'jets';
      if (shows) { assert.deepEqual(asked, [], sig); for (let i = 0; i < 40 && !asked.length; i++) loop.stepAndRender(1 / 60); }
      assert.deepEqual(asked.map(({ key, withinMs }) => [key, withinMs]), [['fluid.domain', 50]], `${sig} ${print}`);
      for (let j = 0; j < 4 && asked[0].fn(); j++);
      assert.equal(loop.getDomainKey(), domainShapeKey(m), `${sig} ${print}: and its slices make it`);
    }
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    env.restore();
  }
});

test('fluid-loop deferSliderDomain paces continuous slider rebuilds and snaps immediately on rest', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const m = makeModel(parseSignature('o33'));
    const cid = cutsOf(m)[0].id;
    let domainCalls = 0;
    const fakePerf = {
      registerStage: (name) => name,
      registerGl: () => {},
      unregisterGl: () => {},
      startSpan: (s) => { if (s === 'fluid.domain') domainCalls++; },
      endSpan: () => {},
      addCount: () => {},
    };
    const loopCtrl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => false,
      isShown2: () => true,
      isDecomposing: () => true,
      getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
      request: () => {},
      perf: fakePerf,
    });
    loopCtrl.applyOnLoad();
    assert.equal(domainCalls, 1);
    for (let w = 0; w < 5; w++) loopCtrl.stepAndRender(1 / 60);

    // Simulate 8 consecutive frames of continuous Length slider drag
    domainCalls = 0;
    for (let f = 0; f < 8; f++) {
      const oldP = loopCtrl.captureOldPicToDom();
      setLen(m, cid, 2.0 + 0.1 * (f + 1), true);
      refresh(m);
      loopCtrl.ensureDomain(true, oldP);
      loopCtrl.stepAndRender(1 / 60);
    }
    // Stride 4 -> should rebuild at most 2 times during 8 continuous drag frames (vs 8 unpaced)
    assert.equal(domainCalls, 2);

    // Next frame at rest (slider stopped) -> snaps immediately to exact final domain!
    loopCtrl.stepAndRender(1 / 60);
    assert.equal(domainCalls, 3);
    // Subsequent resting frame -> zero rebuilds
    loopCtrl.stepAndRender(1 / 60);
    assert.equal(domainCalls, 3);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('Euclidean 2222 and *632 fuse all 5 sync passes via fold LUTs (35 -> 22 FBO passes, and 15 where a pass makes two rounds of the pressure)', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    // 2222: 4 jets
    const m2222 = makeModel(parseSignature('2222'));
    const dom2222 = buildFluidDomain(m2222);
    f.setDomain(dom2222, { preserve: false, burst: false });
    const queueFourE = () => {
      for (let j = 0; j < 4; j++) {
        f.queueSplat({ kind: 'E', uv: [0.15 + 0.15 * j, 0.3], v: [2.0, -1.0], color: [0.3, 0.8, 0.7], radius: 0.1, dyeRadius: 0.08 });
      }
    };

    // Baseline: batchSplat=0, fusePasses=0, roundsTogether=0 -> 35 FBO passes (10 splat + 21 pressure + 4 advect; two more until Thu 31 Dec 2026, when the ink at rest went in two passes)
    setFlags({ 'fluid.batchSplat': false, 'fluid.fusePasses': false, 'fluid.roundsTogether': false });
    queueFourE();
    let before = env.events.drawArraysCalls;
    f.step(1 / 60);
    assert.equal(env.events.drawArraysCalls - before, 35);

    // Pass 2 optimized: batchSplat=1, fusePasses=1 -> 22 FBO passes (2 splat + 18 pressure + 2 advect), and 15 with two rounds to a pass
    setFlags({ 'fluid.batchSplat': true, 'fluid.fusePasses': true });
    const rounds = countRounds(env.gl);
    for (let s = 0; s < 17; s++) {
      setFlags({ 'fluid.roundsTogether': s > 1 });
      queueFourE();
      before = env.events.drawArraysCalls;
      f.step(1 / 60);
      assert.deepEqual([env.events.drawArraysCalls - before, rounds()], [s > 1 ? 15 : 22, 14], `2222 step ${s} should always be 22 passes, or 15`);
    }
    const p2d = picToDomMatrix(m2222, dom2222);
    assert.equal(f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: p2d, dark: false }), true);

    // *632 (12-symmetry hexagonal lattice): also fused via fold LUTs -> 22 passes on every frame, for on a slanted lattice a round is a pass of its own
    const m632 = makeModel(parseSignature('*632'));
    const dom632 = buildFluidDomain(m632);
    f.setDomain(dom632, { preserve: false, burst: false });
    for (let s = 0; s < 16; s++) {
      queueFourE();
      before = env.events.drawArraysCalls;
      f.step(1 / 60);
      assert.deepEqual([env.events.drawArraysCalls - before, rounds()], [22, 14], `*632 step ${s} should always be 22 passes`);
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fluid-loop sliderDomainSlack runs deferred slider rebuilds in 2 post-frame slack slices with 0 in-frame spikes', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    // (as where the pictures cannot show the shape of now: fluid-loop-slide.js)
    setFlags({ 'fluid.deferSliderDomain': true, 'fluid.sliderDomainSlack': true, 'fluid.slideShown': false });
    const m = makeModel(parseSignature('o33'));
    const cid = cutsOf(m)[0].id;
    let syncDomainCalls = 0;
    const fakePerf = {
      registerStage: (name) => name,
      registerGl: () => {},
      unregisterGl: () => {},
      startSpan: (s) => { if (s === 'fluid.domain') syncDomainCalls++; },
      endSpan: () => {},
      addCount: () => {},
    };
    const slackMap = new Map();
    let cancelCalls = 0;
    const mockLater = (key, fn, budgetMs) => {
      slackMap.set(key, { fn, budgetMs });
      return () => { slackMap.delete(key); };
    };
    const mockCancelLater = (key) => {
      if (slackMap.delete(key)) cancelCalls++;
    };
    const runOneSlackTurn = () => {
      const entry = slackMap.get('fluid.domain');
      if (!entry) return false;
      slackMap.delete('fluid.domain');
      const more = entry.fn(entry.budgetMs) === true;
      if (more && !slackMap.has('fluid.domain')) slackMap.set('fluid.domain', entry);
      return true;
    };

    const loopCtrl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'jets',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => false,
      isShown2: () => true,
      isDecomposing: () => true,
      getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
      request: () => {},
      later: mockLater,
      cancelLater: mockCancelLater,
      perf: fakePerf,
    });
    loopCtrl.applyOnLoad();
    assert.equal(syncDomainCalls, 1);
    for (let w = 0; w < 8; w++) loopCtrl.stepAndRender(1 / 60);

    // 10 continuous slider frames: ZERO synchronous in-frame fluid.domain calls!
    syncDomainCalls = 0;
    let slackSlicesRun = 0;
    let domainUpdates = 0;
    let prevDom = loopCtrl.getDomain();
    for (let f = 0; f < 10; f++) {
      const oldP = loopCtrl.captureOldPicToDom();
      setLen(m, cid, 2.0 + 0.08 * (f + 1), true);
      refresh(m);
      loopCtrl.ensureDomain(true, oldP);
      loopCtrl.stepAndRender(1 / 60);
      assert.equal(syncDomainCalls, 0, `frame ${f} must not block synchronously in fluid.domain`);
      // Simulate post-frame drainSlack running at most 1 slice per frame
      if (runOneSlackTurn()) slackSlicesRun++;
      if (loopCtrl.getDomain() !== prevDom) {
        domainUpdates++;
        prevDom = loopCtrl.getDomain();
      }
    }
    assert.equal(syncDomainCalls, 0);
    assert.ok(slackSlicesRun >= 2, `expected 2+ post-frame slack slices, got ${slackSlicesRun}`);
    assert.ok(domainUpdates >= 1, `expected at least 1 committed domain update during drag, got ${domainUpdates}`);

    // At rest: loop stays running until Slice 1 + Slice 2 snap to exact final domain, still 0 sync spikes
    let restFrames = 0;
    while (slackMap.has('fluid.domain') || restFrames < 4) {
      loopCtrl.stepAndRender(1 / 60);
      runOneSlackTurn();
      restFrames++;
      if (restFrames > 10) break;
    }
    assert.equal(syncDomainCalls, 0);
    assert.equal(slackMap.size, 0);

    // Forced snapshot while slack is queued cancels pending slack and commits synchronously
    const oldP = loopCtrl.captureOldPicToDom();
    setLen(m, cid, 3.15, true);
    refresh(m);
    loopCtrl.ensureDomain(true, oldP);
    loopCtrl.stepAndRender(1 / 60);
    // Next frame (sinceChange >= 1) queues post-frame slack; stepForShot cancels it and snaps immediately
    loopCtrl.stepAndRender(1 / 60);
    assert.equal(slackMap.has('fluid.domain'), true);
    loopCtrl.stepForShot({ width: 800, height: 600 }, 2);
    assert.equal(slackMap.size, 0);
    assert.ok(cancelCalls >= 1);
    assert.equal(syncDomainCalls, 1);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fluid-loop coalescePaint collapses multiple pointermove events into one stroke per frame', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const m = makeModel(parseSignature('3333'));
    let paintViewCalls = 0;
    const loopCtrl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getPrintKind: () => 'fluid',
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => false,
      isShown2: () => true,
      isDecomposing: () => false,
      getDisc: () => ({
        rect: () => ({ width: 800, height: 600 }),
        stop: () => {},
        paintView: () => {
          paintViewCalls++;
          return { W: 800, H: 600, targetPx: 20, originScale: 200 };
        },
      }),
      request: () => {},
    });
    loopCtrl.applyOnLoad();
    paintViewCalls = 0;

    setFlags({ 'fluid.coalescePaint': true });
    loopCtrl.onPaintStart(null, 1);
    // 4 high-rate pointermove events within a single frame -> 0 strokeSplats until stepAndRender
    for (let i = 0; i < 4; i++) {
      const a = 0.02 * i, b = 0.02 * (i + 1);
      loopCtrl.onPaintMove({ z: [a, 0], p: [a, 0, Math.hypot(1, a)] }, { z: [b, 0], p: [b, 0, Math.hypot(1, b)] }, 1);
    }
    assert.equal(paintViewCalls, 0);
    loopCtrl.stepAndRender(1 / 60);
    assert.equal(paintViewCalls, 1);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fast-path parity: batched wells (inkOnly), fused seep, sphere dyeRes doubling, and fastDisplay shutter', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const mH = makeModel(parseSignature('3333'));
    const domH = buildFluidDomain(mH);
    f.setDomain(domH, { preserve: false, burst: false });
    assert.equal(f.stats().dyeRes, 512);

    // Sphere doubles dyeRes and hyperbolic reverts it
    const mS = makeModel(parseSignature('532'));
    const domS = buildFluidDomain(mS);
    f.setDomain(domS, { preserve: false, burst: false });
    assert.equal(f.stats().dyeRes, 1024);
    f.setDomain(domH, { preserve: false, burst: false });
    assert.equal(f.stats().dyeRes, 512);

    // Fused seep adds 1 FBO pass (not 2) and well-only batch skips velocity splat pass
    let passes = 0;
    f.setPerf({
      registerStage: () => 0,
      registerGl: () => {},
      unregisterGl: () => {},
      startSpan: () => {},
      endSpan: () => {},
      addCount: (k, n) => { if (k === 'fboPasses') passes += n; },
    });
    setFlags({ 'fluid.batchSplat': true, 'fluid.fusePasses': true });
    f.setTuning({ velFade: 0.992, dyeFade: 1, curl: 6, seep: 0 });
    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [0, 0] }], color: [1, 0, 0], radius: 0.06, dyeRadius: 0.06, inkOnly: true });
    passes = 0;
    f.step(1 / 60);
    const passesWellNoSeep = passes;

    f.setTuning({ velFade: 0.992, dyeFade: 1, curl: 6, seep: 0.1, seepCap: 0.7, seepReach: 2 });
    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [0, 0] }], color: [1, 0, 0], radius: 0.06, dyeRadius: 0.06, inkOnly: true });
    passes = 0;
    f.step(1 / 60);
    const passesWellWithSeep = passes;
    assert.equal(passesWellWithSeep - passesWellNoSeep, 0, 'fused seep inside advectDyeP adds 0 extra FBO passes');

    // The two passes of MacCormack, for a call that names them, are 1 FBO pass more
    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [0, 0] }], color: [1, 0, 0], radius: 0.06, dyeRadius: 0.06, inkOnly: true });
    passes = 0;
    f.step(1 / 60, { dyeAdvect: 'maccormack' });
    assert.equal(passes - passesWellWithSeep, 1, 'the ink goes in 1 pass, and in 2 where the call says so');

    // Unfused fallback still runs explicit seepDyeP pass when seep > 0
    setFlags({ 'fluid.fusePasses': false });
    f.setTuning({ velFade: 0.992, dyeFade: 1, curl: 6, seep: 0 });
    passes = 0;
    f.step(1 / 60);
    const passesUnfusedNoSeep = passes;
    f.setTuning({ velFade: 0.992, dyeFade: 1, curl: 6, seep: 0.1, seepCap: 0.7, seepReach: 2 });
    passes = 0;
    f.step(1 / 60);
    const passesUnfusedWithSeep = passes;
    assert.equal(passesUnfusedWithSeep - passesUnfusedNoSeep, 1, 'unfused fallback runs explicit seepDyeP pass');
    setFlags({ 'fluid.fusePasses': true });

    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0] }], color: [0, 1, 0], radius: 0.06, dyeRadius: 0.06 });
    passes = 0;
    f.step(1 / 60);
    const passesJetWithSeep = passes;
    assert.equal(passesJetWithSeep - passesWellWithSeep, 1, 'well-only batch skips velocity splat pass');

    // Shutter on fastDisplay updates stats across H, E, S
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const pH = { kind: 'H', M: I, flip: false };
    assert.equal(f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false }), true);
    assert.equal(f.stats().shutFrames, 0);
    assert.equal(f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 1.0, taps: 5 }), true);
    assert.equal(f.stats().shutFrames, 1);
    assert.deepEqual(f.stats().shut, { taps: 5, open: 1.0 });

    const mE = makeModel(parseSignature('2222'));
    const domE = buildFluidDomain(mE);
    f.setDomain(domE, { preserve: false, burst: false });
    const pE = { kind: 'E', Vi: I };
    assert.equal(f.render({ W: 400, H: 400, dpr: 2, picToDom: pE, dark: false, before: pE, open: 0.8, taps: 4 }), true);
    assert.equal(f.stats().shutFrames, 2);
    assert.deepEqual(f.stats().shut, { taps: 4, open: 0.8 });

    f.setDomain(domS, { preserve: false, burst: false });
    const pS = { kind: 'S', view: I };
    assert.equal(f.render({ W: 400, H: 400, dpr: 2, picToDom: pS, dark: false, before: pS, open: 1.2, taps: 6 }), true);
    assert.equal(f.stats().shutFrames, 3);
    assert.deepEqual(f.stats().shut, { taps: 6, open: 1.2 });
  } finally {
    resetFlags();
    env.restore();
  }
});

test('fastShutter uses zero-array DISPLAY_H_FAST_FS, bilinear shutter sampling, and respects fluid.shutterTaps knob', () => {
  assert.ok(typeof FLUID_SHADERS.DISPLAY_H_FAST_FS === 'string');
  assert.ok(!FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('way['), 'DISPLAY_H_FAST_FS must not declare a dynamic local way[] array');
  assert.ok(FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('bool endInD'), 'DISPLAY_H_FAST_FS must include Dirichlet convexity fast path');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const filterCalls = [];
  env.gl.uniform1i = (loc, val) => {
    if (loc && loc.name === 'uFilter') filterCalls.push(val);
  };
  try {
    resetFlags();
    clearForcedKnobs();
    let capVal = 8;
    const f = createFluidGL(env.overlayCanvas, {
      getKnob: (name) => (name === 'fluid.shutterTaps' ? capVal : undefined),
    });
    f.setVisible(true);
    const mH = makeModel(parseSignature('23i'));
    const domH = buildFluidDomain(mH);
    f.setDomain(domH, { preserve: false, burst: false });
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const pH = { kind: 'H', M: I, flip: false };

    // Rest frame -> Catmull-Rom (uFilter = 0)
    setFlags({ 'fluid.fastShutter': true });
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false });
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'rest frame keeps Catmull-Rom (uFilter=0)');

    // Active shutter with fastShutter ON at Tier 0 desktop -> keeps Catmull-Rom (uFilter = 0) to eliminate sharp/bilinear snap
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 2.0, taps: 6, tier: 0 });
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'Tier 0 desktop active shutter keeps Catmull-Rom (uFilter=0)');
    assert.deepEqual(f.stats().shut, { taps: 6, open: 2.0 });

    // Active shutter with fastShutter ON at Tier 1 -> bilinear (uFilter = 1)
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 2.0, taps: 6, tier: 1 });
    assert.equal(filterCalls[filterCalls.length - 1], 1, 'Tier 1 active shutter with fastShutter=1 uses bilinear (uFilter=1)');

    // Active shutter with fastShutter OFF -> Catmull-Rom (uFilter = 0)
    setFlags({ 'fluid.fastShutter': false });
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 2.0, taps: 6 });
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'fastShutter=0 falls back to Catmull-Rom (uFilter=0)');

    // Knob fluid.shutterTaps caps and disables shutter cleanly
    setFlags({ 'fluid.fastShutter': true });
    capVal = 4;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 2.0, taps: 8 });
    assert.deepEqual(f.stats().shut, { taps: 4, open: 2.0 });

    capVal = 0;
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, chart: 'disc', picToDom: pH, dark: false, before: pH, open: 2.0, taps: 8 });
    assert.equal(f.stats().shut, null, 'fluid.shutterTaps=0 disables shutter');
    assert.equal(f.wasShut(), false, 'rejected shutter never reaches the meter as an exposure');
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'disabled shutter uses Catmull-Rom (uFilter=0)');

    // E and S keep Catmull-Rom at Tier 0 desktop and use bilinear at Tier 1 during active shutter
    capVal = 8;
    const mE = makeModel(parseSignature('2222'));
    f.setDomain(buildFluidDomain(mE), { preserve: false, burst: false });
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, picToDom: { kind: 'E', Vi: I }, dark: false, before: { kind: 'E', Vi: I }, open: 1.5, taps: 4, tier: 0 });
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'E Tier 0 desktop active shutter keeps Catmull-Rom');
    filterCalls.length = 0;
    f.render({ W: 400, H: 400, dpr: 2, picToDom: { kind: 'E', Vi: I }, dark: false, before: { kind: 'E', Vi: I }, open: 1.5, taps: 4, tier: 1 });
    assert.equal(filterCalls[filterCalls.length - 1], 1, 'E Tier 1 active shutter uses bilinear');

    // S uses the dedicated cubemap solver (hardware bilinear textureLod(uDyeCube, ...) per tap)
    // and respects shutter parameters & fluid.shutterTaps
    const mS = makeModel(parseSignature('532'));
    f.setDomain(buildFluidDomain(mS), { preserve: false, burst: false });
    f.render({ W: 400, H: 400, dpr: 2, picToDom: { kind: 'S', view: I }, dark: false, before: { kind: 'S', view: I }, open: 1.5, taps: 4 });
    assert.equal(f.stats().sphereSolver, 'cubemap', 'S renders via cubemap solver');
    assert.deepEqual(f.stats().shut, { taps: 4, open: 1.5 }, 'S active shutter uses configured taps/open');
    capVal = 0;
    f.render({ W: 400, H: 400, dpr: 2, picToDom: { kind: 'S', view: I }, dark: false, before: { kind: 'S', view: I }, open: 1.5, taps: 4 });
    assert.equal(f.stats().shut, null, 'S respects fluid.shutterTaps=0');
    setKnob('fluid.shutterTaps', 8);
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('updateDrs skips internal drsScale throttling under fluid.stepRate:2 or perf.governor, and phone Tier 0 preserves Sphere 12 pressureIters', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const prevNow = performance.now;
  let fakeNow = 1000;
  try {
    globalThis.screen = { width: 390, height: 844 };
    globalThis.window = {
      innerWidth: 390,
      innerHeight: 844,
      matchMedia: () => ({ matches: true }),
    };
    performance.now = () => fakeNow;

    resetFlags();
    clearForcedKnobs();
    defineKnob('fluid.stepRate', [1, 2], 1);
    defineKnob('fluid.pressureIters', [14, 10, 8, 6, 4], 10);

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(f.stats().isPhone, true);
    assert.equal(f.stats().isMobile, true);
    assert.equal(f.stats().pressureIters, 10);

    const domH = buildFluidDomain(makeModel(parseSignature('3333')));
    f.setDomain(domH, { preserve: false, burst: false });

    // 1. With fluid.stepRate: 2, 33.3 ms step gaps MUST NOT trip slowStreak or crush drsScale
    setKnob('fluid.stepRate', 2);
    for (let i = 0; i < 20; i++) {
      fakeNow += 33.33;
      f.step(1 / 30);
    }
    assert.equal(f.stats().drsScale, 1.0, 'stepRate:2 must never trigger internal updateDrs degradation');

    // 2. With perf.governor active, even stepRate:1 at 33.3 ms gaps must not mutate internal drsScale
    setKnob('fluid.stepRate', 1);
    setFlags({ 'perf.governor': true });
    for (let i = 0; i < 20; i++) {
      fakeNow += 33.33;
      f.step(1 / 60);
    }
    assert.equal(f.stats().drsScale, 1.0, 'perf.governor owns drsScale cleanly');

    // 3. Legacy mobile updateDrs still activates when stepRate:1 and perf.governor is inactive
    setFlags({ 'perf.governor': false });
    for (let i = 0; i < 20; i++) {
      fakeNow += 33.33;
      f.step(1 / 60);
    }
    assert.ok(f.stats().drsScale < 0.8, `legacy mobile updateDrs still drops when unguarded (got ${f.stats().drsScale})`);

    // Turning perf.governor back on restores internal drsScale to 1.0 so governor owns it cleanly
    setFlags({ 'perf.governor': true });
    fakeNow += 16.67;
    f.step(1 / 60);
    assert.equal(f.stats().drsScale, 1.0);

    // 4. Phone Sphere Tier 0 keeps native 12 pressureIters when fluid.pressureIters is at unchanged H/E default (10)
    const domS = buildFluidDomain(makeModel(parseSignature('2*2')));
    f.setDomain(domS, { preserve: false, burst: false });
    assert.equal(f.stats().pressureIters, 12);
    let drawCalls = 0;
    const origDraw = env.gl.drawArrays;
    env.gl.drawArrays = () => { drawCalls++; origDraw(); };
    // Unchanged phone default (10): Sphere runs 12 pressure iters
    drawCalls = 0;
    f.step(1 / 60);
    const drawsDefault = drawCalls;
    // Explicit Tier 1 (6 iters): Sphere drops 6 * 6 = 36 draws (no MRT on basic mock)
    setKnob('fluid.pressureIters', 6);
    drawCalls = 0;
    f.step(1 / 60);
    const drawsSix = drawCalls;
    assert.equal(drawsDefault - drawsSix, (12 - 6) * 6, 'Phone Sphere Tier 0 must run native 12 pressure iters (not clamped to 10)');
    // Explicitly forced 10 overrides Sphere down to 10
    forceKnobs({ 'fluid.pressureIters': 10 });
    drawCalls = 0;
    f.step(1 / 60);
    const drawsForcedTen = drawCalls;
    assert.equal(drawsDefault - drawsForcedTen, (12 - 10) * 6, 'Explicitly forced fluid.pressureIters:10 overrides Sphere to 10');
  } finally {
    performance.now = prevNow;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

// ---- the sparks (his ask of Sat 5 Dec 2026: "some bright dots that are going in addition to just the regular streams")
test('the sparks: shaders, the row they are kept in, and what the engine tells of them', async () => {
  const { SPARK_SHADERS, SPARK_N, SPARK_EMITTERS, SPARK_LOOK, sparkLifePart } = await import('../src/fluid-gl.js');
  const jets = await import('../src/jets.js');
  const names = Object.keys(SPARK_SHADERS);
  assert.deepEqual(names, ['SPARK_UPDATE_FS', 'SPARK_DRAW_VS', 'SPARK_DRAW_FS', 'SPARK_FADE_FS', 'SPARK_LIT_FS']);
  for (const [name, src] of Object.entries(SPARK_SHADERS)) {
    assert.ok(src.startsWith('#version 300 es\n'), `${name}: #version 300 es`);
    assert.ok(src.includes('precision highp float;') && src.includes('precision highp int;'), `${name}: precision`);
    assert.ok(!src.includes('${'), `${name}: nothing left of a template`);
    checkBalancedDelimiters(src, name);
  }
  assert.ok(SPARK_SHADERS.SPARK_UPDATE_FS.includes(`uniform float uKick[${SPARK_EMITTERS}];`) && SPARK_SHADERS.SPARK_DRAW_VS.includes(`uniform vec4 uTint[${SPARK_EMITTERS}];`) && SPARK_SHADERS.SPARK_DRAW_VS.includes(`uniform float uRad[${SPARK_EMITTERS}];`));
  assert.equal(SPARK_EMITTERS, jets.SPARK_EMITTERS, 'the jets and the engine count what throws sparks alike');
  assert.ok(jets.MAX_JETS + jets.MAX_WELLS <= SPARK_EMITTERS, 'every jet and every well has a number of its own');
  assert.ok(SPARK_N >= 256 && SPARK_N <= 4096);
  for (let i = 0; i < SPARK_N; i++) { const p = sparkLifePart(i); assert.ok(p >= 0.55 && p < 1.45 + 1e-9); }
  assert.ok(SPARK_LOOK.life > 0.5 && SPARK_LOOK.life < 4 && SPARK_LOOK.tau > 0.05 && SPARK_LOOK.tau < SPARK_LOOK.life && SPARK_LOOK.size > 0 && SPARK_LOOK.trail > 0 && SPARK_LOOK.trail < 1);

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('3333')), dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });
    assert.deepEqual(f.stats().sparks, { on: true, alive: 0, born: 0, lit: false });
    const pk = (extra = {}) => ({ kind: 'H', copies: [{ q: [0, 0, 1], v: [1.5, -0.5] }], color: [0.2, 0.6, 0.9], radius: 0.08, dyeRadius: 0.06, ...extra });
    // (a packet that asks for none: no pass more than before)
    f.queueSplat(pk());
    let before = env.events.drawArraysCalls;
    f.step(1 / 60);
    const plain = env.events.drawArraysCalls - before;
    assert.equal(f.stats().sparks.alive, 0);
    assert.equal(f.stats().sparks.lit, false);
    // (seven sparks from the middle of the domain: they are in the row, and the picture is drawn from the lit ink)
    const up0 = env.events.texSubImages || 0;
    f.queueSplat(pk({ sparks: 7, sparkFrom: 0, sparkKick: 2, sparkSpread: 0.6, sparkRho: 0.05, sparkTint: [1, 1, 1] }));
    before = env.events.drawArraysCalls;
    f.step(1 / 60);
    const st = f.stats().sparks;
    assert.equal(st.alive, 7);
    assert.equal(st.born, 7);
    assert.equal(st.lit, true);
    assert.equal((env.events.texSubImages || 0) - up0, 1, 'laid in the row in one piece');
    // (their own step: they move, what they drew fades, they draw themselves and their glow, the ink goes under them)
    assert.equal(env.events.drawArraysCalls - before, plain + 5);
    // (they die: after the longest life and the fading of the last trail, nothing more is drawn for them)
    for (let i = 0; i < Math.ceil((1.45 * SPARK_LOOK.life + 0.7) * 60); i++) f.step(1 / 60);
    assert.deepEqual(f.stats().sparks, { on: true, alive: 0, born: 7, lit: false });
    before = env.events.drawArraysCalls;
    f.step(1 / 60);
    assert.ok(env.events.drawArraysCalls - before < plain, 'a step with no splat and no spark');
    // (a number that names nothing throws nothing; one that begins outside the disc is not laid)
    f.queueSplat(pk({ sparks: 3, sparkFrom: SPARK_EMITTERS }));
    f.queueSplat(pk({ sparks: 3, sparkFrom: 1, copies: [{ q: [200, 0, Math.hypot(1, 200)], v: [1, 0] }] }));
    f.step(1 / 60);
    assert.equal(f.stats().sparks.born, 7);
    // (a ground wiped, and another surface, begin without them)
    f.queueSplat(pk({ sparks: 5, sparkFrom: 2, sparkRadial: 1 }));
    f.step(1 / 60);
    assert.equal(f.stats().sparks.alive, 5);
    f.clear();
    assert.equal(f.stats().sparks.alive, 0);
    assert.equal(f.stats().sparks.lit, false);
    f.queueSplat(pk({ sparks: 5, sparkFrom: 2 }));
    f.step(1 / 60);
    assert.equal(f.stats().sparks.alive, 5);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('2222'))), { preserve: false, burst: false });
    assert.equal(f.stats().sparks.alive, 0);
    // (a flat surface: laid by the packet's place on the lattice; and a slider there keeps them)
    const flat = buildFluidDomain(makeModel(parseSignature('2222')));
    f.setDomain(flat, { preserve: false, burst: false });
    f.queueSplat({ kind: 'E', uv: [0.3, 0.6], v: [1, 0], color: [1, 0, 0], radius: 0.08, dyeRadius: 0.05, sparks: 4, sparkFrom: 3, sparkKick: 1 });
    f.step(1 / 60);
    assert.equal(f.stats().sparks.alive, 4);
    f.setDomain(flat, { preserve: true });
    assert.equal(f.stats().sparks.alive, 4, 'kept while the lattice is the ink\'s own grid');
    // (none on a sphere)
    const ball = buildFluidDomain(makeModel(parseSignature('*532')));
    f.setDomain(ball, { preserve: false, burst: false });
    assert.equal(f.stats().sparks.alive, 0);
    // (their look: what stands, and what is put there, held to sensible bounds)
    assert.deepEqual(f.setSparkLook(), { ...SPARK_LOOK });
    assert.deepEqual(f.setSparkLook({ life: 99, size: 0, trail: 2, halo: -1, tau: 'x' }), { life: 6, tau: SPARK_LOOK.tau, size: 0.2, trail: 0.99, halo: 0, show: 1 });
    assert.equal(f.setSparkLook({ show: 0 }).show, 0);
    assert.equal(f.setSparkLook({ show: 1 }).show, 1);
  } finally {
    resetFlags();
    env.restore();
  }

  // (no grid of whole floats to draw to: no sparks, and a packet that asks for them is as any other)
  const poor = createMockWebGL2Env({ fboFloatComplete: false });
  try {
    const f = createFluidGL(poor.overlayCanvas);
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
    assert.equal(f.stats().sparks.on, false);
    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0] }], color: [1, 1, 1], radius: 0.08, sparks: 9, sparkFrom: 0 });
    assert.equal(f.step(1 / 60), true);
    assert.deepEqual(f.stats().sparks, { on: false, alive: 0, born: 0, lit: false });
  } finally {
    poor.restore();
  }
});

// ---- the specks (his note of Sat 5 Dec 2026, 17:22: "little solid specks which are floating in the liquid")
test('the specks: their places in the row, their part of the shaders, and what the engine tells of them', async () => {
  const { SPARK_SHADERS, SPARK_N, SPECK_N, SPECK_LOOK, speckLifePart } = await import('../src/fluid-gl.js');
  assert.ok(SPECK_N >= 16 && SPECK_N <= 128);
  assert.equal(SPECK_LOOK.n, 0, 'none until the page asks for them');
  for (let k = 0; k < SPECK_N; k++) { const p = speckLifePart(k); assert.ok(p >= 0.7 && p < 1.3 + 1e-9, `the speck ${k} stays ${p} of the life`); }
  // (the shaders: a speck's place comes after the sparks'; it has a seat of its own, and its own way of being drawn)
  const U = SPARK_SHADERS.SPARK_UPDATE_FS, V = SPARK_SHADERS.SPARK_DRAW_VS, F = SPARK_SHADERS.SPARK_DRAW_FS;
  for (const word of ['uniform int uSpeckFrom;', 'uniform float uSpecks;', 'uniform float uSpeckLife;', 'uniform float uSeed;', 'vec2 speckSeat(', 'void speck(']) assert.ok(U.includes(word), `the step has: ${word}`);
  assert.ok(U.includes(`${SPECK_N}.0`), 'the seats are counted by the engine\'s own number');
  assert.ok(/if \(ij\.x >= uSpeckFrom\) \{ speck\(/.test(U), 'the places after the sparks\' are the specks\'');
  for (const word of ['uSpeckFrom', 'uSpeckTint', 'uSpeckRad', 'uSpeckHalo', 'out float vWhole;']) assert.ok(V.includes(word), `the drawing has: ${word}`);
  assert.ok(F.includes('in float vWhole;') && F.includes('smoothstep(vWhole, 1.0'), 'a speck is whole to a part of its radius');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const dom = buildFluidDomain(makeModel(parseSignature('3333')));
    f.setDomain(dom, { preserve: false, burst: false });
    assert.deepEqual(f.stats().specks, { on: false, n: 0 });
    assert.deepEqual(f.setSpecks(), { ...SPECK_LOOK, tint: [...SPECK_LOOK.tint] });
    assert.deepEqual(f.readSpecks(), []);
    const passes = () => { const before = env.events.drawArraysCalls; f.step(1 / 60); return env.events.drawArraysCalls - before; };
    const plain = passes();
    assert.equal(passes(), plain, 'a step with nothing asked is the same step every time');
    // (twelve and a part: thirteen places are theirs. Their step: they move, what they drew fades, the ring of a
    // glint, the speck, and the ink goes under them)
    assert.deepEqual(f.setSpecks({ n: 12.4, life: 30, size: 0.01, rest: 0.6, halo: 0.25, tint: [0.9, 0.8, 0.7] }), { n: 12.4, life: 30, size: 0.01, rest: 0.6, halo: 0.25, tint: [0.9, 0.8, 0.7] });
    assert.deepEqual(f.stats().specks, { on: true, n: 12.4 });
    assert.equal(passes(), plain + 5);
    assert.deepEqual(f.stats().sparks, { on: true, alive: 0, born: 0, lit: true }, 'a speck is no spark, and the picture is drawn from the lit ink');
    // (they stay: a minute later the same step)
    for (let i = 0; i < 3600; i++) f.step(1 / 60);
    assert.equal(passes(), plain + 5);
    assert.equal(f.stats().sparks.lit, true);
    // (no ring: a pass fewer)
    assert.equal(f.setSpecks({ halo: 0 }).halo, 0);
    assert.equal(passes(), plain + 4);
    // (what is put there is held to sensible bounds, and what is no number changes nothing)
    assert.equal(f.setSpecks({ n: 1e9 }).n, SPECK_N);
    assert.equal(f.setSpecks({ life: 0 }).life, 0.5);
    assert.equal(f.setSpecks({ life: 1e9 }).life, 600);
    assert.equal(f.setSpecks({ size: 5 }).size, 1);
    assert.equal(f.setSpecks({ rest: -1 }).rest, 0);
    assert.equal(f.setSpecks({ halo: 7 }).halo, 1);
    assert.deepEqual(f.setSpecks({ tint: [2, -1, 0.5] }).tint, [1, 0, 0.5]);
    assert.equal(f.setSpecks({ n: 'x', life: NaN }).n, SPECK_N);
    assert.equal(f.setSpecks({ n: 0.35, halo: 0.3 }).n, 0.35);
    assert.deepEqual(f.stats().specks, { on: true, n: 0.35 }, 'a part of one is one place');
    assert.equal(passes(), plain + 5);
    // (a slider on the surface: the ink is carried over, and the specks with it in one pass more; they are not laid again)
    const laid = () => env.events.texSubImages || 0;
    f.setSpecks({ n: 0 });
    let before = env.events.drawArraysCalls;
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: true });
    const carried = env.events.drawArraysCalls - before;
    f.setSpecks({ n: 9 });
    f.step(1 / 60);
    before = env.events.drawArraysCalls;
    const up0 = laid();
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: true });
    assert.equal(env.events.drawArraysCalls - before, carried + 1, 'one pass more for the row');
    const upKept = laid() - up0;
    // (another surface: they begin again, the row is written afresh)
    const up1 = laid();
    f.setDomain(buildFluidDomain(makeModel(parseSignature('2223'))), { preserve: false, burst: false });
    assert.ok(laid() - up1 > upKept, 'the specks\' places are written afresh on another surface, and not under a slider');
    assert.deepEqual(f.stats().specks, { on: true, n: 9 }, 'the asking stands');
    assert.equal(passes(), plain + 5);
    // (the ground wiped: they come again)
    f.clear();
    assert.deepEqual(f.stats().specks, { on: true, n: 9 });
    // (none asked for: their places are put out at once, nothing is drawn for them, and the picture is drawn from
    // the ink itself)
    const up3 = laid();
    f.setSpecks({ n: 0 });
    assert.equal(laid() - up3, 2, 'put out in both copies of the row');
    assert.deepEqual(f.stats().specks, { on: false, n: 0 });
    f.setSpecks({ n: 0 });
    assert.equal(laid() - up3, 2, 'and not again while none are asked');
    f.step(1 / 60);
    assert.equal(f.stats().sparks.lit, false);
    assert.equal(passes(), plain);
    // (a flat surface has them, and a slider there keeps them; a sphere has none)
    const flat = buildFluidDomain(makeModel(parseSignature('2222')));
    f.setDomain(flat, { preserve: false, burst: false });
    f.setSpecks({ n: 5 });
    assert.deepEqual(f.stats().specks, { on: true, n: 5 });
    f.step(1 / 60);
    assert.equal(f.stats().sparks.lit, true);
    const up2 = laid();
    f.setDomain(flat, { preserve: true });
    assert.equal(laid() - up2, 0, 'kept while the lattice is the ink\'s own grid');
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false, burst: false });
    assert.deepEqual(f.stats().specks, { on: false, n: 5 });
  } finally {
    resetFlags();
    env.restore();
  }

  // (no grid of whole floats to draw to: no specks, and asking for them is harmless)
  const poor = createMockWebGL2Env({ fboFloatComplete: false });
  try {
    const f = createFluidGL(poor.overlayCanvas);
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
    assert.equal(f.setSpecks({ n: 7 }).n, 7);
    assert.deepEqual(f.stats().specks, { on: false, n: 7 });
    assert.equal(f.step(1 / 60), true);
    assert.deepEqual(f.readSpecks(), []);
    assert.equal(f.stats().sparks.lit, false);
  } finally {
    poor.restore();
  }
});

test('the specks: how many a surface has, and what the Jets ask of the engine', async () => {
  const { speckCount } = await import('../src/fluid-loop.js');
  const { SPECK_N } = await import('../src/fluid-gl.js');
  const jets = await import('../src/jets.js');
  assert.ok(jets.TUNE.specks > 0 && jets.TUNE.specks <= 12, 'a few to a unit of area');
  assert.ok(jets.TUNE.speckSize > 0.05 && jets.TUNE.speckSize < 0.5, 'smaller than a nozzle');
  assert.ok(jets.TUNE.speckLife >= 10 && jets.TUNE.speckLife <= 120, 'they stay: many times a spark\'s life');
  const dom = (sig) => buildFluidDomain(makeModel(parseSignature(sig)));
  // (a hyperbolic surface: its own area, 2 pi times what its Euler characteristic lacks)
  const d3333 = dom('3333');
  assert.ok(Math.abs(d3333.area - (4 * Math.PI) / 3) < 1e-6, `3333 has the area 4 pi / 3: ${d3333.area}`);
  assert.ok(Math.abs(speckCount(d3333, 5) - (20 * Math.PI) / 3) < 1e-5);
  assert.ok(Math.abs(dom('23∞').area - Math.PI / 3) < 1e-6);
  assert.equal(speckCount(dom('oo'), 5), SPECK_N, 'never more than the engine keeps');
  // (a flat one: the area of the piece the ink is kept on, a cell of the lattice by the number of its symmetries)
  const d2222 = dom('2222');
  assert.ok(Math.abs(speckCount(d2222, 5) - (5 * d2222.area) / d2222.syms.length) < 1e-9);
  const d632 = dom('*632');
  assert.ok(speckCount(d632, 5) >= 0.35 && Math.abs(speckCount(d632, 5) - Math.max(0.35, (5 * d632.area) / d632.syms.length)) < 1e-9);
  // (a rosette: the round middle of its square)
  const ro = dom('5•');
  assert.ok(ro && ro.rosette, 'a rosette has its own fluid');
  assert.ok(Math.abs(speckCount(ro, 5) - Math.min(SPECK_N, Math.max(0.35, (5 * Math.PI * 0.25 * ro.rosette.fade * ro.rosette.fade * ro.area) / ro.syms.length))) < 1e-9);
  // (none on a sphere, none where none are asked, never less than a part of one elsewhere)
  assert.equal(speckCount(dom('*532'), 5), 0);
  assert.equal(speckCount(d3333, 0), 0);
  assert.equal(speckCount(null, 5), 0);
  assert.equal(speckCount({ kind: 'H', area: 1e-6 }, 5), 0.35);
  assert.equal(speckCount({ kind: 'H' }, 2), 5, 'a surface that does not say its area counts as two and a half');
  // (twice as many asked, twice as many, up to what is kept)
  assert.ok(Math.abs(speckCount(d3333, 10) - 2 * speckCount(d3333, 5)) < 1e-9);
  assert.equal(speckCount(d3333), speckCount(d3333, jets.TUNE.specks));

  // Klein chart halves hyperbolic speck radius to compensate for Klein's 2x center magnification
  const { createFluidLoop } = await import('../src/fluid-loop.js');
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    let chart = 'disc';
    const mo2 = makeModel(parseSignature('o2'));
    const loop = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => mo2, getPrintKind: () => 'jets', getInkMode: () => 'draw',
      getChartKind: () => chart, getUhpAngle: () => 0,
      getDisc: () => ({ scaleE: 100, zoom: 1, Rpx: () => 200, rect: () => ({ width: 500, height: 500 }), paintView: () => ({ W: 500, H: 500, Rpx: 200, chart, scale: 100, targetPx: 20, originScale: 200 }) }),
      getTier: () => 0, isDark: () => true, isDecomposing: () => false, isMoving: () => false, isSliding: () => false,
      requestFrame: () => {}, syncUI: () => {},
    });
    loop.ensureDomain(false);
    loop.feedJets(1 / 60);
    const discSize = loop.gl.setSpecks().size;
    chart = 'klein';
    loop.feedJets(1 / 60);
    const kleinSize = loop.gl.setSpecks().size;
    assert.ok(discSize >= 0.006 && discSize <= 0.0125, `disc speck size ${discSize}`);
    assert.ok(kleinSize >= 0.0038 && kleinSize <= 0.00625 && kleinSize < discSize * 0.65, `klein speck size ${kleinSize} should be ~0.5x disc ${discSize}`);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('2222 unimodularLatticeRemap catches every Gauss reduction snap with exact raw-torus invariance', () => {
  const frac = (x) => {
    const r = x - Math.floor(x);
    return r >= 1 || r < 0 ? 0 : r;
  };
  const torDist = (a, b) => {
    let d = Math.abs(frac(a) - frac(b));
    if (d > 0.5) d = 1 - d;
    return d;
  };
  const make2222 = (len, tw) => {
    const m = makeModel(parseSignature('2222'));
    m.st.len = len;
    m.st.tw = tw;
    return buildFluidDomain(m);
  };

  // Sweep tw across [-0.5, +0.5] at default len = 2 (the 2 flips at tw = +/-0.25) and sheared len = 3.5 (14 snaps incl. det = -1).
  for (const [len, minSnaps] of [[2, 2], [3.5, 10]]) {
    let prev = null;
    let snaps = 0;
    for (let i = -50; i <= 50; i++) {
      const tw = i / 100;
      const d = make2222(len, tw);
      assert.ok(Array.isArray(d.gaussU) && d.gaussU.length === 4, `len=${len} tw=${tw}: gaussU present`);
      if (prev) {
        const remap = unimodularLatticeRemap(prev, d);
        if (remap) {
          snaps++;
          const { U, Uinv, det } = remap;
          assert.equal(Math.abs(det), 1, `len=${len} tw=${tw}: |det(U)| === 1`);
          // U * Uinv === I
          assert.equal(U[0] * Uinv[0] + U[1] * Uinv[2], 1);
          assert.equal(U[0] * Uinv[1] + U[1] * Uinv[3], 0);
          assert.equal(U[2] * Uinv[0] + U[3] * Uinv[2], 0);
          assert.equal(U[2] * Uinv[1] + U[3] * Uinv[3], 1);
          // For any raw pillow torus coordinate r = (r1, r2), old_uv = fract(U * new_uv) exactly!
          const [ga, gb, gc, gd] = prev.gaussU;
          const detOld = ga * gd - gb * gc;
          const [na, nb, nc, nd] = d.gaussU;
          const detNew = na * nd - nb * nc;
          for (const [r1, r2] of [[0.13, 0.29], [0.71, 0.83], [0.42, 0.05]]) {
            const oldU = frac((gd * r1 - gb * r2) / detOld);
            const oldV = frac((-gc * r1 + ga * r2) / detOld);
            const newU = frac((nd * r1 - nb * r2) / detNew);
            const newV = frac((-nc * r1 + na * r2) / detNew);
            const mappedOldU = frac(U[0] * newU + U[1] * newV);
            const mappedOldV = frac(U[2] * newU + U[3] * newV);
            assert.ok(torDist(mappedOldU, oldU) < 1e-10 && torDist(mappedOldV, oldV) < 1e-10, `len=${len} tw=${tw}: old_uv = fract(U * new_uv)`);
            const mappedNewU = frac(Uinv[0] * oldU + Uinv[1] * oldV);
            const mappedNewV = frac(Uinv[2] * oldU + Uinv[3] * oldV);
            assert.ok(torDist(mappedNewU, newU) < 1e-10 && torDist(mappedNewV, newV) < 1e-10, `len=${len} tw=${tw}: new_uv = fract(Uinv * old_uv)`);
          }
        }
      }
      prev = d;
    }
    assert.ok(snaps >= minSnaps, `len=${len}: expected >= ${minSnaps} snaps, got ${snaps}`);
  }

  // Smooth step without Gauss snap returns null (no redundant resampling blur on normal drag frames).
  assert.equal(unimodularLatticeRemap(make2222(2, 0.1), make2222(2, 0.12)), null);
  // Large 1-frame jump across both snaps still resolves cleanly without rounding ambiguity.
  const jump = unimodularLatticeRemap(make2222(2, -0.45), make2222(2, 0.45));
  assert.ok(jump && Math.abs(jump.det) === 1, 'large single-frame twist jump yields exact unimodular remap');
  // REMAP_FS supports Euclidean unimodular mode while preserving the 27-shader registry.
  assert.ok(FLUID_SHADERS.REMAP_FS.includes('uniform vec4 uEuclidU;'));
  assert.ok(FLUID_SHADERS.REMAP_FS.includes('if (uMode == 1)'));
});

// (some cuts later the piece has the key of the first one, and by that alone the window was taken for its own: on Riemann's sphere blue and orange had changed places in the middle of the stopped picture, Sat 26 Dec 2026)
test('after a cut of 2222 the finer window of a zoom is filled anew, for it lies in the plane that was', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true }), m = makeModel(parseSignature('2222')), f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' }), view = { W: 1180, H: 740, dpr: 2, chart: 'plane', zoom: 3, scaleE: 960, picToDom: { kind: 'E', Vi: [1, 0, 0.2, 0, 1, 0.3, 0, 0, 1] }, tier: 0, gpuClass: 'tablet_high' };
  const goesOn = (says) => { for (let i = 0; i < 30; i++) { f.render(view); f.step(1 / 60, { tier: 0, gpuClass: 'tablet_high' }); } assert.equal(f.stats().zoomActive, true, says); };
  const cut = (a, b) => { const was = m.st; if (was.vis) doJoin(m, 1); const st = m.st; doCut(m, { f: a }, { f: b }); m.st.view = tcPillowAnew(st, m.st, null); return buildFluidDomain(m); };
  try {
    const first = buildFluidDomain(m);
    f.setVisible(true); f.setDomain(first, { preserve: false, burst: false }); goesOn('the window is there');
    // (a slider's piece leaves it: it is filled anew by the piece's key, in the next picture)
    const slid = makeModel(parseSignature('2222')); slid.st.len = 2.02; f.setDomain(buildFluidDomain(slid), { preserve: true }); assert.equal(f.stats().zoomActive, true, 'under a slider');
    f.setDomain(first, { preserve: true }); goesOn('and back');
    // (the cut about 1 and 2 is the one about 0 and 3, which is there: it changes nothing, cutFlat, and the window is its own still)
    for (const [a, b, isAnew] of [[0, 3, true], [1, 2, false], [0, 1, true]]) { const next = cut(a, b); f.setDomain(next, { preserve: true, burst: false }); assert.equal(f.stats().zoomActive, !isAnew, `cut about ${a} and ${b}`); goesOn(`${a} and ${b}, a few pictures later`); if (b === 1) assert.equal(next.key, first.key, 'the key of the first piece again'); }
  } finally { env.restore(); }
});

test('createFluidLoop emits brush sparkles when drawing in both Fluid and Jets modes (respecting Tier 2 and dark strokes)', async () => {
  const { createFluidLoop } = await import('../src/fluid-loop.js');
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    let printKind = 'fluid';
    let tier = 0;
    const m = makeModel(parseSignature('3333'));
    const disc = {
      rect: () => ({ width: 500, height: 500 }),
      Rpx: () => 235,
      scaleE: 100,
      zoom: 1,
      stop: () => {},
      paintView: () => ({ W: 500, H: 500, Rpx: 235, chart: 'disc', scale: 100 }),
      toPoint: (x, y) => {
        const u = (x - 250) / 235, v = (250 - y) / 235;
        const r2 = u * u + v * v;
        if (r2 >= 0.99) return null;
        return { z: [u, v], p: [2 * u / (1 - r2), 2 * v / (1 - r2), (1 + r2) / (1 - r2)] };
      },
    };
    const fl = createFluidLoop({
      canvas: env.overlayCanvas,
      getModel: () => m,
      getDisc: () => disc,
      getPrintKind: () => printKind,
      getChartKind: () => 'disc',
      getUhpAngle: () => 0,
      isDark: () => true,
      isShown2: () => true,
      isDecomposing: () => false,
      getTier: () => tier,
      request: () => {},
    });
    fl.applyOnLoad();

    // 1. Fluid Draw mode: drag emits sparks
    assert.equal(fl.getMode(), 'draw');
    const p1 = disc.toPoint(250, 250);
    const p2 = disc.toPoint(290, 240);
    fl.onPaintStart(p1, 1, [250, 250]);
    fl.onPaintMove(p1, p2, 1, [290, 240]);
    fl.stepAndRender(1 / 60);
    assert.ok(fl.gl.stats().sparks.born > 0, 'Fluid drag should emit shooting sparkles');
    assert.ok(fl.gl.stats().sparks.alive > 0, 'Fluid drag sparks should be alive');
    fl.onPaintEnd(1, false, p2, 0.01, [290, 240]);

    // 2. Fluid Draw mode: tap emits radial burst of sparkles
    fl.gl.clear();
    assert.equal(fl.gl.stats().sparks.alive, 0);
    fl.onPaintStart(p1, 2, [250, 250]);
    fl.onPaintEnd(2, true, p1, 0.01, [250, 250]);
    fl.stepAndRender(1 / 60);
    assert.ok(fl.gl.stats().sparks.alive >= 4, 'Fluid tap should emit radial sparkles');

    // 3. Jets Draw mode: drag emits brush sparkles (using reserved emitter slots; flush via onPaintEnd before raw gl.step so jets themselves aren't fed)
    printKind = 'jets';
    fl.applyOnPrintChange('jets', true);
    fl.setMode('draw');
    assert.equal(fl.getMode(), 'draw');
    fl.gl.clear();
    const bornBeforeJetsDraw = fl.gl.stats().sparks.born;
    fl.onPaintStart(p1, 3, [250, 250]);
    fl.onPaintMove(p1, p2, 3, [290, 240]);
    fl.onPaintEnd(3, false, p2, 0.01, [290, 240]);
    fl.gl.step(1 / 60);
    assert.ok(fl.gl.stats().sparks.born > bornBeforeJetsDraw, 'Jets Draw drag should emit brush sparkles');

    // 4. Tier 2 disables brush sparkles
    printKind = 'fluid';
    fl.applyOnPrintChange('fluid', true);
    fl.gl.clear();
    tier = 2;
    const bornTier2 = fl.gl.stats().sparks.born;
    fl.onPaintStart(p1, 4, [250, 250]);
    fl.onPaintMove(p1, p2, 4, [290, 240]);
    fl.onPaintEnd(4, false, p2, 0.01, [290, 240]);
    fl.stepAndRender(1 / 60);
    assert.equal(fl.gl.stats().sparks.born, bornTier2, 'Tier 2 must suppress brush sparkles');

    // 5. Every 5th stroke is dark-ink eraser: must not emit sparkles even at Tier 0
    tier = 0;
    const bornDark = fl.gl.stats().sparks.born;
    fl.onPaintStart(p1, 5, [250, 250]);
    fl.onPaintMove(p1, p2, 5, [290, 240]);
    fl.onPaintEnd(5, false, p2, 0.01, [290, 240]);
    fl.stepAndRender(1 / 60);
    assert.equal(fl.gl.stats().sparks.born, bornDark, 'Dark eraser stroke must not emit sparkles');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('adaptive 1024x1024 dye grid activates on magnified views, where 512 would be soft, and on large cusped Klein while preserving 512x512 baseline', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    // 1. On the Poincare disc at 1x compact *642 stays at 512x512 (0.9 px to a texel), and 3333, which would be soft on it
    //    (2.2 px), has 1024x1024 since Sun 27 Dec 2026; compact *237 stays 512x512 even in Klein;
    //    broader domains (3333, 222i, o2 with maxH >= 0.36) upgrade to 1024x1024 dye / 224x224 sim in Klein!
    const m642 = makeModel(parseSignature('*642'));
    const d642 = buildFluidDomain(m642);
    f.setDomain(d642, { preserve: false });
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 1, picToDom: picToDomMatrix(m642, d642), dark: true });
    assert.equal(f.stats().dyeRes, 512);
    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false });
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 1, picToDom: picToDomMatrix(m3333, d3333), dark: true });
    assert.equal(f.stats().dyeRes, 1024, 'where a texel of 512 would take over 1.65 px the grid is 1024');
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 1, picToDom: picToDomMatrix(m3333, d3333), dark: true });
    assert.equal(f.stats().dyeRes, 1024, '3333 Klein upgrades to 1024x1024 dye grid');
    assert.equal(f.stats().simRes, 224, '3333 Klein upgrades to 224x224 sim grid');

    for (const sig of ['222i', 'o2']) {
      const mk = makeModel(parseSignature(sig));
      const dk = buildFluidDomain(mk);
      f.setDomain(dk, { preserve: false });
      f.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 1, picToDom: picToDomMatrix(mk, dk), dark: true });
      assert.equal(f.stats().dyeRes, 1024, `${sig} Klein upgrades to 1024x1024 dye grid`);
      assert.equal(f.stats().simRes, 224, `${sig} Klein upgrades to 224x224 sim grid`);
    }

    const m237 = makeModel(parseSignature('*237'));
    const d237 = buildFluidDomain(m237);
    f.setDomain(d237, { preserve: false });
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 1, picToDom: picToDomMatrix(m237, d237), dark: true });
    assert.equal(f.stats().dyeRes, 512, 'compact *237 stays 512x512 in Klein');

    // 2. Zooming 3*3 to 2.5x smoothly upgrades dyeRes to 1024 and preserves live sparks/ink; zooming back to 1x returns to 512
    const m3s3 = makeModel(parseSignature('3*3'));
    const d3s3 = buildFluidDomain(m3s3);
    f.setDomain(d3s3, { preserve: false });
    f.queueSplat({ kind: 'E', uv: [0.5, 0.5], v: [1, 0], color: [0.2, 0.9, 0.8], radius: 0.08, sparks: 4, sparkFrom: 1 });
    f.step(1 / 60);
    assert.equal(f.stats().dyeRes, 512);
    assert.equal(f.stats().sparks.alive, 4);
    f.render({ W: 1280, H: 800, dpr: 2, zoom: 2.5, picToDom: picToDomMatrix(m3s3, d3s3), dark: true });
    assert.equal(f.stats().dyeRes, 1024, 'zoom >= 1.75 upgrades desktop dyeRes to 1024');
    assert.equal(f.stats().sparks.alive, 4, 'preserve-resize keeps live sparks alive');
    f.render({ W: 1280, H: 800, dpr: 2, zoom: 1.0, picToDom: picToDomMatrix(m3s3, d3s3), dark: true });
    assert.equal(f.stats().dyeRes, 512, 'zoom back to 1.0 restores 512');

    // 3. *iii in Klein chart upgrades to 1024x1024 even at 1x, and in the Disc of a small picture stays at 512x512
    const mIii = makeModel(parseSignature('*iii'));
    const dIii = buildFluidDomain(mIii);
    f.setDomain(dIii, { preserve: false });
    f.render({ W: 1000, H: 700, dpr: 1, chart: 'disc', zoom: 1, picToDom: picToDomMatrix(mIii, dIii), dark: true });
    assert.equal(f.stats().dyeRes, 512);
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 1, picToDom: picToDomMatrix(mIii, dIii), dark: true });
    assert.equal(f.stats().dyeRes, 1024, '*iii Klein upgrades to 1024x1024 dye grid');
    assert.equal(f.stats().simRes, 224, '*iii Klein upgrades to 224x224 sim grid');

    // 4. Rosette (3.) upgrades both simRes (256 desktop) and dyeRes (1024 desktop) for wallpaper-class crispness
    const mRos = makeModel(parseSignature('3.'));
    const dRos = buildFluidDomain(mRos);
    f.setDomain(dRos, { preserve: false });
    assert.equal(f.stats().simRes, 256, 'desktop rosette upgrades to 256x256 sim grid');
    assert.equal(f.stats().dyeRes, 1024, 'desktop rosette upgrades to 1024x1024 dye grid');

    // 5. Fast hyperbolic scrolling uses precompiled 2-pass FLOW_FLUID_H_FS in every chart with 0 new compiles
    setFlags({ 'fluid.hypZoom': false });
    f.setDomain(d642, { preserve: false });
    const compiledBefore = env.events.programsCompiled;
    const M0 = picToDomMatrix(m642, d642);
    const M1 = {
      kind: 'H',
      M: [1.12, 0.08, 0.51, 0.08, 1.02, 0.14, 0.51, 0.14, 1.13],
      flip: false,
    };
    const flowDraws = [], { gl } = env;
    const { useProgram, uniform1i, drawArrays } = gl;
    let isFlow = false, meshMode;
    gl.useProgram = p => {
      isFlow = p?.uniforms.includes('uTapsMat') && p.uniforms.includes('uUhp');
      useProgram(p);
    };
    gl.uniform1i = (loc, value) => {
      if (isFlow && loc?.name === 'uMeshMode') meshMode = value;
      uniform1i(loc, value);
    };
    gl.drawArrays = (mode, first, count) => {
      if (isFlow) flowDraws.push([meshMode, count]);
      drawArrays(mode, first, count);
    };
    for (const chart of [...CHARTS.filter((c) => c !== 'disc'), 'disc']) {   // (the disc last: what follows is a zoom of it)
      flowDraws.length = 0;
      assert.equal(f.render({
        W: 1200,
        H: 900,
        dpr: 2,
        chart,
        zoom: 1,
        picToDom: M1,
        before: M0,
        open: 2,
        taps: 6,
        dark: true,
      }), true, `2-pass hyperbolic flow blur renders cleanly on ${chart}`);
      const passes = f.stats().flowTaps.passes;
      assert.ok(passes >= 2);
      assert.deepEqual(flowDraws.slice(-passes), Array(passes).fill((chart === 'uhp' || chart === 'band') ? [0, 3] : [1, 30]),
        'all flow passes use the disc mesh and restore the full triangle on switching to the half-plane');
    }
    // Zoomed hyperbolic drag (zoom = 2.5) also uses 2-pass FLOW_FLUID_H_FS with 0 new shader compiles
    assert.equal(f.render({
      W: 1200,
      H: 900,
      dpr: 2,
      chart: 'disc',
      zoom: 2.5,
      zooming: true,
      picToDom: M1,
      before: M0,
      open: 2,
      taps: 6,
      dark: true,
    }), true, 'zoomed hyperbolic drag uses 2-pass FLOW_FLUID_H_FS');
    assert.deepEqual(flowDraws.at(-1), [0, 3], 'a disc covering the entire viewport uses the full triangle');
    Object.assign(gl, { useProgram, uniform1i, drawArrays });
    assert.equal(f.stats().dyeRes, 512, 'active zooming: true holds dyeRes steady at 512 mid-gesture');
    assert.equal(env.events.programsCompiled, compiledBefore, 'FLOW_FLUID_H_FS and REMAP_FS are precompiled (0 compile hitch)');

    // Once zooming settles (zooming: false), adaptive 1024x1024 dye grid upgrades with 0 shader compiles
    assert.equal(f.render({
      W: 1200,
      H: 900,
      dpr: 2,
      chart: 'disc',
      zoom: 2.5,
      zooming: false,
      picToDom: M1,
      dark: true,
    }), true);
    assert.equal(f.stats().dyeRes, 1024, 'settled zoom upgrades dyeRes to 1024');
    assert.equal(env.events.programsCompiled, compiledBefore, 'settle dye upgrade triggers 0 shader compiles (REMAP_FS precompiled)');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('FLOW_FLUID_H_FS keeps the coprime pair and subdivides only a sparse first step on lowBlur', () => {
  assert.ok(FLUID_SHADERS.FLOW_FLUID_H_FS.includes('uTapsMat[24]'), 'FLOW_FLUID_H_FS supports up to 24 taps per pass');
  assert.ok(FLUID_SHADERS.FLOW_FLUID_H_FS.includes('uniform vec2 uSrcScale;'), 'FLOW_FLUID_H_FS supports uSrcScale sub-rect sampling');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const uTapsWrites = [];
  const uSrcScaleWrites = [];
  const origU1i = env.gl.uniform1i;
  const origU2f = env.gl.uniform2f;
  env.gl.uniform1i = (loc, v) => {
    if (loc && loc.name === 'uTaps') uTapsWrites.push(v);
    origU1i(loc, v);
  };
  env.gl.uniform2f = (loc, a, b) => {
    if (loc && loc.name === 'uSrcScale') uSrcScaleWrites.push([a, b]);
    origU2f(loc, a, b);
  };
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('*238'));
    const dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });
    const M0 = { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1], flip: false };

    // Extreme travel (~0.88 disc radii * 450 px * open=2 -> flowTravelPx ~ 792, tentTravel ~ 396 >= 60)
    const M1 = {
      kind: 'H',
      M: [1.8106555673243747, 0, 1.5094613554121725, 0, 1, 0, 1.5094613554121725, 0, 1.8106555673243747],
      flip: false,
    };
    uTapsWrites.length = 0;
    uSrcScaleWrites.length = 0;
    assert.equal(f.render({ W: 1200, H: 1000, dpr: 2, chart: 'disc', Rpx: 450, picToDom: M1, before: M0, open: 2.0, taps: 8, dark: true }), true);
    assert.deepEqual(f.stats().flowTaps ? { n1: f.stats().flowTaps.n1, n2: f.stats().flowTaps.n2, total: f.stats().flowTaps.total } : null, { n1: 20, n2: 21, total: 41 });
    assert.ok(f.stats().flowTaps.tentTravel >= 60);
    assert.ok(uTapsWrites.includes(20) && uTapsWrites.includes(21), `expected uTaps 20 and 21, got ${JSON.stringify(uTapsWrites)}`);
    assert.deepEqual(uSrcScaleWrites[uSrcScaleWrites.length - 1], [1, 1]);

    // A 13 by 14 pass pair leaves gaps at this speed. The first pass
    // splits the intervals without making the exposure longer.
    setKnob('fluid.displayFilter', 'bilinear');
    uTapsWrites.length = 0;
    assert.equal(f.render({ W: 1200, H: 1000, dpr: 2, chart: 'disc', Rpx: 450, picToDom: M1, before: M0, open: 2.0, taps: 8, dark: true }), true);
    const fast = f.stats().flowTaps;
    assert.deepEqual([fast.n0, fast.n1, fast.n2, fast.total, fast.effective], [2, 13, 14, 29, 364]);
    assert.deepEqual(uTapsWrites.slice(-3), [2, 13, 14]);

    const Mshort = { kind: 'H', M: [Math.cosh(.4), 0, Math.sinh(.4), 0, 1, 0, Math.sinh(.4), 0, Math.cosh(.4)], flip: false };
    uTapsWrites.length = 0;
    assert.equal(f.render({ W: 1200, H: 1000, dpr: 2, chart: 'disc', Rpx: 450, picToDom: Mshort, before: M0, open: 2.0, taps: 8, dark: true }), true);
    assert.deepEqual(f.stats().flowTaps ? { n1: f.stats().flowTaps.n1, n2: f.stats().flowTaps.n2, total: f.stats().flowTaps.total } : null, { n1: 13, n2: 14, total: 27 });
    assert.ok(uTapsWrites.includes(13) && uTapsWrites.includes(14));

    // Moderate travel (tentTravel in [18, 60)) scales monotonically on full quality (no step-plateau jump)
    setKnob('fluid.displayFilter', 'catmull');
    const c = Math.cosh(0.10), s = Math.sinh(0.10);
    const Mmid = { kind: 'H', M: [c, 0, s, 0, 1, 0, s, 0, c], flip: false };
    assert.equal(f.render({ W: 1200, H: 1000, dpr: 2, chart: 'disc', Rpx: 450, picToDom: Mmid, before: M0, open: 2.0, taps: 8, dark: true }), true);
    const mt = f.stats().flowTaps;
    assert.ok(mt.tentTravel >= 18 && mt.tentTravel < 60);
    assert.equal(mt.n2, mt.n1 + 1, 'coprime pass pair preserved');
    assert.ok(mt.n1 >= 11 && mt.n1 <= 20, `expected smooth n1 in [11, 20], got ${mt.n1}`);

    // Continuous Play travel (tentTravel in [9.5, 18), e.g. o33 12.7-15.9 px/f) keeps tapGap <= 1.5 px and <= Mmid
    const cp = Math.cosh(0.035), sp = Math.sinh(0.035);
    const Mplay = { kind: 'H', M: [cp, 0, sp, 0, 1, 0, sp, 0, cp], flip: false };
    assert.equal(f.render({ W: 1200, H: 1000, dpr: 2, chart: 'disc', Rpx: 450, picToDom: Mplay, before: M0, open: 2.0, taps: 8, dark: true }), true);
    const pt = f.stats().flowTaps;
    assert.ok(pt.tentTravel >= 9.5 && pt.tentTravel < 18, `expected tentTravel in [9.5, 18), got ${pt.tentTravel}`);
    assert.equal(pt.n2, pt.n1 + 1);
    assert.ok(pt.n1 >= 10 && pt.n1 <= mt.n1, `play taps (${pt.n1}) <= moderate travel taps (${mt.n1})`);
    assert.ok(pt.tentTravel / pt.n1 <= 1.5 && pt.tentTravel / pt.n2 <= 1.5, `tapGap must stay <= 1.5 px (got ${pt.tentTravel}/${pt.n1})`);
  } finally {
    setKnob('fluid.displayFilter', 'catmull');
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('movingTouch adaptive Jets mode scales shutScale to 0.75 and cuspCadence to half on tablet/phone, smoothly restoring at rest with zero FBO reallocation', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const uSrcScaleWrites = [];
  const uCuspCountWrites = [];
  let texCreates = 0;
  let texDeletes = 0;
  const origU2f = env.gl.uniform2f;
  const origU1i = env.gl.uniform1i;
  const origCreateTex = env.gl.createTexture;
  const origDeleteTex = env.gl.deleteTexture;
  env.gl.uniform2f = (loc, a, b) => {
    if (loc && loc.name === 'uSrcScale') uSrcScaleWrites.push([a, b]);
    origU2f(loc, a, b);
  };
  env.gl.uniform1i = (loc, v) => {
    if (loc && loc.name === 'uCuspCount') uCuspCountWrites.push(v);
    origU1i(loc, v);
  };
  env.gl.createTexture = () => { texCreates++; return origCreateTex(); };
  env.gl.deleteTexture = (t) => { texDeletes++; origDeleteTex(t); };

  try {
    // 1. Tablet environment (1024x1366, pointer: coarse -> isTouch=true, isPhone=false)
    globalThis.screen = { width: 1024, height: 1366 };
    globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    defineKnob('fluid.cuspCadence', ['auto', 'half', 'zoom', 'off'], 'auto');
    setKnob('fluid.cuspCadence', 'auto');
    setFlags({ 'fluid.fastShutter': true });

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(f.stats().isPhone, false);
    assert.equal(f.stats().isMobile, true);
    assert.equal(f.stats().shutScale, 1.0);
    assert.equal(f.stats().cuspCadence, 'auto');

    const m23i = makeModel(parseSignature('23i'));
    const dom23i = buildFluidDomain(m23i);
    f.setDomain(dom23i, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m23i, dom23i);
    const M1 = { kind: 'H', M: [1.12, 0.08, 0.51, 0.08, 1.02, 0.14, 0.51, 0.14, 1.13], flip: false };

    // Rest frame pre-allocates full-size shut FBOs once
    f.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', picToDom: M0, dark: true });
    const texCreatesAtRest = texCreates;
    const texDeletesAtRest = texDeletes;

    // movingTouch active at Tier 0 -> tablet keeps full shutScale = 1.0 (S9) and cuspCadence = 'half';
    // at Tier 1 -> shutScale = 0.75, uCuspCount stays > 0, zero FBO reallocation
    uSrcScaleWrites.length = 0;
    uCuspCountWrites.length = 0;
    f.step(1 / 60, { movingTouch: true, tier: 0 });
    assert.equal(f.stats().movingTouch, true);
    assert.equal(f.stats().cuspCadence, 'half');
    f.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 2.0, taps: 6, dark: true, movingTouch: true, tier: 0 });
    assert.equal(f.stats().shutScale, 1.0);
    uSrcScaleWrites.length = 0;
    f.step(1 / 60, { movingTouch: true, tier: 1 });
    f.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 2.0, taps: 6, dark: true, movingTouch: true, tier: 1 });
    assert.equal(f.stats().shutScale, 0.75);
    assert.equal(f.stats().cuspCadence, 'half');
    assert.equal(texCreates, texCreatesAtRest, 'movingTouch must NOT reallocate shut FBO textures');
    assert.equal(texDeletes, texDeletesAtRest, 'movingTouch must NOT delete shut FBO textures');
    const lastScale = uSrcScaleWrites[uSrcScaleWrites.length - 1];
    assert.ok(lastScale && Math.abs(lastScale[0] - 0.75) < 0.01 && Math.abs(lastScale[1] - 0.75) < 0.01, `expected uSrcScale ~0.75, got ${JSON.stringify(lastScale)}`);
    assert.ok(uCuspCountWrites.some((v) => v > 0), 'half cadence keeps cusps visible (zero pop discontinuity)');

    // Explicit knob 'off' is never overridden by movingTouch
    setKnob('fluid.cuspCadence', 'off');
    f.step(1 / 60, { movingTouch: true });
    assert.equal(f.stats().cuspCadence, 'off');
    setKnob('fluid.cuspCadence', 'auto');

    // Finger lifts while coasting (movingTouch: false, shut active) -> shutScale smoothly restores toward 1.0
    const coastScales = [];
    for (let k = 0; k < 6; k++) {
      f.step(1 / 60, { movingTouch: false });
      f.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 2.0, taps: 6, dark: true, movingTouch: false });
      coastScales.push(f.stats().shutScale);
      assert.equal(f.stats().cuspCadence, 'auto');
    }
    assert.ok(coastScales[0] > 0.75 && coastScales[0] < 1.0, `smooth ramp begins from 0.75 (got ${coastScales[0]})`);
    for (let k = 1; k < coastScales.length; k++) {
      assert.ok(coastScales[k] >= coastScales[k - 1], `shutScale monotonically restores (${coastScales.join(', ')})`);
    }
    assert.equal(texCreates, texCreatesAtRest, 'smooth restore triggers 0 FBO allocations');

    // Rest frame snaps cleanly to 1.0
    f.render({ W: 1024, H: 1366, dpr: 2, chart: 'disc', picToDom: M1, dark: true, movingTouch: false });
    assert.equal(f.stats().shutScale, 1.0);
    assert.equal(f.stats().movingTouch, false);

    // 2. Desktop environment (pointer: fine -> isTouch=false): movingTouch leaves shutScale=1.0 and cuspCadence='auto'
    globalThis.screen = { width: 1440, height: 900 };
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    const fDesk = createFluidGL(env.overlayCanvas);
    fDesk.setVisible(true);
    fDesk.setDomain(dom23i, { preserve: false, burst: false });
    fDesk.step(1 / 60, { movingTouch: true });
    fDesk.render({ W: 1440, H: 900, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 2.0, taps: 6, dark: true, movingTouch: true });
    assert.equal(fDesk.stats().isMobile, false);
    assert.equal(fDesk.stats().shutScale, 1.0);
    assert.equal(fDesk.stats().cuspCadence, 'auto');
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    setKnob('fluid.cuspCadence', 'auto');
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('offscreen discs skip refinement, a visible pan opens it and a complete miss lets it fade', () => {
  for (const chart of ['disc', 'klein']) {
    const env = createMockWebGL2Env();
    try {
      resetFlags();
      const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
      f.setVisible(true);
      const m = makeModel(parseSignature('3333')), d = buildFluidDomain(m);
      f.setDomain(d, { preserve: false, burst: false, chart });
      const { viewport: { width: W, height: H }, dpr } = pick('laptop')[0];
      const Rpx = 8 * .47 * Math.min(W,H);
      const view = { W, H, dpr, chart, zoom: 8, Rpx, picToDom: picToDomMatrix(m,d), dark: true };
      const draw = (cx,cy,n) => {
        for (let i = 0; i < n; i++) {
          f.step(1 / 60);
          f.render({ ...view, cx, cy });
        }
        return f.stats().hypZoomActive;
      };
      assert.equal(draw(-.8*Rpx,-.8*Rpx,16), false, chart);
      assert.equal(draw(-.5*Rpx,H/2,70), true, chart);
      assert.ok(f.getFidelityMetrics().regionPpt.center > 0);
      assert.equal(draw(-2*Rpx,H/2,150), false, chart);
      assert.equal(draw(W/2,H/2,16), true, chart);
    } finally {
      resetFlags();
      env.restore();
    }
  }
});

test('zoom children lay fresh ink once while narrow jets still move on every solver substep', () => {
  const shaders = [FLUID_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS, ZOOM_SPLAT_SHADERS, ZOOM_INK_SHADERS];
  const { viewport: { width: W, height: H }, dpr } = pick('pixel-10')[0];
  for (const [sig, chart] of [['*642', 'uhp'], ['*248', 'disc'], ['4*2', 'plane']]) {
    for (const [multiscale, tiles] of [[false, true], [false, false], [true, true], [true, false]]) {
      const env = createMockWebGL2Env({ shaders });
      try {
        setFlags({ 'fluid.inkTiles': tiles });
        const { gl } = env, { viewport, useProgram, drawArrays } = gl;
        let size, tag;
        const curlSizes = [];
        gl.viewport = (x, y, w, h) => { size = w; viewport(x, y, w, h); };
        gl.useProgram = p => { tag = p?.tag; useProgram(p); };
        gl.drawArrays = (...args) => {
          if (tag === 'CURL_FS') curlSizes.push(size);
          drawArrays(...args);
        };
        const f = createFluidGL(env.overlayCanvas);
        f.setVisible(true);
        f.setTuning({ multiscale });
        const model = makeModel(parseSignature(sig)), dom = buildFluidDomain(model);
        const hyp = dom.kind === 'H', prefix = hyp ? 'HYP_ZOOM_' : 'ZOOM_';
        f.setDomain(dom, { burst: false, preserve: false, chart });
        const view = { W, H, dpr, chart, picToDom: picToDomMatrix(model, dom), zoom: chart === 'uhp' ? 1 : 4, playing: true };
        for (let i = 0; i < 12; i++) f.render(view);
        assert.ok(hyp ? f.stats().hypZoomActive : f.stats().zoomActive, sig);
        const push = { kind: dom.kind, radius: 0.01, dyeRadius: 0.01, color: [0.4, 0.7, 0.8],
          ...(hyp ? { copies: [{ q: [0, 0, 1], v: [2, 0] }] } : { uv: [0.5, 0.5], v: [2, 0] }) };
        const draws = env.events.drawsByTag;
        const count = name => draws.get(prefix + name + '_FS') || 0;
        for (const hz of [120, 60]) {
          const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
          const label = sig + ' multiscale=' + multiscale + ' tiles=' + tiles + ' Hz=' + hz;
          f.queueSplat(push);
          f.queueSplat({ ...push, inkOnly: true });
          draws.clear();
          curlSizes.length = 0;
          f.step(1 / hz, { playing: true, stepClock });
          const steps = hz === 60 ? 2 : 1;
          assert.equal(stepClock.steps, steps, label);
          assert.equal(stepClock.childSteps, steps, label);
          assert.ok(Math.abs(stepClock.childMs - 1000 / hz) < 1e-6, label);
          assert.equal(count('SPLAT_VEL'), multiscale ? steps : 0, label);
          const tiled = tiles && !multiscale;
          assert.equal(count('INK'), tiled ? 1 : 0, label);
          assert.equal(count('SPLAT_DYE'), tiled ? 0 : 1, label);
          assert.deepEqual(curlSizes, Array(steps).fill(f.stats().simRes), label);
          f.render(view);
        }
      } finally {
        resetFlags();
        env.restore();
      }
    }
  }
});

test('paused camera changes never rewrite the dye grids in any geometry', () => {
  const { viewport: { width: W, height: H }, dpr } = pick('laptop')[0];
  for (const [sig, chart, active] of [
    ['3333', 'disc', 'hypZoomActive'], ['of', 'uhp', 'hypZoomActive'],
    ['*532', 'globe', 'sphereZoomActive'], ['4*2', 'plane', 'zoomActive'],
  ]) {
    const env = createMockWebGL2Env({ fboFloatComplete: true });
    try {
      resetFlags();
      const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
      const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m);
      f.setVisible(true);
      f.setDomain(d, { preserve: false, burst: false, chart });
      const view = { W, H, dpr, chart, picToDom: picToDomMatrix(m, d) };
      f.render({ ...view, zoom: 4 });
      f.step(1 / 60);
      f.render({ ...view, zoom: 4 });
      const before = f.getFidelityMetrics();
      assert.ok(f.stats()[active] && before.dyeReprojections > 0, chart);
      for (const zoom of [8, 1, 2, 12]) {
        assert.ok(f.render({ ...view, zoom, paused: true }), chart);
        assert.ok(f.stats()[active], chart);
        const after = f.getFidelityMetrics();
        assert.equal(after.dyeRes, before.dyeRes, chart);
        assert.equal(after.dyeReprojections, before.dyeReprojections, chart);
      }
      f.step(1 / 60);
      f.render({ ...view, zoom: 12 });
      assert.ok(f.getFidelityMetrics().dyeReprojections > before.dyeReprojections, chart + ' resumes');
    } finally { resetFlags(); env.restore(); }
  }
});

test('universal multi-scale: UHP 1x, phone 3333 4x, sphere *532 4x, Euclidean plane 4x, and honest worstPpt fidelity', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    // 1. UHP of at 1x activates hypZoomGL for sharp top + reports honest metrics
    const mOf = makeModel(parseSignature('of'));
    const dOf = buildFluidDomain(mOf);
    f.setDomain(dOf, { preserve: false, burst: false });
    const p2dOf = picToDomMatrix(mOf, dOf);
    f.render({ W: 1280, H: 800, dpr: 1, chart: 'uhp', picToDom: p2dOf, zoom: 1 });
    assert.equal(f.stats().hypZoomActive, true, 'of UHP activates hypZoomGL at 1x');
    const fmOf = f.getFidelityMetrics();
    assert.ok(fmOf.worstPpt >= fmOf.centerPpt - 1e-6);
    assert.ok(fmOf.regionPpt.top > 0 && fmOf.regionPpt.bottom > 0);

    // 2. Spherical *532 at 4x activates sphereZoomGL and forwards brush splats
    const m532 = makeModel(parseSignature('*532'));
    const d532 = buildFluidDomain(m532);
    f.setDomain(d532, { preserve: false, burst: false });
    f.render({ W: 1280, H: 800, dpr: 1, chart: 'globe', picToDom: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, zoom: 4 });
    assert.equal(f.stats().sphereZoomActive, true, '*532 globe 4x activates sphereZoomGL');
    assert.ok(f.getFidelityMetrics().dyeFootprintCssPx > 0, 'the sphere draw reports projected dye spacing');
    assert.ok(f.getFidelityMetrics().regionPpt.center > 0);
    f.queueSplat({ kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.3, 0.9, 0.8], radius: 0.04, isBrush: true, alphaGain: 1.3 });
    assert.equal(f.step(1 / 60), true);

    // 3. Euclidean plane upgrades dyeRes to 1024 and activates zoomGL when zoomed deeply
    const m42 = makeModel(parseSignature('4*2'));
    const d42 = buildFluidDomain(m42);
    f.setDomain(d42, { preserve: false, burst: false });
    f.render({ W: 800, H: 800, dpr: 1, chart: 'plane', picToDom: picToDomMatrix(m42, d42), zoom: 4 });
    assert.ok(f.getFidelityMetrics().regionPpt.left > 0 && f.getFidelityMetrics().regionPpt.right > 0);
    assert.equal(f.stats().dyeRes, 1024);
    assert.equal(f.stats().zoomActive, true);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('desktop_high Tier 0 lifts 1.65e6 cap, upgrades 3333 UHP to 1024 + sharp child coverage, threads curDpr PPT, and skips gl3 coarse slider pop', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);

    // 1. Area cap tiered by gpuClass + tier (native 2x 1884x1408 = 10.61M <= 12M on desktop_high Tier 0)
    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    const p3333 = picToDomMatrix(m3333, d3333);
    f.setDomain(d3333, { preserve: false, burst: false });
    f.render({ W: 1884, H: 1408, dpr: 2, chart: 'disc', picToDom: p3333, tier: 0 });
    let fm = f.getFidelityMetrics();
    assert.equal(fm.wPx, 3768);
    assert.equal(fm.hPx, 2816);

    f.render({ W: 1884, H: 1408, dpr: 2, chart: 'disc', picToDom: p3333, tier: 0, gpuClass: 'desktop_igpu' });
    fm = f.getFidelityMetrics();
    assert.ok(fm.wPx * fm.hPx <= 1.66e6, 'desktop_igpu Tier 0 caps near 1.65e6');

    f.render({ W: 1884, H: 1408, dpr: 2, chart: 'disc', picToDom: p3333, tier: 1, gpuClass: 'desktop_high' });
    fm = f.getFidelityMetrics();
    assert.ok(fm.wPx * fm.hPx <= 1.01e6, 'Tier 1 caps near 1.0e6');

    f.render({ W: 1884, H: 1408, dpr: 2, chart: 'disc', picToDom: p3333, tier: 0, gpuClass: 'mobile_mid' });
    fm = f.getFidelityMetrics();
    assert.ok(fm.wPx * fm.hPx <= 1.46e6, 'mobile Tier 0 caps near 1.45e6');

    // 2. 3333 UHP upgrades to 1024 on desktop_high Tier 0, covers 620x820@2 cleanly, and steps down at Tier 1
    for (let k = 0; k < 60; k++) {
      f.step(1 / 60);
      f.render({ W: 620, H: 820, dpr: 2, chart: 'uhp', zoom: 1, picToDom: p3333, tier: 0 });
    }
    assert.equal(f.stats().dyeRes, 1024);
    assert.equal(f.stats().hypZoomActive, true);
    fm = f.getFidelityMetrics();
    assert.equal(fm.childActive, true);
    assert.ok(fm.centerPpt <= 1.45, `3333 UHP centerPpt=${fm.centerPpt} <= 1.45`);
    assert.ok(fm.worstPpt <= 2.75, `3333 UHP worstPpt=${fm.worstPpt} <= 2.75`);

    for (let k = 0; k < 40; k++) {
      f.step(1 / 60);
      f.render({ W: 620, H: 820, dpr: 2, chart: 'uhp', zoom: 2, picToDom: p3333, tier: 0 });
    }
    fm = f.getFidelityMetrics();
    assert.ok(fm.worstPpt <= 2.75, `3333 UHP 2x worstPpt=${fm.worstPpt} <= 2.75`);

    f.render({ W: 620, H: 820, dpr: 2, chart: 'uhp', zoom: 1, picToDom: p3333, tier: 1 });
    assert.equal(f.stats().dyeRes, 512, 'UHP Tier 1 keeps 512 dyeRes');

    // 3. DISPLAY_H_FS & DISPLAY_H_FAST_FS keep applyHypChild active across shutter blur without a hard taps<=4 cutoff cliff
    assert.match(FLUID_SHADERS.DISPLAY_H_FS, /dye = applyHypChild\(dye, pos, 0\.0\);/);
    assert.match(FLUID_SHADERS.DISPLAY_H_FAST_FS, /dye = applyHypChild\(dye, pos, 0\.0\);/);

    // 4. Real curDpr passed to E computeViewportPptGrid scales worstPpt at 2x Retina and activates zoomGL on proj
    const mE = makeModel(parseSignature('3*3'));
    const dE = buildFluidDomain(mE);
    f.setDomain(dE, { preserve: false, burst: false });
    f.render({ W: 800, H: 600, dpr: 1, chart: 'plane', zoom: 1, picToDom: picToDomMatrix(mE, dE), tier: 0 });
    const ppt1 = f.getFidelityMetrics().worstPpt;
    f.render({ W: 800, H: 600, dpr: 2, chart: 'plane', zoom: 1, picToDom: picToDomMatrix(mE, dE), tier: 0 });
    const ppt2 = f.getFidelityMetrics().worstPpt;
    assert.ok(ppt2 > ppt1 * 1.9, `E worstPpt scales with curDpr (${ppt1} -> ${ppt2})`);
    for (let k = 0; k < 20 && !f.stats().zoomActive; k++) {
      f.render({ W: 1400, H: 900, dpr: 2, chart: 'plane', zoom: 4, picToDom: picToDomMatrix(mE, dE), tier: 0 });
    }
    assert.equal(f.stats().zoomActive, true);

    // 5. gl3.js skips fastSliderMesh coarse downgrade on desktop_high while honoring explicit knobCoarse
    const gl3Src = fs.readFileSync(new URL('../src/gl3.js', import.meta.url), 'utf8');
    assert.match(gl3Src, /stage3GpuClass\s*=\s*gl\s*\?\s*classifyGpu\(readGlRenderer\(gl\)/);
    assert.match(gl3Src, /allowFastSlider\s*=\s*stage3GpuClass\s*!==\s*'desktop_high'/);
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('P0-A3/A4/A5: one-time sRGB FBO probe, parallel idle lazy shader warmup, and Tier 0 desktop_high smoothing', async (t) => {
  // (this card is through with none till it is told to be, and is given all the same: how many it has at once is in card-programs.test.js)
  t.mock.method((await import('../src/card-programs.js')).theLinks, 'isFull', () => false);
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  let srgbChecks = 0;
  let compileDone = false;
  let linkStatusCalls = 0;
  let curTag = '';
  const drawsByTag = new Map();
  const progTags = new Map();
  const origCheck = env.gl.checkFramebufferStatus.bind(env.gl);
  const origGetExt = env.gl.getExtension.bind(env.gl);
  const origGetProgParam = env.gl.getProgramParameter.bind(env.gl);
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProgram = env.gl.useProgram.bind(env.gl);
  const origDrawArrays = env.gl.drawArrays.bind(env.gl);
  env.gl.shaderSource = (s, src) => {
    for (const [k, v] of Object.entries(FLUID_SHADERS)) {
      if (v === wholeText(src)) s._tag = k;
    }
    return origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s._tag) progTags.set(p, s._tag);
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => {
    curTag = progTags.get(p) || '';
    return origUseProgram(p);
  };
  env.gl.drawArrays = (...a) => {
    drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1);
    return origDrawArrays(...a);
  };
  env.gl.checkFramebufferStatus = (target) => {
    if (env.gl._lastTexInternalFormat === env.gl.SRGB8_ALPHA8) srgbChecks++;
    return origCheck(target);
  };
  env.gl.getExtension = (name) => (
    name === 'KHR_parallel_shader_compile'
      ? { COMPLETION_STATUS_KHR: 0x91B1 }
      : origGetExt(name)
  );
  env.gl.getProgramParameter = (p, pname) => {
    if (pname === 0x91B1) return compileDone;
    if (pname === env.gl.LINK_STATUS) linkStatusCalls++;
    return origGetProgParam(p, pname);
  };

  const prevPressureKnob = knob('fluid.pressureIters');
  try {
    resetFlags();
    clearForcedKnobs();
    if (prevPressureKnob !== undefined) setKnob('fluid.pressureIters', 14);
    setFlags({ 'fluid.hypZoom': false });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(srgbChecks, 1, 'SRGB8_ALPHA8 FBO renderability probed exactly once at context init');

    const mH = makeModel(parseSignature('23i'));
    const dH = buildFluidDomain(mH);
    f.setDomain(dH, { preserve: false, burst: false });
    const M0 = picToDomMatrix(mH, dH);

    // Repeated shut FBO resizes must not re-probe checkFramebufferStatus
    f.render({ W: 400, H: 400, dpr: 1, chart: 'disc', picToDom: M0, before: M0, open: 1.5, taps: 6 });
    f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0, before: M0, open: 1.5, taps: 6 });
    assert.equal(srgbChecks, 1, 'ensureShutFbos reuses cached srgbFboCap with 0 extra checkFramebufferStatus calls');

    // Desktop high Tier 0 keeps full 14 pressure iters even at high motionAlpha (no binary step-pop), and its ink goes in one pass on every level
    const rounds = countRounds(env.gl);
    drawsByTag.clear();
    f.step(1 / 60, { motionAlpha: 0.9, tier: 0, gpuClass: 'desktop_high' });
    assert.deepEqual([rounds(), drawsByTag.get('PRESSURE_FS')], [14, 7], 'desktop_high Tier 0 keeps full 14 pressure iters');
    assert.deepEqual(['ADVECT_DYE_FS', 'MACCORMACK_DYE_FS'].map((tag) => drawsByTag.get(tag) || 0), [1, 0], 'desktop_high Tier 0 carries its ink in one pass');

    // Tier 1 / non-desktop_high retains surrogate pressure cap
    drawsByTag.clear();
    f.step(1 / 60, { motionAlpha: 0.9, tier: 1, gpuClass: 'desktop_igpu' });
    assert.deepEqual([rounds(), drawsByTag.get('PRESSURE_FS')], [5, 3], 'Tier 1 retains pressure cap');
    assert.deepEqual(['ADVECT_DYE_FS', 'MACCORMACK_DYE_FS'].map((tag) => drawsByTag.get(tag) || 0), [1, 0], 'and so does Tier 1');

    // Idle warmup begins only the 3 hold programs, and behind them the 2 of the ink that a closed figure of the plane wears on a card of the first class (its first
    // picture began them until Thu 31 Dec 2026), deferring the
    // 5 unused flag-off fallbacks (cw-13: splatVelP, splatDyeP, clearP, seepDyeP, displayHP)
    // via KHR_parallel_shader_compile without touching LINK_STATUS.
    // (syncDyeP was a fourth until Wed 23 Dec 2026: it is one of the first picture's since)
    for (let i = 0; i < 3; i++) f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0 });
    const linksBeforeIdle = linkStatusCalls, begun = [];
    for (let i = 0, was = env.events.programsCompiled; i < 9; i++) {
      f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0 });
      begun.push(env.events.programsCompiled - was);
      was = env.events.programsCompiled;
    }
    assert.equal(begun.join(' '), '1 1 1 1 1 0 0 0 0', 'cw-13: begins only the 3 hold programs and the 2 of the worn ink at idle, skipping the 5 flag-off fallbacks');
    assert.equal(linkStatusCalls, linksBeforeIdle, 'does not call LINK_STATUS while queued');

    // While COMPLETION_STATUS_KHR is false, subsequent idle frames never query LINK_STATUS
    f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0 });
    assert.equal(linkStatusCalls, linksBeforeIdle, 'never blocks on LINK_STATUS before COMPLETION_STATUS_KHR');

    // Once compileDone = true, ready cusp batch (<=6) + bloom (4) finalize cleanly
    // (since Wed 23 Dec 2026 a program of the other geometry and one of the idle list are begun and no more: whoever asks for one
    //  takes it. Until then one was taken at each frame, eleven with these and 24 in all)
    compileDone = true;
    f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0 });
    assert.equal(linkStatusCalls, linksBeforeIdle + 10, 'links up to 6 ready cusp + 4 deferred bloom when ready');
    for (let i = 0; i < 10; i++) f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0 });
    assert.equal(linkStatusCalls, linksBeforeIdle + 16, 'finishes all 12 active cusp + 4 bloom, and takes nothing that nobody asked for');

    // Turning off fusePasses/batchSplat/fastShutter afterwards compiles the deferred fallback programs on first demand
    const progsAfterWarm = env.events.programsCompiled;
    setFlags({ 'fluid.fusePasses': false, 'fluid.batchSplat': false, 'fluid.fastShutter': false });
    f.queueSplat({ kind: 'H', q: [0, 0, 1], v: [1, 0] });
    f.step(1 / 60);
    f.render({ W: 600, H: 450, dpr: 1, chart: 'disc', picToDom: M0, before: M0, open: 2, taps: 8 });
    assert.ok(env.events.programsCompiled >= progsAfterWarm + 4, 'turning off fallback flags compiles deferred clearP, splatVelP, splatDyeP, displayHP on demand');
  } finally {
    if (prevPressureKnob !== undefined) setKnob('fluid.pressureIters', prevPressureKnob);
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

// (his first press of the Surface's tab in a visit had them begun among the dearest pictures there are: src/fluid-gl-compile.js, canBeWorn)
test('what lays and carries the finer ink of a closed figure is made while the page rests, where the card has such ink to give, and for a piece of the hyperbolic plane alone', async (t) => {
  t.mock.method((await import('../src/card-programs.js')).theLinks, 'isFull', () => false);
  const made = (gpuClass, sig) => {
    const env = createMockWebGL2Env({ fboFloatComplete: true }), seen = new Set(), own = env.gl.shaderSource.bind(env.gl), worn = [INK_H_RIBBON_FS, ADVECT_DYE_MIDWAY_FS, MACCORMACK_DYE_MIDWAY_FS];
    env.gl.shaderSource = (s, src) => { const whole = wholeText(src); if (worn.includes(whole)) seen.add(whole); return own(s, src); };
    try {
      const f = createFluidGL(env.overlayCanvas, { gpuClass }), m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), chart = d.kind === 'H' ? 'disc' : 'plane';
      f.setVisible(true); f.setDomain(d, { preserve: false, burst: false });
      for (let i = 0; i < 60; i++) f.render({ W: 600, H: 450, dpr: 1, chart, picToDom: picToDomMatrix(m, d) });
      return seen.size;
    } finally { env.restore(); }
  };
  assert.deepEqual(['desktop_high', 'desktop_igpu', 'tablet_high', 'mobile_mid'].map((gpuClass) => made(gpuClass, '3333')), [2, 0, 0, 0], 'the one that lays it and the one that carries it, and none that mends it (Hub #687)');
  assert.equal(made('desktop_high', '2222'), 0, 'a flat figure wears the ink that the Pattern has');
});

test('Tier 2 displayFilter:bilinear under perf.governor keeps zoomGL and DYE_RES stable on 3*3', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.euclidZoom': true });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m3s3 = makeModel(parseSignature('3*3'));
    const d3s3 = buildFluidDomain(m3s3);
    f.setDomain(d3s3, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m3s3, d3s3);

    // Tier 0 at 8x zoom: child zoomGL active and parent DYE_RES stable
    for (let i = 0; i < 6; i++) {
      f.render({ W: 412, H: 915, dpr: 3, chart: 'disc', zoom: 8.0, picToDom: M0 });
      f.step(1 / 60, { tier: 0 });
    }
    const stTier0 = f.stats();
    assert.equal(stTier0.zoomActive, true, 'zoomGL active at 8x on 3*3');
    const dyeBefore = stTier0.dyeRes;

    // Tier 2 (fluid.displayFilter='bilinear' while fluid.stepRate=1): must keep zoomGL active and DYE_RES unchanged (no 384<->256 thrash)
    forceKnobs({ 'fluid.displayFilter': 'bilinear', 'fluid.stepRate': 1 });
    f.render({ W: 412, H: 915, dpr: 3, chart: 'disc', zoom: 8.0, picToDom: M0, displayFilter: 'bilinear' });
    f.step(1 / 60, { tier: 2 });
    const stTier2 = f.stats();
    assert.equal(stTier2.zoomActive, true, 'Tier 2 keeps zoomGL active when perf.governor is enabled');
    assert.equal(stTier2.dyeRes, dyeBefore, 'Tier 2 displayFilter:bilinear does not shrink parent DYE_RES under perf.governor');
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('a large packet set reaches the GPU intact, including a deferred swipe step', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const { flash, every } = TUNE;
  try {
    // Stress the queue with all dye wells open on every tick.
    TUNE.flash = 0; TUNE.every = 1;
    setFlags({ 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true,
      'fluid.batchSplat': true, 'fluid.inkTiles': false });
    for (const [sig, law] of [
      ['*2223', ''], ['*2223', 'g1_c2.0.0.1'],
      ['*632', 'g1_p6.103254.120453'], ['*2223', 'g1_p4.0123.0132.1230'],
      ['*2223', 'g1_p4.1032.0213.2310_t2.1.1.0'],
    ]) {
      tcClear();
      const m = makeModel(sig);
      if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
      const dom = buildFluidDomain(m), set = buildJets(m, dom);
      if (sig === '*2223') set.wells = jetWellPresets(set, dom, sig).choose(44);
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      f.setDomain(dom, { preserve: false, burst: false });
      let dye = 0, queued = 0;
      env.gl.uniform1i = (loc, n) => {
        if (loc?.name === 'uJetCount' && loc.p.uniforms.includes('uFoldDye')) dye += n;
      };
      for (let i = 0; i < 3; i++) {
        const packets = jetPackets(set, 1 + i / 60);
        assert.equal(packets.length, set.jets.length + set.wells.length);
        assert.ok(packets.length >= 48);
        for (const p of packets) f.queueSplat(p);
        queued += packets.length;
        assert.equal(f.stats().queueLen, queued);
        f.step(1 / 60, { tier: 2, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid' });
        // Delayed copies advance every tick. Only the untimed laws can defer.
        const held = i === 1 && !(dom.tc?.m > 1);
        assert.equal(dye, held ? 0 : queued, sig);
        if (!held) queued = 0;
        assert.equal(f.stats().queueLen, queued);
        dye = 0;
      }
    }
  } finally { Object.assign(TUNE, { flash, every }); tcClear(); resetFlags(); env.restore(); }
});

test('Time + Color keeps each 2D solver tick through a fast swipe only for delayed copies', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    setFlags({ 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true });
    for (const [sig, law, delayed] of [
      ['444', 'c4.1.2_t2.0.1', true], ['444', 'c4.1.2', false], ['444', '', false],
      ['333', 't3.1.2', true], ['*632', 'c2.0.1.0_t2.1.0.1', true], ['*632', 'c2.0.1.0', false],
      ['o', 't2.1.0', true], ['o', '', false],
      // (a strip and a rosette as a torus, since their fluid is held to its offsets: Sun 27 Dec 2026)
      ['*22i', 't2.1.0', true], ['ii', 'c2.1_t2.1', true], ['*22i', 'c2.1.0', false], ['ii', '', false], ['4.', 't4.1', true], ['4.', 'c2.1', false],
    ]) {
      tcClear();
      const m = makeModel(parseSignature(sig)), name = sig + '/' + law;
      if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
      const dom = buildFluidDomain(m);
      assert.equal(!!dom.tc, !!law, name);
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      f.setDomain(dom, { preserve: false, burst: false });
      const tick = [];
      for (let i = 0; i < 6; i++) {
        const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
        f.setHoldClock((i + 1) / 60);
        f.step(1 / 60, { tier: 2, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid', stepClock });
        assert.equal(f.stats().swipeSurrogateActive, !delayed, name);
        tick.push(stepClock.steps);
        if (delayed) assert.ok(Math.abs(stepClock.ms - 1000 / 60) < 1e-6, name);
      }
      assert.deepEqual(tick, delayed ? [1, 1, 1, 1, 1, 1] : [1, 0, 1, 0, 1, 0], name);
    }
  } finally { tcClear(); resetFlags(); env.restore(); }
});

test('fluid.swipeSurrogate halves 2D PDE work during fast swipes at level 2, preserves splats, and restores at rest; at the levels above a phone\'s grid takes every step of a swipe', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    setFlags({ 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true, 'fluid.hypZoom': true });
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('3333'));
    const dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m, dom);

    // Warm up at rest
    for (let i = 0; i < 4; i++) {
      f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', zoom: 1, picToDom: M0 });
      f.step(1 / 60, { tier: 2, motionAlpha: 0, swipeFast: false, gpuClass: 'mobile_mid' });
    }
    const baseDraws = env.events.drawArraysCalls;

    // 5 frames of fast swipe with swipeFast + high motionAlpha -> half-cadence PDE (frames 1,3 skipped, frame 4 flushes)
    let queuedOk = 0;
    for (let i = 0; i < 5; i++) {
      f.queueSplat({ x: [0.1 * i, 0, Math.hypot(1, 0.1 * i)], r: 0.08, v: [1, 0], dye: [0.2, 0.6, 0.9] });
      f.step(1 / 60, { tier: 2, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid' });
      if (f.stats().swipeSurrogateActive) queuedOk++;
    }
    assert.equal(queuedOk, 5, 'swipeSurrogateActive reports active across fast swipe frames');
    assert.equal(f.stats().queueLen, 0, 'buffered splats flush cleanly on the active half-cadence frame');
    const swipeDraws = env.events.drawArraysCalls - baseDraws;

    // Compare against 5 frames with fluid.swipeSurrogate = false
    setFlags({ 'fluid.swipeSurrogate': false });
    const beforeFull = env.events.drawArraysCalls;
    for (let i = 0; i < 5; i++) {
      f.queueSplat({ x: [0.1 * i, 0, Math.hypot(1, 0.1 * i)], r: 0.08, v: [1, 0], dye: [0.2, 0.6, 0.9] });
      f.step(1 / 60, { tier: 2, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid' });
    }
    const fullDraws = env.events.drawArraysCalls - beforeFull;
    assert.ok(swipeDraws < fullDraws * 0.75, `swipeSurrogate must reduce 2D drawArrays calls (${swipeDraws} vs ${fullDraws})`);

    // At rest (mAlpha = 0), swipeSurrogate turns off cleanly
    setFlags({ 'fluid.swipeSurrogate': true });
    f.step(1 / 60, { tier: 2, motionAlpha: 0, swipeFast: false, px60: 0, gpuClass: 'mobile_mid' });
    assert.equal(f.stats().swipeSurrogateActive, false, 'swipeSurrogate deactivates at rest');

    // (until Thu 31 Dec 2026 a phone's grid sat out in a fast swipe from the full level on, while its window of finer ink went on)
    for (const tier of [0, 1]) {
      const draws = [];
      for (let i = 0; i < 6; i++) {
        const before = env.events.drawArraysCalls;
        f.step(1 / 60, { tier, motionAlpha: 0.85, swipeFast: true, px60: 24, gpuClass: 'mobile_mid' });
        draws.push(env.events.drawArraysCalls - before);
      }
      assert.equal(f.stats().swipeSurrogateActive, false, `level ${tier}`);
      assert.ok(draws[0] > 4 && draws.every((n) => n === draws[0]), `level ${tier}: every picture of the swipe has its step (${draws})`);
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

test('phone & mobile_mid temporal consistency: tier flips emit 0 quality-switch/render-res pops, slow shutter keeps 1x catmull, multi-cusp uses half cadence, a ball puts off steps of a swipe at level 2 alone, and cold child warmup defers during touch', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const filterCalls = [];
  let texCreates = 0;
  let texDeletes = 0;
  const origU1i = env.gl.uniform1i;
  const origCreateTex = env.gl.createTexture;
  const origDeleteTex = env.gl.deleteTexture;
  env.gl.uniform1i = (loc, v) => {
    if (loc && loc.name === 'uFilter') filterCalls.push(v);
    origU1i(loc, v);
  };
  env.gl.createTexture = () => { texCreates++; return origCreateTex(); };
  env.gl.deleteTexture = (t) => { texDeletes++; origDeleteTex(t); };

  try {
    // Emulate phone viewport (443x848, pointer: coarse -> isPhone=true, isTouch=true)
    globalThis.screen = { width: 443, height: 848 };
    globalThis.window = { innerWidth: 443, innerHeight: 848, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.fastShutter': true, 'fluid.hypZoom': true, 'fluid.sphereZoom': true, 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true });

    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    f.setVisible(true);
    assert.equal(f.stats().isPhone, true);

    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m3333, d3333);
    const M1 = { kind: 'H', M: [1.03, 0.01, 0.14, 0.01, 1.01, 0.05, 0.14, 0.05, 1.04], flip: false };

    // 1. mobile_mid Tier 0 -> 1 -> 2 -> 0 keeps area, bloomLevels (2 on phone), and static displayFilter ('catmull') constant
    f.render({ W: 870, H: 1666, dpr: 2.44, chart: 'disc', picToDom: M0, tier: 0 });
    const fm0 = f.getFidelityMetrics();
    assert.equal(fm0.bloomLevels, 2);
    assert.equal(fm0.displayFilter, 'catmull');
    f.consumeTransitions();

    for (const trTier of [1, 2, 0]) {
      setKnob('fluid.displayFilter', trTier === 2 ? 'bilinear' : 'catmull');
      f.render({ W: 870, H: 1666, dpr: 2.44, chart: 'disc', picToDom: M0, tier: trTier });
      const fm = f.getFidelityMetrics();
      assert.equal(fm.wPx * fm.hPx, fm0.wPx * fm0.hPx, `mobile_mid Tier ${trTier} keeps render resolution constant`);
      assert.equal(fm.bloomLevels, 2, `mobile_mid phone Tier ${trTier} keeps bloomLevels=2`);
      assert.equal(fm.displayFilter, 'catmull', `mobile_mid Tier ${trTier} keeps resting displayFilter=catmull`);
      const kinds = f.consumeTransitions().map((x) => x.kind);
      assert.equal(kinds.includes('quality-switch'), false, `Tier ${trTier} must emit 0 quality-switch transitions`);
      assert.equal(kinds.includes('render-res'), false, `Tier ${trTier} must emit 0 render-res transitions`);
    }
    setKnob('fluid.displayFilter', 'catmull');

    // 2. Slow phone shutter (mAlpha=0.08, !movingTouch) keeps shutScale=1.0 and uFilter=0 (catmull);
    //    fast touch swipe eases shutScale toward 0.67 and restores on coast with 0 texture reallocations.
    // Establish steady rest state at 443x443 first (staticUvStreak >= 1 pre-allocates 1.0x shut FBOs + bloom)
    f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: M0, tier: 0 });
    f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: M0, tier: 0 });
    setFlags({ 'fluid.hypZoom': false });
    const texCreatedBeforeSwipe = texCreates;
    const texDeletedBeforeSwipe = texDeletes;
    filterCalls.length = 0;
    f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 1.5, taps: 3, movingTouch: false, motionAlpha: 0.08, tier: 0 });
    assert.equal(f.stats().shutScale, 1.0, 'slow phone shutter keeps full 1.0 shutScale');
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'slow phone shutter at Tier 0 keeps Catmull-Rom (uFilter=0)');

    for (let k = 0; k < 6; k++) {
      f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 2.0, taps: 6, movingTouch: true, motionAlpha: 0.85, tier: 0 });
    }
    assert.ok(f.stats().shutScale < 0.78 && f.stats().shutScale >= 0.66, `fast touch eases shutScale toward 0.67 (got ${f.stats().shutScale})`);
    for (let k = 0; k < 12; k++) {
      f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: M1, before: M0, open: 1.5, taps: 4, movingTouch: false, motionAlpha: 0.25, tier: 0 });
    }
    assert.equal(f.stats().shutScale, 1.0, 'coast restores phone shutScale smoothly to 1.0');
    assert.equal(texCreates, texCreatedBeforeSwipe, '0 shut FBO allocations across phone swipe');
    assert.equal(texDeletes, texDeletedBeforeSwipe, '0 shut FBO deletions across phone swipe');

    // 3. Cold child-zoom shader warmup defers during activeMovingTouch on zoomed domain
    setFlags({ 'fluid.hypZoom': true });
    f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: M0, movingTouch: true, motionAlpha: 0.85, tier: 0 });
    assert.equal(f.stats().hypZoomActive, false, 'cold child-zoom shader warmup defers while activeMovingTouch=true');

    // 4. Multi-cusp orbifold (*∞∞∞, 3 cusps) on phone defaults to half cadence at Tier 0
    const mCusp = makeModel(parseSignature('*∞∞∞'));
    const dCusp = buildFluidDomain(mCusp);
    f.setDomain(dCusp, { preserve: false, burst: false });
    const Mc = picToDomMatrix(mCusp, dCusp);
    f.step(1 / 60, { tier: 0, movingTouch: false, motionAlpha: 0 });
    f.render({ W: 443, H: 443, dpr: 2, chart: 'disc', picToDom: Mc, movingTouch: false, tier: 0 });
    assert.equal(f.stats().cuspCadence, 'half', 'phone multi-cusp orbifold uses round-robin half cadence at Tier 0');

    // 5. Spherical fluid (*432) puts off every second step of a fast phone swipe at level 2 alone, and none of a zoom
    const mS = makeModel(parseSignature('*432'));
    const dS = buildFluidDomain(mS);
    f.setDomain(dS, { preserve: false, burst: false });
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    /** What each of four pictures draws for its step. */
    const drawsOf = (opts) => {
      f.step(1 / 60, { tier: 0, gpuClass: 'mobile_mid', motionAlpha: 0, swipeFast: false, zooming: false });
      return Array.from({ length: 4 }, () => { const from = env.events.drawArraysCalls; f.step(1 / 60, { gpuClass: 'mobile_mid', motionAlpha: 0.5, swipeFast: true, ...opts }); return env.events.drawArraysCalls - from; });
    };
    for (const tier of [0, 1, 2]) for (const zooming of [false, true]) {
      const draws = drawsOf({ tier, zooming }), some = draws[0];
      assert.ok(some > 0);
      assert.deepEqual(draws, tier === 2 && !zooming ? [some, 0, some, 0] : [some, some, some, some], `level ${tier}, a ${zooming ? 'zoom' : 'swipe'}`);
    }
    f.render({ W: 443, H: 443, dpr: 2, chart: 'globe', picToDom: { kind: 'S', view: I }, tier: 0 });
  } finally {
    globalThis.window = prevWin;
    globalThis.screen = prevScreen;
    setKnob('fluid.displayFilter', 'catmull');
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('Play/Paint never freezes child zoom or blocks cold child warmup, and shifted child steps even on swipe', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const drawsByTag = new Map();
  let curFragTag = '';
  const origShaderSrc = env.gl.shaderSource;
  const origAttach = env.gl.attachShader;
  const origUseProg = env.gl.useProgram;
  const origDrawArrays = env.gl.drawArrays;
  const HYP_SRCS = new Set(Object.values(HYP_ZOOM_SHADERS));
  env.gl.shaderSource = (s, src) => {
    if (HYP_SRCS.has(src)) s.__tag = 'HYP';
    origShaderSrc(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s && s.__tag) p.__tag = s.__tag;
    origAttach(p, s);
  };
  env.gl.useProgram = (p) => {
    curFragTag = p && p.__tag ? p.__tag : '';
    origUseProg(p);
  };
  env.gl.drawArrays = (mode, first, count) => {
    if (curFragTag) drawsByTag.set(curFragTag, (drawsByTag.get(curFragTag) || 0) + 1);
    origDrawArrays(mode, first, count);
  };
  try {
    globalThis.screen = { width: 443, height: 848 };
    globalThis.window = { innerWidth: 443, innerHeight: 848, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.hypZoom': true, 'fluid.euclidZoom': true, 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true });

    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    f.setVisible(true);
    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m3333, d3333);
    const M1 = { kind: 'H', M: [1.03, 0.01, 0.14, 0.01, 1.01, 0.05, 0.14, 0.05, 1.04], flip: false };

    // On phone with shutter open (before=M0, open=2.0), playing:true still initializes cold hypZoomGL without deferring
    // (staggered warmup compiles+links+allocates FBOs 1 step/frame across ~24 frames)
    for (let i = 0; i < 28; i++) {
      f.render({ W: 443, H: 848, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: M1, before: M0, open: 2.0, taps: 6, playing: true, motionAlpha: 0.85, tier: 1 });
      f.step(1 / 60, { playing: true, swipeFast: true, movingTouch: true, motionAlpha: 0.85, tier: 1 });
    }
    assert.equal(f.stats().hypZoomActive, true, 'playing:true initializes hypZoomGL cleanly even with open shutter on phone');
    assert.equal(f.stats().swipeSurrogateActive, false, 'playing:true never engages swipeSurrogateActive');

    // Same for painting:true on Euclidean 3*3
    const mE = makeModel(parseSignature('3*3'));
    const dE = buildFluidDomain(mE);
    f.setDomain(dE, { preserve: false, burst: false });
    const Me = picToDomMatrix(mE, dE);
    for (let i = 0; i < 28; i++) {
      f.render({ W: 443, H: 848, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: Me, before: Me, open: 2.0, taps: 6, painting: true, motionAlpha: 0.85, tier: 1 });
      f.step(1 / 60, { painting: true, swipeFast: true, movingTouch: true, motionAlpha: 0.85, tier: 1 });
    }
    assert.equal(f.stats().zoomActive, true, 'painting:true initializes zoomGL cleanly on phone');
    assert.equal(f.stats().swipeSurrogateActive, false, 'painting:true never engages swipeSurrogateActive');

    // During fast touch swipe (not Play/Paint), if syncWindow just shifted M on hypZoomGL, odd swipe frames MUST step child instead of sliding frozen texture
    f.setDomain(d3333, { preserve: false, burst: false });
    for (let i = 0; i < 28; i++) {
      f.render({ W: 443, H: 848, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: M0, playing: true, tier: 1 });
      f.step(1 / 60, { playing: true, tier: 1 });
    }
    assert.equal(f.stats().hypZoomActive, true);
    const M2 = { kind: 'H', M: [1.06, 0.02, 0.22, 0.02, 1.03, 0.09, 0.22, 0.09, 1.09], flip: false };
    f.render({ W: 443, H: 848, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: M2, before: M0, open: 2.0, taps: 6, movingTouch: true, motionAlpha: 0.85, tier: 1 });
    drawsByTag.clear();
    f.step(1 / 60, { movingTouch: true, swipeFast: true, motionAlpha: 0.85, tier: 1 });
    f.render({ W: 443, H: 848, dpr: 2, chart: 'disc', zoom: 4.0, picToDom: M0, before: M2, open: 2.0, taps: 6, movingTouch: true, motionAlpha: 0.85, tier: 1 });
    f.step(1 / 60, { movingTouch: true, swipeFast: true, motionAlpha: 0.85, tier: 1 });
    assert.ok((drawsByTag.get('HYP') || 0) > 10, 'shifted hypZoomGL continues stepping through swipe surrogate frames');
  } finally {
    globalThis.window = prevWin;
    globalThis.screen = prevScreen;
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('Spherical Peirce curDpr PPT activates sphereZoomGL at z=4..8, UHP top probes cover top edge, and *432 panning stays crisp', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const filterCalls = [];
  const origU1i = env.gl.uniform1i;
  env.gl.uniform1i = (loc, val) => {
    if (loc && loc.name === 'uFilter') filterCalls.push(val);
    origU1i(loc, val);
  };
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.sphereZoom': true, 'fluid.hypZoom': true, 'fluid.fastShutter': true });
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);

    // 1. *532 Peirce at z=4..8 with dpr=2 uses curDpr and activates sphereZoomGL cleanly
    const m532 = makeModel(parseSignature('*532'));
    const d532 = buildFluidDomain(m532);
    f.setDomain(d532, { preserve: false, burst: false });
    const p532 = picToDomMatrix(m532, d532);
    for (const z of [4, 8].map((told) => told / openingZ('peirce'))) {
      for (let i = 0; i < 6; i++) {
        f.render({ W: 800, H: 600, dpr: 2, chart: 'peirce', zoom: z, picToDom: p532, tier: 0 });
        f.step(1 / 60, { tier: 0 });
      }
      assert.equal(f.stats().sphereZoomActive, true, `*532 Peirce z=${z} activates sphereZoomGL`);
      const fm = f.getFidelityMetrics();
      assert.equal(fm.childActive, true);
      // (its own texel, and no more the finer of the two inks: 1,600 px lie over .84 of its 1,024 since Thu 31 Dec 2026, when 1.8 was the limit)
      assert.ok(fm.worstPpt < 2.1, `*532 Peirce z=${z} worstPpt=${fm.worstPpt} sharp with curDpr`);
    }

    // 2. 3333 UHP top probes cover y=4..H at wide desktop viewport and significantly improve top-of-UHP sharpness
    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false });
    const p3333 = picToDomMatrix(m3333, d3333);
    setFlags({ 'fluid.hypZoom': false });
    f.render({ W: 1280, H: 800, dpr: 2, chart: 'uhp', zoom: 1.5, picToDom: p3333, tier: 0 });
    const parentUhpWorst = f.getFidelityMetrics().worstPpt;
    setFlags({ 'fluid.hypZoom': true });
    for (let i = 0; i < 60; i++) {
      f.step(1 / 60, { tier: 0 });
      f.render({ W: 1280, H: 800, dpr: 2, chart: 'uhp', zoom: 1.5, picToDom: p3333, tier: 0 });
    }
    assert.equal(f.stats().hypZoomActive, true, '3333 UHP activates hypZoomGL cleanly');
    const fmH = f.getFidelityMetrics();
    assert.equal(fmH.childActive, true);
    assert.ok(fmH.worstPpt < parentUhpWorst * 0.65 && fmH.worstPpt < 4.0, `3333 UHP top sharpness improved (${fmH.worstPpt} vs parent=${parentUhpWorst})`);

    // 3. *432 sphereZoomGL.composite stays crisp (no drop to parent) during slow/medium zoomed panning (open=1.0, nTaps=3, motionAlpha=0.2)
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const d432 = buildFluidDomain(makeModel(parseSignature('*432')));
    const cubeTex = { tex: { id: 99 }, attach: (u) => u };
    sz.syncWindow(d432, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
    sz.syncWindow(d432, { wantHalfR: 0.24, zoom: 4.0, parentPpt: 4.5, parentDyeTex: cubeTex, dt: 0.1 });
    const drawsBefore = env.events.drawArraysCalls;
    assert.equal(sz.composite({ wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 900, curDpr: 2, chart: 'globe', zoom: 4, open: 1.0, nTaps: 3, motionAlpha: 0.2 }), true, 'slow/medium zoomed panning renders high-res sphere child composite');
    assert.ok(env.events.drawArraysCalls > drawsBefore);
    assert.equal(sz.composite({ wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 900, curDpr: 2, chart: 'globe', zoom: 4, open: 1.3, nTaps: 6, motionAlpha: 0.2 }), true, 'nTaps=6 ramps motionFade smoothly instead of snapping off in 1 frame');
    assert.equal(sz.composite({ wPx: 1200, hPx: 800, W: 600, H: 400, cx: 300, cy: 200, Rpx: 900, curDpr: 2, chart: 'globe', zoom: 4, open: 2.0, nTaps: 6, motionAlpha: 0.9 }), false, 'fast swipe fades sphere child smoothly');
    sz.dispose();

    // 4. Tier 1 slow/medium shutter keeps uFilter=0 (Catmull-Rom) while fast shutter (taps>=6) uses uFilter=1
    filterCalls.length = 0;
    f.render({ W: 600, H: 600, dpr: 2, chart: 'disc', picToDom: p3333, before: p3333, open: 1.1, taps: 3, motionAlpha: 0.2, tier: 1 });
    assert.equal(filterCalls[filterCalls.length - 1], 0, 'Tier 1 slow/medium panning keeps Catmull-Rom uFilter=0');
    filterCalls.length = 0;
    f.render({ W: 600, H: 600, dpr: 2, chart: 'disc', picToDom: p3333, before: p3333, open: 2.0, taps: 6, motionAlpha: 0.5, tier: 1 });
    assert.equal(filterCalls[filterCalls.length - 1], 1, 'Tier 1 fast shutter keeps bilinear uFilter=1');
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('632 high-order Euclidean brush cap draws crisp ribbons and computeBrushNormalization normalizes zoom=1..6', () => {
  const m632 = makeModel(parseSignature('632'));
  const d632 = buildFluidDomain(m632);
  const mStar632 = makeModel(parseSignature('*632'));
  const dStar632 = buildFluidDomain(mStar632);
  const m2222 = makeModel(parseSignature('2222'));
  const d2222 = buildFluidDomain(m2222);

  const r632 = viewSplatRadius(d632, [0, 0, 1], { targetPx: 16, scaleE: 80 });
  const rStar632 = viewSplatRadius(dStar632, [0, 0, 1], { targetPx: 16, scaleE: 80 });
  const r2222 = viewSplatRadius(d2222, [0, 0, 1], { targetPx: 16, scaleE: 80 });
  // (Since FLAT_PEN = 0.24, every wallpaper's tile inradius cap keeps zoomed-out strokes visible yet bounded inside the tile.)
  assert.ok(r632 < 0.15 && Math.abs(r632 - r2222) < 1e-9, `632 brush capped cleanly at tile bound (${r632} vs 2222=${r2222})`);
  assert.ok(rStar632 < 0.15, `*632 brush capped cleanly at tile bound (${rStar632})`);

  const screenWidths = [];
  for (const z of [1, 2, 4, 6]) {
    const norm = computeBrushNormalization(z, d632, 'plane');
    assert.ok(norm.scaleFactor > 0 && norm.scaleFactor <= 1.0);
    assert.ok(norm.alphaGain >= 1.0 && norm.alphaGain <= 1.48);
    assert.ok(norm.velGain >= 1.0 && norm.velGain <= 2.4);
    const rZoom = viewSplatRadius(d632, [0, 0, 1], { targetPx: 14, scaleE: 90 * z });
    screenWidths.push(rZoom * 90 * z);
  }
  assert.ok(screenWidths[0] < 14, `zoom=1 zoomed-out targetPx is capped by 632 inradius (${screenWidths[0]} px)`);
  assert.ok(Math.abs(screenWidths[1] - screenWidths[3]) < 1.0, `zoom=2..6 screen width stays uniform at 14px: ${screenWidths}`);
});

test('EXT_disjoint_timer_query_webgl2 zero-stall polling, getGpuMetrics zero-alloc contract, and desktop_igpu pass budget', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  let nextQ = 1;
  let queryAvail = false;
  let queryNs = 4_200_000;
  let disjoint = false;
  const QUERY_RESULT_AVAILABLE = 0x8867;
  const QUERY_RESULT = 0x8866;
  const timerExt = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
  const origGetExt = env.gl.getExtension;
  const origGetParam = env.gl.getParameter;
  env.gl.QUERY_RESULT_AVAILABLE = QUERY_RESULT_AVAILABLE;
  env.gl.QUERY_RESULT = QUERY_RESULT;
  env.gl.getExtension = (name) => (name === 'EXT_disjoint_timer_query_webgl2' ? timerExt : origGetExt(name));
  env.gl.getParameter = (pname) => {
    if (pname === timerExt.GPU_DISJOINT_EXT) return disjoint;
    return origGetParam?.(pname);
  };
  env.gl.createQuery = () => ({ id: nextQ++ });
  env.gl.beginQuery = () => {};
  env.gl.endQuery = () => {};
  env.gl.getQueryParameter = (q, pname) => {
    if (pname === QUERY_RESULT_AVAILABLE) return queryAvail;
    if (pname === QUERY_RESULT) {
      assert.equal(queryAvail, true, 'must NEVER read QUERY_RESULT when QUERY_RESULT_AVAILABLE is false');
      return queryNs;
    }
    return 0;
  };
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true });
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_igpu' });
    f.setVisible(true);
    const m3333 = makeModel(parseSignature('3333'));
    const d3333 = buildFluidDomain(m3333);
    f.setDomain(d3333, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m3333, d3333);

    // Frame 1 & 2 with queryAvail=false -> zero stall, gpuMs=0, fboPasses>0, stable scratch reference
    f.step(1 / 60, { tier: 0, gpuClass: 'desktop_igpu' });
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: M0, tier: 0, gpuClass: 'desktop_igpu' });
    const gm1 = f.getGpuMetrics();
    assert.equal(gm1.gpuMs, 0);
    assert.ok(gm1.fboPasses > 0 && gm1.drawCalls >= gm1.fboPasses);
    assert.equal(gm1.bloomLevels, 2, 'desktop_igpu keeps bloomLevels=2');
    for (const k of [
      'gpuMs', 'gpuMsP95', 'gpuMsMax', 'fboPasses', 'drawCalls',
      'renderW', 'renderH', 'simRes', 'dyeRes', 'childActive', 'childRes',
      'cuspCount', 'bloomLevels', 'shutTaps',
      'compiledThisFrame', 'fboAllocThisFrame', 'totalCompiles', 'totalFboAllocs',
    ]) {
      assert.ok(k in gm1, `missing getGpuMetrics key ${k}`);
    }

    // Frame 3: queryAvail=true -> polls without stalling, updates gpuMs/P95/Max, reuses SAME object
    queryAvail = true;
    queryNs = 4_200_000;
    f.step(1 / 60, { tier: 1, gpuClass: 'desktop_igpu' });
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: M0, tier: 1, gpuClass: 'desktop_igpu' });
    const gm2 = f.getGpuMetrics();
    assert.strictEqual(gm2, gm1, 'getGpuMetrics must return the same pre-allocated scratch object');
    assert.ok(Math.abs(gm2.gpuMs - 4.2) < 0.01, `gpuMs=${gm2.gpuMs}`);
    assert.ok(gm2.gpuMsP95 >= 4.19 && gm2.gpuMsMax >= 4.19);
    assert.ok(gm2.fboPasses < 35, `desktop_igpu Tier 1 trims Jacobi passes cleanly (got ${gm2.fboPasses})`);

    // Disjoint discards pending timer results cleanly
    disjoint = true;
    queryNs = 99_000_000;
    f.step(1 / 60, { tier: 1, gpuClass: 'desktop_igpu' });
    f.render({ W: 800, H: 600, dpr: 2, chart: 'disc', picToDom: M0, tier: 1, gpuClass: 'desktop_igpu' });
    assert.ok(f.getGpuMetrics().gpuMsMax < 10, 'disjoint queries must be discarded');
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('octave transitions in hypZoomGL and sphereZoomGL keep detailWeight >= 0.25 without parent blur lock-snap', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    setFlags({ 'fluid.hypZoom': true, 'fluid.sphereZoom': true });
    const fmt = { internal: env.gl.RGBA16F, format: env.gl.RGBA, type: env.gl.HALF_FLOAT, filter: env.gl.LINEAR };
    const parentTex = { tex: { id: 10 }, attach: (u) => u };

    // 1. Hyperbolic child zoom octave in & out
    const hz = createFluidHypZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const mHyp = makeModel(parseSignature('222i'));
    const dHyp = buildFluidDomain(mHyp);
    for (let i = 0; i < 40; i++) {
      hz.syncWindow(dHyp, { wantHalfR: 0.5, zoom: 2.0, parentPpt: 2.5, parentVelTex: parentTex, parentDyeTex: parentTex, dt: 1 / 60 });
    }
    assert.ok(hz.detailWeight() > 0.9, `hyp warm detailWeight=${hz.detailWeight()}`);
    // Zooming IN to finer octave keeps detailWeight intact
    hz.syncWindow(dHyp, { wantHalfR: 0.2, zoom: 4.0, parentPpt: 4.5, parentVelTex: parentTex, parentDyeTex: parentTex, dt: 1 / 60 });
    assert.equal(hz.didTransition().kind, 'octave');
    assert.ok(hz.detailWeight() >= 0.9, `hyp zoom-in octave preserves detailWeight (${hz.detailWeight()})`);
    // Zooming OUT to coarser octave clamps detailTimer above lockFactor threshold (detailWeight >= 0.25)
    hz.syncWindow(dHyp, { wantHalfR: 0.6, zoom: 1.8, parentPpt: 2.1, parentVelTex: parentTex, parentDyeTex: parentTex, dt: 1 / 60 });
    assert.equal(hz.didTransition().kind, 'octave');
    assert.ok(hz.detailWeight() >= 0.25, `hyp zoom-out octave avoids lock-snap (detailWeight=${hz.detailWeight()})`);
    hz.dispose();

    // 2. Spherical child zoom octave in & out + snapSphereSpan 1.12 stay band
    const sz = createFluidSphereZoomGL(env.gl, { velFmt: fmt, dyeFmt: fmt, scalarFmt: fmt });
    const dSph = buildFluidDomain(makeModel(parseSignature('*532')));
    const cubeTex = { tex: { id: 11 }, attach: (u) => u };
    for (let i = 0; i < 40; i++) {
      sz.syncWindow(dSph, { wantHalfR: 0.4, zoom: 2.2, parentPpt: 2.6, parentDyeTex: cubeTex, dt: 1 / 60 });
    }
    const baseSpan = sz.halfR();
    sz.syncWindow(dSph, { wantHalfR: baseSpan * 1.10, zoom: 2.2, parentPpt: 2.6, parentDyeTex: cubeTex, dt: 1 / 60 });
    assert.equal(sz.halfR(), baseSpan, 'snapSphereSpan 1.12 stay band absorbs modest upward drift');
    sz.syncWindow(dSph, { wantHalfR: 0.16, zoom: 6.0, parentPpt: 5.0, parentDyeTex: cubeTex, dt: 1 / 60 });
    assert.equal(sz.didTransition().kind, 'octave');
    assert.ok(sz.detailWeight() >= 0.9, `sphere zoom-in octave preserves detailWeight (${sz.detailWeight()})`);
    sz.syncWindow(dSph, { wantHalfR: 0.55, zoom: 2.0, parentPpt: 2.4, parentDyeTex: cubeTex, dt: 1 / 60 });
    assert.equal(sz.didTransition().kind, 'octave');
    assert.ok(sz.detailWeight() >= 0.25, `sphere zoom-out octave avoids lock-snap (detailWeight=${sz.detailWeight()})`);
    sz.dispose();
  } finally {
    resetFlags();
    env.restore();
  }
});

test('DISPLAY_H_FS and DISPLAY_H_FAST_FS apply hypChild smoothly without hard taps <= 4 cutoff cliff', () => {
  assert.ok(!/if\s*\(\s*taps\s*<=\s*4\s*\)\s*dye\s*=\s*applyHypChild/.test(FLUID_SHADERS.DISPLAY_H_FS), 'DISPLAY_H_FS must not gate applyHypChild on taps <= 4');
  assert.ok(!/if\s*\(\s*taps\s*<=\s*4\s*\)\s*dye\s*=\s*applyHypChild/.test(FLUID_SHADERS.DISPLAY_H_FAST_FS), 'DISPLAY_H_FAST_FS must not gate applyHypChild on taps <= 4');
});

test('phone staggered hypZoomGL warms splat shaders to ready even during zooming Play frames', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.hypZoom': true, 'perf.governor': false });
    const f = createFluidGL(env.overlayCanvas, { isPhone: true, isTouch: true });
    f.setVisible(true);
    const m222i = makeModel(parseSignature('222i'));
    const d222i = buildFluidDomain(m222i);
    f.setDomain(d222i, { preserve: false, burst: false });
    const p222i = picToDomMatrix(m222i, d222i);

    // Pre-warm ONLY core child programs before zoom begins (stop the moment hypZoomActive flips true),
    // then verify splat shaders finish compiling during zooming Play instead of stalling behind !zooming
    for (let i = 0; i < 20 && !f.stats().hypZoomActive; i++) {
      f.step(1 / 60, { playing: true, zooming: false, tier: 0 });
      f.render({ W: 412, H: 915, dpr: 2, chart: 'disc', zoom: 1.5, picToDom: p222i, zooming: false, playing: true, tier: 0 });
    }
    assert.equal(f.stats().hypZoomActive, true, 'core hypZoomGL ready before zooming loop');
    const progsBeforeZoom = env.events.programsCompiled;
    let activeDuringZoom = false;
    for (let i = 0; i < 20; i++) {
      f.queueSplat({
        kind: 'H',
        q: [0, 0, 1],
        p: [0, 0, 1],
        v: [0.4, 0.2],
        radius: 0.14,
        dyeRadius: 0.14,
        color: [0.3, 0.85, 0.8],
      });
      f.step(1 / 60, { playing: true, zooming: true, tier: 0 });
      f.render({ W: 412, H: 915, dpr: 2, chart: 'disc', zoom: 1.6 + i * 0.08, picToDom: p222i, zooming: true, playing: true, tier: 0 });
      if (f.stats().hypZoomActive) activeDuringZoom = true;
    }
    assert.equal(activeDuringZoom, true, 'phone hypZoomGL stays active during zooming Play');
    assert.ok(env.events.programsCompiled >= progsBeforeZoom + 2, `splat shaders compiled during zooming Play (${progsBeforeZoom} -> ${env.events.programsCompiled})`);
    assert.equal(f.stats().queueLen, 0, 'splatQueue drained cleanly during zoomed Play');
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('full desktop disc refines soft parent grids once and holds detail on an idle camera', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const { viewport, dpr } = pick('laptop-frame-wide')[0];
    const covered = [], finer = [];
    for (const sig of precoded()) {
      const model = makeModel(parseSignature(sig));
      if (model.kind !== 'H') continue;
      const domain = buildFluidDomain(model);
      if (!domain || domain.walls.length >= 12) continue;
      const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
      f.setVisible(true);
      f.setDomain(domain, { preserve: false, burst: false });
      // The mock has no page chrome. At 0.8x the full viewport puts 3333 in the same
      // 1.65–2.15 px/texel gap as the page's default disc inside the wide frame: on 512.
      // (Since Sun 27 Dec 2026 its own grid is 1024 there, and it needs no window.)
      const view = { W: viewport.width, H: viewport.height, dpr, chart: 'disc', zoom: 0.8,
        picToDom: picToDomMatrix(model, domain), tier: 0 };
      f.render(view);
      const { parentWorstPpt, dyeRes } = f.getFidelityMetrics();
      if (parentWorstPpt > 2.15) continue;
      const refine = parentWorstPpt > 1.65;
      if (dyeRes === 1024) finer.push(sig);
      if (refine) covered.push(sig);
      for (let i = 0; i < 90; i++) {
        f.step(1 / 60);
        f.render(view);
        if (i < 40) continue;
        const frame = f.getFidelityMetrics();
        assert.equal(frame.childActive, refine, sig + ' idle solver');
        assert.equal(frame.dyeRes, dyeRes, sig + ' stable parent');
        assert.ok(frame.worstPpt <= 1.65, sig + ' px/texel ' + frame.worstPpt);
      }
    }
    assert.ok(finer.includes('3333') && !covered.includes('3333') && covered.length > 1, `a window: ${covered.join(', ')}; a finer grid: ${finer.join(', ')}`);
  } finally {
    env.restore();
  }
});

test('tablet (M1 iPad 1366x950@2x) upgrades wide H disc (o33/3333) main dyeRes to 1024 without activating hypZoomGL at z=1', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWindow = globalThis.window;
  const prevScreen = globalThis.screen;
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.hypZoom': true, 'perf.governor': false });
    globalThis.screen = { width: 1366, height: 950 };
    globalThis.window = {
      innerWidth: 1366,
      innerHeight: 950,
      matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
    };
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    assert.equal(f.stats().isPhone, false);
    assert.equal(f.stats().isMobile, true);
    for (const sig of ['o33', '3333']) {
      const m = makeModel(parseSignature(sig));
      const d = buildFluidDomain(m);
      f.setDomain(d, { preserve: false, burst: false });
      const p2d = picToDomMatrix(m, d);
      for (let i = 0; i < 6; i++) {
        f.step(1 / 60, { playing: true, tier: 0 });
        f.render({ W: 1366, H: 950, dpr: 2, chart: 'disc', zoom: 1, picToDom: p2d, playing: true, tier: 0 });
      }
      assert.equal(f.stats().dyeRes, 1024, `${sig} tablet disc z=1 upgrades main dyeRes to 1024`);
      assert.equal(f.stats().hypZoomActive, false, `${sig} tablet disc z=1 avoids hypZoomGL double-sim overhead`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('viscosity [0..1] propagates to 2D/child/cusp/sphere without SIM_RES curl amplification, Pixel 10 slow drag skips swipeSurrogate, and phone *iii z=1 skips hypZoom', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWindow = globalThis.window;
  const prevScreen = globalThis.screen;
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.hypZoom': true, 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true, 'perf.governor': false });
    globalThis.screen = { width: 412, height: 915 };
    globalThis.window = {
      innerWidth: 412,
      innerHeight: 915,
      matchMedia: (q) => ({ matches: q === '(pointer: coarse)' }),
    };

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    // 1. Phone *iii disc at z=1 has worstPpt ~ 2.51 <= 2.75 phone threshold -> avoids hypZoomGL churn
    const mOii = makeModel(parseSignature('*iii'));
    const dOii = buildFluidDomain(mOii);
    f.setDomain(dOii, { preserve: false, burst: false });
    const pOii = picToDomMatrix(mOii, dOii);
    f.render({ W: 412, H: 915, dpr: 2.625, chart: 'disc', zoom: 1.0, picToDom: pOii, playing: true, tier: 0 });
    assert.equal(f.stats().hypZoomActive, false, 'phone *iii disc at z=1 avoids hypZoom churn');

    // 2. Phone 4*2 plane Tier-2 slow drag (movingTouch=true, px60=2.5, swipeFast=false) must NOT activate swipeSurrogate
    const m42 = makeModel(parseSignature('4*2'));
    const d42 = buildFluidDomain(m42);
    f.setDomain(d42, { preserve: false, burst: false });
    const p42 = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] };
    f.render({ W: 412, H: 915, dpr: 2.625, chart: 'plane', zoom: 1.0, picToDom: p42, tier: 2 });
    f.step(1 / 60, { tier: 2, movingTouch: true, motionAlpha: 0.45, swipeFast: false, px60: 2.5, gpuClass: 'mobile_mid' });
    assert.equal(f.stats().swipeSurrogateActive, false, 'slow Tier-2 drag keeps smooth 1x PDE stepping');

    // 3. setTuning propagates viscosity [0..1] cleanly and clamps out-of-range inputs
    const t0 = f.setTuning({ velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: -0.4 });
    assert.equal(t0.viscosity, 0);
    const t1 = f.setTuning({ velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: 1.5 });
    assert.equal(t1.viscosity, 1);
    const tDef = f.setTuning(null);
    assert.equal(tDef.viscosity, 0.5);

    // 4. Child active on 4*2 keeps parent dyeRes steady (no mid-zoom 512<->1024 thrash)
    f.step(1 / 60, { playing: true, tier: 0 });
    f.render({ W: 412, H: 915, dpr: 2.625, chart: 'plane', zoom: 3.0, picToDom: p42, playing: true, tier: 0 });
    for (let i = 0; i < 6; i++) {
      f.step(1 / 60, { playing: true, tier: 0 });
      f.render({ W: 412, H: 915, dpr: 2.625, chart: 'plane', zoom: 3.0, picToDom: p42, playing: true, tier: 0 });
    }
    const dyeDuringChild = f.stats().dyeRes;
    f.consumeTransitions();
    f.render({ W: 412, H: 915, dpr: 2.625, chart: 'plane', zoom: 4.5, picToDom: p42, playing: true, tier: 0 });
    const midTr = f.consumeTransitions();
    assert.equal(f.stats().dyeRes, dyeDuringChild);
    assert.equal(midTr.some((tr) => tr.kind === 'dye-res'), false, 'no mid-zoom parent dye-res thrash while child is active');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('Phase 2 B3: ff fluid domain bounds, conformal mip LOD in hyperbolic display shaders, and shader count = 28', () => {
  const mFf = makeModel(parseSignature('ff'));
  const dFf = buildFluidDomain(mFf);
  assert.ok(dFf && dFf.rMaxP > 0, `ff rMaxP must be positive (got ${dFf?.rMaxP})`);
  assert.ok(dFf.domHalf[1] <= 0.88 + 1e-9, `ff domHalf[1] <= 0.88 (got ${dFf.domHalf[1]})`);

  for (const name of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'DISPLAY_CACHED_H_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('hypConformalLod'), `${name} defines/uses hypConformalLod`);
    assert.ok(src.includes('sampleDyeClampedLod'), `${name} uses sampleDyeClampedLod`);
    assert.ok(src.includes('uniform float uUseMip'), `${name} declares uUseMip`);
  }
  assert.equal(Object.entries(FLUID_SHADERS).filter(([k, v]) => (k.endsWith('_VS') || k.endsWith('_FS')) && typeof v === 'string').length, 26, 'export count of *_VS/*_FS shaders stays 26');
});

test('phone Klein upgrades dyeRes to 512 (*642 ppt<=1.1), E touch keeps shutScale=1.0, and fluidShutter recovers identity frameAccH / 233ms stalls / Klein 2x travel', () => {
  resetFlags();
  clearForcedKnobs();
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const prevPerf = globalThis.performance;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const origParam = env.gl.getParameter ? env.gl.getParameter.bind(env.gl) : null;
  try {
    // 1. Mobile Klein *642 upgrades dyeRes to 512 so worstPpt drops below 1.2 (vs 2.07 at 256)
    globalThis.window = { innerWidth: 390, innerHeight: 844, matchMedia: () => ({ matches: true }) };
    globalThis.screen = { width: 390, height: 844 };
    if (origParam) env.gl.getParameter = (p) => (p === 0x0D33 ? 4096 : origParam(p));
    setFlags({ 'fluid.bloom': false });
    const fPhone = createFluidGL(env.overlayCanvas);
    fPhone.setVisible(true);
    const m642 = makeModel(parseSignature('*642'));
    const d642 = buildFluidDomain(m642);
    fPhone.setDomain(d642, { preserve: false, burst: false });
    const M642 = picToDomMatrix(m642, d642);
    fPhone.render({ W: 390, H: 844, dpr: 3, chart: 'klein', zoom: 1.0, picToDom: M642, tier: 0 });
    assert.equal(fPhone.stats().dyeRes, 512, 'phone Klein *642 upgrades dyeRes to 512');
    assert.ok(fPhone.getFidelityMetrics().worstPpt < 1.25, `phone Klein worstPpt=${fPhone.getFidelityMetrics().worstPpt} improved below 1.25`);

    // Euclidean touch stays at shutScale=1.0 even under motionAlpha so E flow shutter stays enabled
    const m42 = makeModel(parseSignature('4*2'));
    const d42 = buildFluidDomain(m42);
    fPhone.setDomain(d42, { preserve: false, burst: false });
    fPhone.render({ W: 390, H: 844, dpr: 2.625, chart: 'plane', zoom: 1.0, picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, movingTouch: true, motionAlpha: 0.7 });
    assert.equal(fPhone.stats().shutScale, 1.0, 'Euclidean domain never shrinks shutScale below 1.0 on touch');

    // Tablet UHP cusped (*23∞) renders cleanly with zero ReferenceError and raises hypZoom entry threshold at z<=1.1
    globalThis.screen = { width: 1024, height: 1366 };
    globalThis.window = { innerWidth: 1366, innerHeight: 950, matchMedia: () => ({ matches: true }) };
    const fTabletUhp = createFluidGL(env.overlayCanvas);
    fTabletUhp.setVisible(true);
    const m23iUhp = makeModel(parseSignature('*23i'));
    const d23iUhp = buildFluidDomain(m23iUhp);
    fTabletUhp.setDomain(d23iUhp, { preserve: false, burst: false });
    assert.doesNotThrow(() => {
      fTabletUhp.render({ W: 1366, H: 950, dpr: 2, chart: 'uhp', zoom: 1.0, picToDom: picToDomMatrix(m23iUhp, d23iUhp), tier: 0 });
    });

    // 2. fluidShutter handles identity frameAccH + 233ms stall (#6851) and Klein 2x travel (#6746)
    let fakeNow = 1000;
    Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => fakeNow } });
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    let model = makeModel(parseSignature('3333'));
    let chartKind = 'disc';
    const disc = {
      zoom: 1, Rpx: () => 423, scaleE: 200,
      rect: () => ({ width: 1440, height: 900 }), stop: () => {},
      paintView: () => ({ W: 1440, H: 900, targetPx: 20, originScale: 200 }),
    };
    const loop = createFluidLoop({
      canvas: env.overlayCanvas, getModel: () => model, getPrintKind: () => 'jets',
      getChartKind: () => chartKind, getUhpAngle: () => 0, isDark: () => true,
      isShown2: () => true, isDecomposing: () => true, getDisc: () => disc,
      getMotionShutter: () => 1.0, request: () => {},
    });
    loop.applyOnLoad();
    const mul3 = (A, B) => {
      const C = new Array(9);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
      return C;
    };
    const pace = { openSec: 1 / 60, stepSec: 1 / 60 };
    loop.stepAndRender(1 / 60, pace);
    fakeNow += 233;
    const sh = Math.sinh(0.35), ch = Math.cosh(0.35);
    model.st.view = mul3([ch, 0, sh, 0, 1, 0, sh, 0, ch], model.st.view);
    refresh(model);
    loop.stepAndRender(1 / 60, pace, { frameAccH: [1, 0, 0, 0] });
    assert.equal(loop.wasShut(), true, '3333|disc triggers shutter despite identity frameAccH and 233ms stall');
    assert.ok(loop.state().flowTaps && loop.state().flowTaps.total >= 2, 'reports non-zero flowTaps');

    chartKind = 'klein';
    model = makeModel(parseSignature('*642'));
    loop.ensureDomain(false);
    fakeNow += 16.67;
    loop.stepAndRender(1 / 60, pace);
    fakeNow += 16.67;
    const sk = Math.sinh(0.0022), ck = Math.cosh(0.0022);
    model.st.view = mul3([ck, 0, sk, 0, 1, 0, sk, 0, ck], model.st.view);
    refresh(model);
    loop.stepAndRender(1 / 60, pace, { frameAccH: [1, 0, 0, 0] });
    assert.equal(loop.wasShut(), true, '*642|klein subtle drag triggers shutter via 2x Klein scaling');
    assert.ok(loop.state().flowTaps && loop.state().flowTaps.total >= 2);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    if (prevPerf === undefined) delete globalThis.performance;
    else Object.defineProperty(globalThis, 'performance', { configurable: true, value: prevPerf });
    env.restore();
  }
});

test('solver clocks include held draws and capped catch-up, excluding paused seeds and redraws', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    forceKnobs({ 'fluid.stepRate': 2 });
    for (const [sig, chart] of [['x', 'projdisc'], ['442', 'plane'], ['3333', 'disc']]) {
      const model = makeModel(parseSignature(sig));
      let paused = true;
      const disc = {
        zoom: 1, Rpx: () => 423, scaleE: 200,
        rect: () => ({ width: 1440, height: 900 }), stop: () => {},
        paintView: () => ({ W: 1440, H: 900, targetPx: 20, originScale: 200 }),
      };
      const loop = createFluidLoop({
        canvas: env.overlayCanvas, getModel: () => model, getPrintKind: () => 'jets',
        getChartKind: () => chart, getUhpAngle: () => 0, isDark: () => true, isPrintPaused: () => paused,
        isShown2: () => true, isDecomposing: () => true, getDisc: () => disc,
        getMotionShutter: () => 1, request() {},
      });
      loop.applyOnLoad();
      const draw = dt => {
        assert.equal(loop.stepAndRender(dt, { openSec: dt, stepSec: dt }), true, sig);
        const c = loop.getStepClock();
        return c && [c.steps, Math.round(c.ms)];
      };
      assert.equal(draw(.016), null, sig);
      paused = false;
      assert.deepEqual(draw(.016), [1, 16], sig);
      assert.deepEqual(draw(.016), [0, 0], sig);
      assert.deepEqual(draw(.016), [1, 32], sig);
      assert.deepEqual(draw(.04), [0, 0], sig);
      assert.deepEqual(draw(.04), [1, 50], sig);
      loop.stepForShot(disc.rect(), 1);
      assert.equal(loop.getStepClock(), null, sig);
      paused = true;
      assert.equal(draw(.016), null, sig);
    }
  } finally {
    clearForcedKnobs();
    resetFlags();
    env.restore();
  }
});

test('geodesics dyeOnly fast path skips velocity/pressure PDE passes and uses 512 dyeRes on phone', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const usedTags = [];
  const uDtWrites = [];
  const origShaderSource = env.gl.shaderSource;
  const origAttachShader = env.gl.attachShader;
  const origUseProg = env.gl.useProgram;
  const origU1f = env.gl.uniform1f;
  env.gl.shaderSource = (s, src) => {
    origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    origAttachShader(p, s);
    if (s && s.type === env.gl.FRAGMENT_SHADER && s.src) p._fsSrc = s.src;
  };
  env.gl.useProgram = (p) => {
    if (p && p._fsSrc) {
      for (const [k, src] of Object.entries({ ...FLUID_SHADERS, INK_H_FS })) {
        if (src === wholeText(p._fsSrc)) { usedTags.push(k); break; }
      }
    }
    origUseProg(p);
  };
  env.gl.uniform1f = (loc, v) => {
    if (loc && loc.name === 'uDt') uDtWrites.push(v);
    origU1f(loc, v);
  };
  try {
    globalThis.screen = { width: 412, height: 915 };
    globalThis.window = { innerWidth: 412, innerHeight: 915, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.batchSplat': true, 'fluid.fusePasses': true });

    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    f.setVisible(true);
    const dOO = buildFluidDomain(makeModel(parseSignature('oo')));
    f.setTuning({ velFade: 0.9, dyeFade: 0.9885, curl: 0, viscosity: 0.5, seep: 0, dyeOnly: true });
    f.setDomain(dOO, { preserve: false, burst: false });
    f.render({ W: 412, H: 915, dpr: 2.5, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1], flip: false }, dyeOnly: true });
    assert.equal(f.stats().dyeRes, 512, 'phone geodesics oo|disc upgrades dyeRes from 256 to 512');
    assert.equal(f.stats().dyeOnly, true);

    for (const tiles of [true, false]) {
      setFlags({ 'fluid.inkTiles': tiles });
      usedTags.length = 0;
      uDtWrites.length = 0;
      f.queueSplat({ kind: 'H', inkOnly: true, radius: 0.06, color: [0.3, 0.8, 0.9], copies: [{ q: [0, 0, 1], v: [0, 0] }] });
      f.step(1 / 60, { dyeOnly: true });

      for (const skipTag of ['BATCH_SPLAT_VEL_FS', 'SPLAT_VEL_FS', 'CURL_FS', 'VORTICITY_FS', 'DIV_FS', 'PRESSURE_FS', 'GRAD_SUB_FS', 'ADVECT_VEL_FS']) {
        assert.equal(usedTags.includes(skipTag), false, `dyeOnly skips ${skipTag}`);
      }
      assert.equal(usedTags.includes('INK_H_FS'), tiles, 'dyeOnly lays its ink by the tiles');
      assert.equal(usedTags.includes('BATCH_SPLAT_DYE_FS'), !tiles, 'and by BATCH_SPLAT_DYE_FS where there are none');
      assert.equal(usedTags.includes('ADVECT_DYE_FS'), true, 'dyeOnly fades dye via ADVECT_DYE_FS');
      assert.equal(uDtWrites.includes(0), true, 'dyeOnly passes uDt=0 to ADVECT_DYE_FS');
    }

    // Switching back to regular Jets (!dyeOnly) restores phone 256 dyeRes cleanly without crash
    f.setTuning({ velFade: 0.992, dyeFade: 0.9955, curl: 6, viscosity: 0.5, seep: 0.1, dyeOnly: false });
    f.render({ W: 412, H: 915, dpr: 2.5, chart: 'disc', picToDom: { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1], flip: false }, dyeOnly: false });
    assert.equal(f.stats().dyeRes, 256, 'returning to jets restores 256 phone dyeRes');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('mobile shutTaps clamp (phone <= 4, fast-drag tablet <= 6), a shutter of one step in evenly spaced moments, and sharp desktop 24oo|jets|uhp', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const capturedTapMats = [];
  const origU4fv = env.gl.uniform4fv;
  env.gl.uniform4fv = (loc, arr) => {
    if (loc && loc.name === 'uTapsMat' && arr && arr.length >= 128) {
      capturedTapMats.push(Float32Array.from(arr));
    }
    origU4fv(loc, arr);
  };
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true, 'fluid.hypZoom': true, 'perf.governor': true });
    defineKnob('fluid.shutterTaps', [0, 2, 3, 4, 6, 8], 8);

    // 1. Phone (isPhone: true): caps nTaps <= 4 across S/H/E even with fast spherical rotation, and H final passes <= (3,4)
    globalThis.screen = { width: 448, height: 998 };
    globalThis.window = { innerWidth: 448, innerHeight: 998, matchMedia: () => ({ matches: true }) };
    const fPhone = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    fPhone.setVisible(true);

    const mS = makeModel(parseSignature('532'));
    fPhone.setDomain(buildFluidDomain(mS), { preserve: false, burst: false });
    const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const angRot = 0.6;
    const rotS = [Math.cos(angRot), 0, Math.sin(angRot), 0, 1, 0, -Math.sin(angRot), 0, Math.cos(angRot)];
    fPhone.render({ W: 448, H: 998, dpr: 2.5, chart: 'globe', picToDom: { kind: 'S', view: rotS }, before: { kind: 'S', view: I3 }, open: 2.0, taps: 8 });
    assert.ok(fPhone.stats().shut && fPhone.stats().shut.taps <= 4, `phone S clamps shut.taps <= 4 (got ${fPhone.stats().shut && fPhone.stats().shut.taps})`);

    const mH = makeModel(parseSignature('3333'));
    fPhone.setDomain(buildFluidDomain(mH), { preserve: false, burst: false });
    const M0 = { kind: 'H', M: I3, flip: false };
    const slide = x => {
      const sh = Math.sinh(x), ch = Math.cosh(x);
      return { kind: 'H', M: [ch, 0, sh, 0, 1, 0, sh, 0, ch], flip: false };
    };
    // Inspect the matrices the GPU sees. A slide of x over one step gives sinh(x*tau/2) in the third
    // entry of each tap (up to direction). The passes compose by adding their times. Their joint
    // moments must cover exactly the caller's exposure, including a late frame and a fading hold: they are
    // told from the sharp picture's own moment, which is the middle one.
    for (const [x, open, exposed, passes] of [[0.025, 2, undefined, 2], [0.5, 2, undefined, 3], [-0.5, 4 / 3, 1, 3], [0.5, 1.2, 0.6, 3]]) {
      capturedTapMats.length = 0;
      fPhone.render({ W: 448, H: 998, dpr: 2.5, chart: 'disc', picToDom: slide(x), before: M0, open, exposed, taps: 8, movingTouch: true });
      const { shut, flowTaps: ft } = fPhone.stats();
      assert.ok(shut && shut.taps <= 4, 'phone H clamps shut.taps <= 4');
      assert.ok(ft && ft.n1 <= 3 && ft.n2 <= 4, 'phone H final passes clamped to <= (3,4)');
      assert.equal(capturedTapMats.length, passes, 'one uTapsMat buffer per pass');
      assert.equal(ft.passes, passes);
      const counts = passes === 3 ? [ft.n0, ft.n1, ft.n2] : [ft.n1, ft.n2];
      assert.equal(ft.total, counts.reduce((a, b) => a + b));
      const way = Math.sign(capturedTapMats.at(-1)[4 * (ft.n2 - 1) + 2]);
      assert.ok(way !== 0, 'the final pass looks back along the step');
      let moments = [0];
      for (const [p, n] of counts.entries()) {
        const taps = Array.from({ length: n }, (_, i) => Math.asinh(way * capturedTapMats[p][4 * i + 2]) * 2 / Math.abs(x));
        moments = moments.flatMap(t => taps.map(s => s + t));
      }
      moments.sort((a, b) => a - b);
      assert.equal(fPhone.wasShut(), true);
      assert.equal(ft.steps, exposed ?? 1);
      assert.equal(ft.effective, Math.floor(moments.length / ft.steps));
      assert.ok(moments.length >= ft.tentTravel, 'no gap over one CSS pixel for these slides');
      for (const [i, t] of moments.entries()) {
        const want = (exposed ?? 1) * ((i + 0.5) / moments.length - 0.5);
        assert.ok(Math.abs(t - want) < 1e-4, `H open ${open}, exposed ${exposed}, moment ${i} at ${t} instead of ${want}`);
      }
    }

    // Euclidean 2-pass: the same step, evenly
    const mE = makeModel(parseSignature('442'));
    fPhone.setDomain(buildFluidDomain(mE), { preserve: false, burst: false });
    capturedTapMats.length = 0;
    fPhone.render({
      W: 448, H: 998, dpr: 2.5, chart: 'plane',
      picToDom: { kind: 'E', Vi: [1, 0, 0.35, 0, 1, 0, 0, 0, 1] },
      before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
      open: 2.0, taps: 8, movingTouch: true,
    });
    assert.ok(fPhone.stats().shut && fPhone.stats().shut.taps <= 4);
    assert.equal(capturedTapMats.length, 2, 'E 2-pass writes 2 uTapsMat buffers');
    {
      // (on the flat plane a tap's third number is its slide in px: the n1 * n2 moments of the two passes together
      //  stand at equal distances behind this frame's pose, the first half a distance from it, none ahead of it;
      //  and their whole way is the exposure the engine reports, tentTravel, the step's way or less)
      const ft = fPhone.stats().flowTaps;
      const n = ft.n1 * ft.n2;
      assert.equal(ft.effective, n);
      const way = Math.sign(capturedTapMats[1][2]);
      assert.ok(way !== 0, 'the second pass looks back along the step');
      const slides = [];
      for (let j = 0; j < ft.n2; j++) for (let k = 0; k < ft.n1; k++) slides.push(way * (capturedTapMats[0][k * 4 + 2] + capturedTapMats[1][j * 4 + 2]));
      slides.sort((a, b) => a - b);
      const pitch = ft.tentTravel / n;
      assert.ok(pitch > 0);
      for (let i = 0; i < n; i++) {
        assert.ok(Math.abs(slides[i] - (i + 0.5) * pitch) < 1e-3 * ft.tentTravel, `E moment ${i} of ${n} stands ${slides[i]} px back, wanted ${(i + 0.5) * pitch}`);
      }
    }

    // 2. Tablet fast drag clamps shut.taps <= 6 and H final passes <= (5,6)
    globalThis.screen = { width: 1024, height: 1366 };
    globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
    const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
    fTab.setVisible(true);
    fTab.setDomain(buildFluidDomain(mS), { preserve: false, burst: false });
    fTab.render({ W: 1024, H: 1366, dpr: 2, chart: 'globe', picToDom: { kind: 'S', view: rotS }, before: { kind: 'S', view: I3 }, open: 2.0, taps: 8, movingTouch: true, motionAlpha: 0.7 });
    assert.ok(fTab.stats().shut && fTab.stats().shut.taps <= 6, `tablet fast drag S clamps shut.taps <= 6 (got ${fTab.stats().shut && fTab.stats().shut.taps})`);
    fTab.setDomain(buildFluidDomain(mH), { preserve: false, burst: false });
    // At 175 px/step on the iPad, 30 samples left gaps of nearly six CSS pixels. A rapid spin
    // needs the finer pass, but a small turn must still draw only twice.
    for (const chart of CHARTS) for (const angle of [-0.4, -0.01, 0.01, 0.4]) {
      const c = Math.cos(angle), s = Math.sin(angle);
      const picToDom = { kind: 'H', M: [c, -s, 0, s, c, 0, 0, 0, 1], flip: false };
      capturedTapMats.length = 0;
      fTab.render({ W: 1024, H: 1366, dpr: 2, chart, picToDom, before: M0, open: 2.0, taps: 8, movingTouch: true, motionAlpha: 0.7 });
      const ft = fTab.stats().flowTaps;
      const label = `${chart} ${angle} rad, ${JSON.stringify(ft)}`;
      assert.ok(ft && ft.n1 <= 5 && ft.n2 <= 6, label);
      assert.equal(ft.passes, Math.abs(angle) > 0.1 ? 3 : 2, label);
      assert.equal(capturedTapMats.length, ft.passes, label);
      assert.ok(ft.effective >= Math.min(300, ft.tentTravel) && ft.total <= 21, label);
    }

    // 3. Desktop 24oo|jets|uhp 1280x800@2x sharpness: worstPpt <= 1.80, blurry === false
    globalThis.screen = { width: 1440, height: 900 };
    globalThis.window = { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) };
    const fDesk = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fDesk.setVisible(true);
    const m24i = makeModel(parseSignature('24i'));
    const d24i = buildFluidDomain(m24i);
    fDesk.setDomain(d24i, { preserve: false, burst: false });
    const p24i = picToDomMatrix(m24i, d24i);
    for (let i = 0; i < 75; i++) {
      fDesk.step(1 / 60, { tier: 0 });
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'uhp', zoom: 1.0, picToDom: p24i, tier: 0 });
    }
    const fm24 = fDesk.getFidelityMetrics();
    assert.equal(fm24.childActive, true, '24oo|uhp activates hypZoomGL cleanly');
    assert.ok(fm24.worstPpt <= 1.80, `24oo|jets|uhp 1280x800@2x worstPpt=${fm24.worstPpt} <= 1.80`);
    assert.ok(fm24.centerPpt <= 1.0, `24oo|jets|uhp 1280x800@2x centerPpt=${fm24.centerPpt} <= 1.0`);

    // 4. dyeOnly 1x disc (oo) defers hypZoomGL activation at zoom=1, while zoom>=1.5 activates it
    const mOo = makeModel(parseSignature('oo'));
    const dOo = buildFluidDomain(mOo);
    fDesk.setDomain(dOo, { preserve: false, burst: false });
    const pOo = picToDomMatrix(mOo, dOo);
    for (let i = 0; i < 6; i++) {
      fDesk.step(1 / 60, { tier: 0, dyeOnly: true });
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: pOo, tier: 0, dyeOnly: true });
    }
    assert.equal(fDesk.getFidelityMetrics().childActive, false, 'dyeOnly oo 1x disc stays on 1024 parent (no hypZoomGL)');
    for (let i = 0; i < 6; i++) {
      fDesk.step(1 / 60, { tier: 0, dyeOnly: true });
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 1.5, picToDom: pOo, tier: 0, dyeOnly: true });
    }
    assert.equal(fDesk.getFidelityMetrics().childActive, true, 'dyeOnly oo zoomed >= 1.5 activates hypZoomGL');

    // 5. Desktop spherical fast drag caps shut.taps <= 8 (never 16) at zoom=4
    fDesk.setDomain(buildFluidDomain(mS), { preserve: false, burst: false });
    fDesk.render({
      W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 4.0,
      picToDom: { kind: 'S', view: rotS }, before: { kind: 'S', view: I3 },
      open: 2.5, taps: 8, motionAlpha: 0.7,
    });
    assert.ok(fDesk.stats().shut && fDesk.stats().shut.taps <= 8, `desktop sphere fast drag caps shut.taps <= 8 (got ${fDesk.stats().shut && fDesk.stats().shut.taps})`);

    // 6. Multi-cusp (cuspCount >= 2) uses half cadence during desktop swipeFast / motionAlpha >= 0.35 / gpuHot
    const rk = (k) => (k === 'fluid.cuspCadence' ? 'auto' : null);
    assert.equal(readCuspCadence({ swipeFast: true }, rk, deviceView(), false, 2), 'half', 'swipeFast uses half cusp cadence for >= 2 cusps');
    assert.equal(readCuspCadence({ motionAlpha: 0.4 }, rk, deviceView(), false, 2), 'half', 'motionAlpha >= 0.35 uses half cusp cadence for >= 2 cusps');
    assert.equal(readCuspCadence({}, rk, deviceView(), false, 2, true), 'half', 'gpuHot uses half cusp cadence for >= 2 cusps when not playing');
    assert.equal(readCuspCadence({ playing: true, motionAlpha: 0.4 }, rk, deviceView(), false, 2, true), 'auto', 'playing keeps auto cusp cadence even when gpuHot');
    assert.equal(readCuspCadence({ motionAlpha: 0.1 }, rk, deviceView(), false, 2), 'auto', 'rest keeps auto cusp cadence');

    // 7. Skipped parent sphere frames replace rather than concatenate jet splat queues (zero 4x burst)
    let parentSplatSum = 0;
    let lastParentSplatN = 0;
    fDesk.setPerf({
      startSpan: () => {},
      endSpan: () => {},
      addCount: (k, v) => { if (k === 'fluidSplats') { parentSplatSum += v; lastParentSplatN = v; } },
      setCount: () => {},
    });
    const dS532 = buildFluidDomain(mS);
    fDesk.setDomain(dS532, { preserve: false, burst: false });
    const oneSplat = { kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.3, 0.9, 0.8], radius: 0.04 };
    for (let i = 0; i < 60; i++) {
      fDesk.queueSplat(oneSplat);
      fDesk.step(1 / 60, { tier: 0, playing: true });
      fDesk.render({ W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 4.0, picToDom: { kind: 'S', view: I3 }, tier: 0 });
    }
    assert.equal(fDesk.stats().sphereZoomActive, true, '*532 globe 4x has sphereZoomActive');
    parentSplatSum = 0;
    lastParentSplatN = 0;
    for (let i = 0; i < 6; i++) {
      fDesk.queueSplat(oneSplat);
      fDesk.step(1 / 60, { tier: 0, playing: true });
      fDesk.render({ W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 4.0, picToDom: { kind: 'S', view: I3 }, tier: 0 });
      assert.ok(lastParentSplatN <= 1, `parent sphere frame ${i} splat count <= 1 (no 4x concatenation, got ${lastParentSplatN})`);
    }
    assert.ok(parentSplatSum >= 1, 'parent sphere steps at staggered cadence');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('the sphere\'s zoom child over a shuttered parent: the shutter\'s report names it (sharpChild) under Play, and not once a fast hand has faded the child out', () => {
  // The child is laid over the parent after the parent's shutter and has no shutter of its own. Under Play it is
  // never faded, so a moving frame shows one sharp moment where it covers: the report has to say so, for a meter to
  // count it (on the stereographic sphere under Play x16 the picture read as unshuttered, Sat 12 Dec 2026).
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false, burst: false });
    const still = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const a = 0.02, turned = [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
    for (const chart of ['globe', 'stereo']) {
      const view = { W: 1280, H: 960, dpr: 2, chart, zoom: 4.0, tier: 0 };
      for (let i = 0; i < 60; i++) {
        f.step(1 / 60, { tier: 0, playing: true });
        f.render({ ...view, picToDom: { kind: 'S', view: still }, playing: true });
      }
      assert.equal(f.stats().sphereZoomActive, true, `${chart}: the child is up at rest`);
      assert.equal(f.stats().flowTaps, null, `${chart}: a still frame reports no shutter`);

      f.render({ ...view, picToDom: { kind: 'S', view: turned }, before: { kind: 'S', view: still }, open: 2.0, taps: 8, playing: true });
      const play = f.stats().flowTaps;
      assert.ok(play && play.passes === 2 && play.effective === play.n1 * play.n2, `${chart}: the parent was shuttered (${JSON.stringify(play)})`);
      assert.ok(play.sharpChild > 0.5 && play.sharpChild <= 1, `${chart}: under Play the report names the sharp child (${play.sharpChild})`);

      f.render({ ...view, picToDom: { kind: 'S', view: still }, before: { kind: 'S', view: turned }, open: 2.0, taps: 8, playing: false, movingTouch: true, motionAlpha: 0.9 });
      const hand = f.stats().flowTaps;
      assert.ok(hand && hand.effective >= 2, `${chart}: the hand's frame was shuttered (${JSON.stringify(hand)})`);
      assert.ok(!(hand.sharpChild > 0), `${chart}: the hand's fast frame has no sharp child over it (${JSON.stringify(hand)})`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('a fast Play over a zoomed ball: the finer window, faded out, is filled no more until it is seen again, and is seen from a fresh filling on', () => {
  // (the rule is of Sat 12 Dec 2026 (c16db4f1) and never held until Tue 22 Dec: it asked how far the last exposure went after the
  // frame had forgotten it, and a window that nothing showed was filled anew, ink and flow, at every frame)
  const env = createMockWebGL2Env({ fboFloatComplete: true, shaders: [SPHERE_ZOOM_SHADERS] });
  try {
    resetFlags(); clearForcedKnobs();
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' }), draws = (k) => env.events.drawsByTag.get(k) || 0;
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false, burst: false });
    let at = 0;
    const turned = (a) => ({ kind: 'S', view: [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)] });
    /** A frame of Play in which the ball turns by `by`: how often the window was filled, and whether it was laid over the picture. */
    const frame = (by) => {
      const was = at; at += by;
      const filled = draws('SPHERE_ZOOM_SHIFT_INIT_FS'), laid = draws('SPHERE_ZOOM_COMPOSITE_FS');
      f.step(1 / 60, { tier: 0, playing: true });
      f.render({ W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 4, tier: 0, playing: true, picToDom: turned(at), ...(by ? { before: turned(was), open: 2, taps: 8 } : null) });
      return { filled: draws('SPHERE_ZOOM_SHIFT_INIT_FS') - filled, laid: draws('SPHERE_ZOOM_COMPOSITE_FS') - laid, way: f.stats().flowTaps?.tentTravel || 0 };
    };
    for (let i = 0; i < 60; i++) frame(0);
    assert.equal(f.stats().sphereZoomActive, true, 'the window stands');
    const fast = Array.from({ length: 40 }, () => frame(0.03)), late = fast.slice(-15);
    assert.ok(late.every((r) => r.way > 6.5), `a fast Play (${late[0].way.toFixed(1)} px a frame)`);
    assert.ok(late.every((r) => r.laid === 0 && r.filled === 0), `nothing shows the window, and nothing fills it (filled ${late.map((r) => r.filled).join(' ')})`);
    const slow = Array.from({ length: 12 }, () => frame(0.0002)), first = slow.findIndex((r) => r.laid > 0);
    assert.ok(first >= 0 && first <= 3, `slower again, the window is back within a few frames (${first})`);
    assert.ok(slow.slice(0, first + 1).some((r) => r.filled > 0), 'and it was filled before it was shown');
  } finally { resetFlags(); clearForcedKnobs(); env.restore(); }
});

test('a zoomed ball takes, pass for pass, the step that it takes without the finer window over it: its flow and its own ink, in every frame', () => {
  // (his typed ask of Thu 24 Dec 2026, 20:11, a pass over the full app for faults, Hub #570: under the window the ball took one step in 2 to 6 frames, with the push of one and
  // with 4 to 6 pressure turns, and the window's ink goes by that flow: the light of 432 at a zoom of 4 was 41 % of what it is without the window. And until Mon 28 Dec 2026 its own
  // ink went on in every second frame, though it is seen beside the window: over 62 % of his picture of 2∗2, stereographic at 1.52)
  const KIND = { uSplatV3: 'push', uCurlStrength: 'eddies', uOmega: 'pressure', uFarGain: 'evened', uWind: 'carried', uSharp: 'ink' };
  const run = (gpuClass, chart, on, tier = 0) => {
    const env = createMockWebGL2Env({ fboFloatComplete: true });
    try {
      resetFlags(); clearForcedKnobs(); setFlags({ 'fluid.sphereZoom': on });
      const { gl } = env, told = new Map(), { useProgram, drawArrays } = gl; let prog = null, passes = [];
      gl.useProgram = (p) => { prog = p; useProgram(p); };
      gl.uniform1f = (loc, v) => { if (loc?.p) { if (!told.has(loc.p)) told.set(loc.p, {}); told.get(loc.p)[loc.name] = v; } };
      gl.drawArrays = (...args) => { const kind = Object.keys(KIND).find((u) => prog?.uniforms.includes(u)); if (kind && !prog.uniforms.includes('uHalfR')) { const { uDt = 0, uDissip = 0 } = told.get(prog) || {}; passes.push(`${KIND[kind]} ${uDt.toFixed(5)} ${uDissip.toFixed(5)}`); } drawArrays(...args); };
      const f = createFluidGL(env.overlayCanvas, { gpuClass }), view = { W: 1280, H: 960, dpr: 2, chart, zoom: 2.5, tier, picToDom: { kind: 'S', view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, frames = [];
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false, burst: false, chart });
      for (let i = 0; i < 76; i++) {
        passes = [];
        f.queueSplat({ kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }], color: [0.3, 0.9, 0.8], radius: 0.04 });
        f.step(1 / 60, { tier, gpuClass });
        if (i >= 60) frames.push(passes);
        f.render(view);
      }
      assert.equal(f.stats().sphereZoomActive, on, `${gpuClass} ${chart}: the window ${on ? 'stands' : 'is off'}`);
      return { flow: frames.map((l) => l.filter((x) => !x.startsWith('ink'))), ink: frames.map((l) => l.filter((x) => x.startsWith('ink')).length), dt: frames.flat().filter((x) => x.startsWith('ink')).map((x) => +x.split(' ')[1]) };
    } finally { resetFlags(); clearForcedKnobs(); env.restore(); }
  };
  for (const gpuClass of ['desktop_high', 'tablet_high', 'mobile_mid']) for (const chart of ['globe', 'stereo']) {
    const under = run(gpuClass, chart, true), home = run(gpuClass, chart, false), at = `${gpuClass} ${chart}`;
    assert.ok(home.flow.every((l) => l.length > 8 && ['push', 'eddies', 'pressure', 'evened', 'carried'].every((k) => l.some((x) => x.startsWith(k)))), `${at}: every frame has a whole step of the flow`);
    assert.deepEqual(under.flow, home.flow, `${at}: the same passes over the same time, with what fades in it`);
    assert.ok(home.ink.every((n) => n > 0 && n === home.ink[0]), `${at}: without the window the ink goes on in every frame`);
    assert.deepEqual(under.ink, home.ink, `${at}: and so it does under it`);
    assert.deepEqual(under.dt, home.dt, `${at}: for as long`);
  }
  // (at level 2 a card puts off every second step of a ball. The window goes on in every frame there too, and so does the ball beside it)
  for (const [gpuClass, tier] of [['mobile_mid', 2], ['desktop_igpu', 2], ['mobile_low', 2], ['tablet_high', 2]]) {
    const under = run(gpuClass, 'stereo', true, tier), home = run(gpuClass, 'stereo', false, tier), at = `${gpuClass} at level ${tier}`;
    assert.ok(home.ink.every((n, i) => n === home.ink[i & 1]) && home.ink[0] * home.ink[1] === 0 && home.dt[0] > 1 / 31, `${at}: without the window it takes the time of two frames in every second one (${home.ink}, of ${home.dt[0]} s)`);
    assert.ok(under.ink.every((n) => n > 0 && n === under.ink[0]) && under.dt.every((dt) => Math.abs(2 * dt - home.dt[0]) < 2e-5), `${at}: under it a step in every frame (${under.ink}, of ${under.dt[0]} s)`);
  }
});

test('at rest a zoomed ball leaves out of its picture what the window of the same frame is laid over at its full weight; and nothing where there is no window, while it comes in, in motion, and from its going on', () => {
  const run = (on, chart) => {
    const env = createMockWebGL2Env({ fboFloatComplete: true });
    try {
      resetFlags(); clearForcedKnobs(); setFlags({ 'fluid.sphereZoom': on });
      const { gl } = env, told = new Map(), { useProgram, drawArrays } = gl; let prog = null, drawn = [];
      const keep = (loc, v) => { if (loc?.p) { if (!told.has(loc.p)) told.set(loc.p, {}); told.get(loc.p)[loc.name] = v; } };
      gl.useProgram = (p) => { prog = p; useProgram(p); };
      gl.uniform1f = keep; gl.uniformMatrix3fv = (loc, _, v) => keep(loc, Array.from(v));
      gl.drawArrays = (...a) => {
        const u = told.get(prog) || {};
        if (prog?.uniforms.includes('uWinHalf')) drawn.push({ who: 'the ball', half: u.uWinHalf, back: u.uWinInv });
        else if (prog?.uniforms.includes('uBlendWeight') && prog.uniforms.includes('uChildDye')) drawn.push({ who: 'the window', half: u.uHalfR, back: u.uBInv, weight: u.uBlendWeight });
        drawArrays(...a);
      };
      const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' }), at = (a) => ({ kind: 'S', view: [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)] }), view = { W: 1280, H: 960, dpr: 2, chart, zoom: 2.5, tier: 0, picToDom: at(0.4) };
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature('*532'))), { preserve: false, burst: false, chart });
      const frame = (more) => { drawn = []; f.step(1 / 60, { tier: 0 }); f.render({ ...view, ...more }); return drawn; }, came = [];
      for (let i = 0; i < 200; i++) came.push(frame());
      const moves = [0.03, 0.06, 0.09].map((a) => frame({ picToDom: at(0.4 + a), before: at(0.37 + a), nTaps: 8, open: 1, motionAlpha: 1 }));
      // (it rests again, is zoomed out of and in once more: the window comes back, fades and is gone, and comes. And then it is taken away from one frame to the next)
      const after = [];
      for (let i = 0; i < 290; i++) { if (i === 288) setFlags({ 'fluid.sphereZoom': false }); after.push(frame({ picToDom: at(0.49), zoom: i < 60 || i >= 150 ? 2.5 : 1 })); }
      return { came, moves, after };
    } finally { resetFlags(); clearForcedKnobs(); env.restore(); }
  };
  for (const chart of ['stereo', 'globe']) {
    const { came, moves, after } = run(true, chart), [ball, over] = came.at(-1), whole = came.filter(([b]) => b.half > 0).length;
    assert.deepEqual([came.at(-1).length, ball.who, over.who], [2, 'the ball', 'the window'], `${chart}: the ball first, and the window over it`);
    assert.ok(ball.half > 0 && ball.half === over.half && over.weight > 0.9995, `${chart}: the ball is told of ${ball.half}, the window is of ${over.half} at ${over.weight}`);
    assert.deepEqual(ball.back, over.back, `${chart}: and stands where it is told`);
    for (const [b, o] of [...came, ...after]) assert.equal(b.half > 0, !!o && o.weight > 0.9995, `${chart}: left out only under a window at its full weight`);
    assert.deepEqual([59, 149, 287, 288].map((i) => [after[i].length, after[i][0].half > 0]), [[2, true], [1, false], [2, true], [1, false]], `${chart}: at rest again, zoomed out of, zoomed in on, and with the window taken away`);
    assert.ok(whole > 100 && whole < 200, `${chart}: from its coming in on (${whole} of 200)`);
    assert.ok(moves.flat().every((x) => x.who !== 'the ball' || !x.half), `${chart}: a moving picture is painted whole`);
    assert.ok(run(false, chart).came.every((l) => l.length === 1 && !l[0].half), `${chart}: with no window all of it is`);
  }
});

test('shutSharpFbo uses SRGB8_ALPHA8 + linear Pass 0/1 handoff and bounds tablet UHP fullscreen shutter/sim cost', () => {
  assert.ok(FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('uniform float uDstLinear;'), 'DISPLAY_H_FAST_FS declares uDstLinear');
  assert.ok(FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('maybeLinearOut('), 'DISPLAY_H_FAST_FS applies maybeLinearOut');
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uniform float uDstLinear;'), 'DISPLAY_E_FS declares uDstLinear');
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('maybeLinearOut('), 'DISPLAY_E_FS applies maybeLinearOut');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const shutInternalFormats = [];
  const texts = new Map();
  const dstLinearWrites = [];
  const filterWrites = [];
  const drawsByTag = new Map();
  const progTags = new Map();
  let curTag = '';

  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origTexImage2D = env.gl.texImage2D.bind(env.gl);
  const origUseProgram = env.gl.useProgram.bind(env.gl);
  const origDrawArrays = env.gl.drawArrays.bind(env.gl);
  const origU1f = env.gl.uniform1f.bind(env.gl);
  const origU1i = env.gl.uniform1i.bind(env.gl);
  env.gl.getFramebufferAttachmentParameter = null;
  env.gl.shaderSource = (s, src) => {
    for (const [k, v] of Object.entries(FLUID_SHADERS)) {
      if (v === wholeText(src)) { s._tag = k; texts.set(k, src); }
    }
    return origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s._tag) progTags.set(p, s._tag);
    return origAttachShader(p, s);
  };
  env.gl.texImage2D = (target, level, internalformat, w, h, border, format, type, pixels) => {
    if (w > 400 && (internalformat === env.gl.SRGB8_ALPHA8 || internalformat === env.gl.RGBA8)) {
      shutInternalFormats.push({ w, h, internalformat });
    }
    return origTexImage2D(target, level, internalformat, w, h, border, format, type, pixels);
  };
  env.gl.useProgram = (p) => {
    curTag = progTags.get(p) || '';
    return origUseProgram(p);
  };
  env.gl.uniform1f = (loc, v) => {
    if (loc && loc.name === 'uDstLinear') dstLinearWrites.push({ tag: curTag, v });
    return origU1f(loc, v);
  };
  env.gl.uniform1i = (loc, v) => {
    if (loc && loc.name === 'uFilter' && curTag === 'DISPLAY_H_FAST_FS') filterWrites.push(v);
    return origU1i(loc, v);
  };
  env.gl.drawArrays = (...a) => {
    drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1);
    return origDrawArrays(...a);
  };

  try {
    globalThis.screen = { width: 1376, height: 1032 };
    globalThis.window = { innerWidth: 1376, innerHeight: 1032, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true, 'fluid.hypZoom': false });

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('2*32'));
    const dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });

    const M0 = { kind: 'H', M: [1, 0, 0, 0, 1, 0, 0, 0, 1], flip: false };
    const cp = Math.cosh(0.015), sp = Math.sinh(0.015);
    const M1 = { kind: 'H', M: [cp, 0, sp, 0, 1, 0, sp, 0, cp], flip: false };

    shutInternalFormats.length = 0;
    dstLinearWrites.length = 0;
    filterWrites.length = 0;
    assert.equal(f.render({
      W: 1155, H: 866, dpr: 2, chart: 'uhp', uhpAngle: 0, zoom: 1,
      picToDom: M1, before: M0, open: 1.0, taps: 4, tier: 0, gpuClass: 'tablet_high',
    }), true);

    assert.ok(shutInternalFormats.filter((x) => x.internalformat === env.gl.SRGB8_ALPHA8).length >= 2, 'allocates both shutSharpFbo and shutTmpFbo as SRGB8_ALPHA8');
    assert.ok(dstLinearWrites.some((x) => x.tag === 'DISPLAY_H_FAST_FS' && x.v === 1), 'Pass 0 outputs linear into SRGB8_ALPHA8 shutSharpFbo');
    assert.ok(drawsByTag.get('FLOW_FLUID_H_FS') >= 1 && /const float uSrcLinear = 1\.0;/.test(texts.get('FLOW_FLUID_H_FS')), 'Pass 1 samples shutSharpFbo with hardware sRGB decode, and there is no other way in it');
    assert.equal(filterWrites[filterWrites.length - 1], 1, 'tablet_high UHP fullscreen shutter forces bilinear Pass 0 (uFilter=1)');

    const ft = f.stats().flowTaps;
    assert.ok(ft && ft.n1 >= 3 && ft.n1 <= 6, `tablet UHP 12px travel chooses compact coprime pass1 <= 6 (got ${ft && ft.n1})`);
    assert.equal(ft.n2, ft.n1 + 1, 'coprime pass pair preserved');

    // Step after wide UHP shutter sets tabletWideUhpShut headroom (pressureIters <= 8 + semilag)
    const rounds = countRounds(env.gl);
    drawsByTag.clear();
    f.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true });
    const capped = rounds(); assert.ok(capped > 0 && capped <= 8, `tablet wide UHP shutter caps pressureIters <= 8 (got ${capped})`);
    assert.equal(drawsByTag.get('MACCORMACK_DYE_FS') || 0, 0, 'tablet wide UHP shutter uses single-pass semilag advection');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('FLOW_PLANE_FAST_FS fast rosette spin populates all FLOW_MAX_TAPS slots without zero-matrix origin flash', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const srcByProg = new Map();
  let curTag = '';
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProgram = env.gl.useProgram.bind(env.gl);
  const origUniform4fv = env.gl.uniform4fv.bind(env.gl);
  const origUniform1i = env.gl.uniform1i.bind(env.gl);

  const shaderSrc = new Map();
  const tapWrites = [];
  let lastTaps = 0;
  env.gl.shaderSource = (s, src) => { shaderSrc.set(s, String(src)); return origShaderSource(s, src); };
  env.gl.attachShader = (p, s) => {
    const src = shaderSrc.get(s) || '';
    if (src.includes('uPureTrans')) srcByProg.set(p, 'FLOW_PLANE_FAST_FS');
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => { curTag = srcByProg.get(p) || ''; return origUseProgram(p); };
  env.gl.uniform1i = (loc, v) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTaps') lastTaps = v;
    return origUniform1i(loc, v);
  };
  env.gl.uniform4fv = (loc, arr) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTapsMat') {
      tapWrites.push({ taps: lastTaps, len: arr.length, slice: Array.from(arr) });
    }
    return origUniform4fv(loc, arr);
  };

  try {
    globalThis.screen = { width: 1280, height: 800 };
    globalThis.window = { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true });

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const dom = buildFluidDomain(makeModel(parseSignature('*3.')));
    f.setDomain(dom, { preserve: false, burst: false });

    const th = 0.85;
    const c = Math.cos(th), s = Math.sin(th);
    const V0 = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const V1 = { kind: 'E', Vi: [c, -s, 0, s, c, 0, 0, 0, 1] };

    assert.equal(f.render({
      W: 798, H: 623, dpr: 2, chart: 'plane', subtype: 'rosette', scaleE: 97.3,
      picToDom: V1, before: V0, open: 1.0, taps: 4, tier: 0, gpuClass: 'desktop_high',
    }), true);

    assert.ok(tapWrites.length >= 2, 'ran 2-pass FLOW_PLANE_FAST_FS shutter');
    for (const w of tapWrites) {
      assert.ok(w.len >= 44 * 4, `flowTapsBuf length ${w.len} covers all FLOW_MAX_TAPS=44`);
      for (let j = 0; j < w.taps; j++) {
        const mag = Math.hypot(w.slice[j * 4], w.slice[j * 4 + 1]);
        assert.ok(mag > 0.9, `tap ${j}/${w.taps} rotation matrix is non-zero (mag=${mag})`);
      }
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('phone and tablet_high trim pressureIters, single-mip bloom keeps bloomLevels=2 & zero quality-switch transitions, and phone Klein holds 512 at Tier 1 and drops back to 256 at Tier 2', () => {
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const env = createMockWebGL2Env();
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.bloom': true, 'fluid.fusePasses': true });

    // 1. Phone (*238c UHP + Klein)
    globalThis.screen = { width: 412, height: 915 };
    globalThis.window = { innerWidth: 412, innerHeight: 915, matchMedia: () => ({ matches: true }) };
    const fPhone = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    fPhone.setVisible(true);
    const m238c = makeModel(parseSignature('*238c'));
    const d238c = buildFluidDomain(m238c);
    fPhone.setDomain(d238c, { preserve: false, burst: false });
    const M0 = picToDomMatrix(m238c, d238c);

    fPhone.step(1 / 60, { tier: 0, gpuClass: 'mobile_mid' });
    fPhone.render({ W: 412, H: 600, dpr: 2.5, chart: 'uhp', picToDom: M0, tier: 0, gpuClass: 'mobile_mid' });
    const gmP0 = fPhone.getGpuMetrics();
    const fboP0 = gmP0.fboPasses;
    fPhone.consumeTransitions();

    fPhone.step(1 / 60, { tier: 1, gpuClass: 'mobile_mid' });
    fPhone.render({ W: 412, H: 600, dpr: 2.5, chart: 'uhp', picToDom: M0, tier: 1, gpuClass: 'mobile_mid' });
    const gmP1 = fPhone.getGpuMetrics();
    const fboP1 = gmP1.fboPasses;
    assert.equal(gmP1.bloomLevels, 2, 'phone single-mip bloom keeps bloomLevels=2 metadata');
    assert.ok(fboP1 <= fboP0 - 3 && fboP1 <= 15, `phone Tier 1 trims pressure+bloom FBO passes cleanly (${fboP0} -> ${fboP1})`);
    assert.equal(fPhone.consumeTransitions().some((x) => x && x.kind === 'quality-switch'), false, 'zero quality-switch transitions on single-mip bloom');

    // Klein 1x on phone boosts dyeRes=512, and the step to Tier 1 is not a step of the grid: "I don't want to have
    // these sharp transitions between qualities while I'm looking at the picture" (7 Dec 2026, 14:31), "the ghosting
    // for quality drops is a thing to be fixed" (11 Dec, 17:57). Tier 2 drops back to 256.
    for (const [tier, res] of [[0, 512], [1, 512], [2, 256]]) {
      fPhone.step(1 / 60, { tier, gpuClass: 'mobile_mid' });
      fPhone.render({ W: 412, H: 600, dpr: 2.5, chart: 'klein', zoom: 1, picToDom: M0, tier, gpuClass: 'mobile_mid' });
      assert.equal(fPhone.getGpuMetrics().dyeRes, res, `tier ${tier}`);
    }

    // 2. Tablet high (iPad Pro *238c UHP)
    globalThis.screen = { width: 1024, height: 1366 };
    globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
    const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
    fTab.setVisible(true);
    fTab.setDomain(d238c, { preserve: false, burst: false });
    fTab.step(1 / 60, { tier: 0, gpuClass: 'tablet_high' });
    fTab.render({ W: 1236, H: 850, dpr: 2, chart: 'uhp', picToDom: M0, tier: 0, gpuClass: 'tablet_high' });
    const gmT0 = fTab.getGpuMetrics();
    assert.ok(gmT0.renderW * gmT0.renderH <= 3.26e6, `tablet_high Tier 0 caps fullscreen render area to 3.25M (${gmT0.renderW}x${gmT0.renderH})`);
    assert.ok(gmT0.fboPasses <= 28, `tablet_high Tier 0 trims Jacobi passes cleanly (got ${gmT0.fboPasses})`);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('Euclidean plane wallpapers (3*3, 4*2, 333) & *238c UHP upgrade to 1024 dyeRes while preserving 512 on 22*i/disc and 1x 2222', () => {
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const env = createMockWebGL2Env();
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true });
    globalThis.screen = { width: 1728, height: 1117 };
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };

    const fDesk = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fDesk.setVisible(true);

    for (const sig of ['3*3', '4*2', '333']) {
      const m = makeModel(parseSignature(sig));
      const d = buildFluidDomain(m);
      fDesk.setDomain(d, { preserve: false, burst: false, chart: 'plane' });
      fDesk.step(1 / 60, { tier: 0, gpuClass: 'desktop_high' });
      assert.equal(fDesk.render({
        W: 1200, H: 800, dpr: 2, chart: 'plane', scaleE: 85,
        picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        tier: 0, gpuClass: 'desktop_high',
      }), true);
      const st = fDesk.stats();
      const fid = fDesk.getFidelityMetrics();
      assert.equal(st.dyeRes, 1024, `${sig} desktop_high Tier 0 plane upgrades dyeRes to 1024`);
      assert.equal(st.simRes, 448, `${sig} desktop_high Tier 0 plane upgrades simRes to 448`);
      assert.ok(fid.simPpt < 1.85, `${sig} simPpt=${fid.simPpt} stays sharp (< 1.85)`);
    }

    // 1x 800x600 2222 plane stays at 512 dyeRes
    {
      const m2222 = makeModel(parseSignature('2222'));
      const d2222 = buildFluidDomain(m2222);
      fDesk.setDomain(d2222, { preserve: false, burst: false, chart: 'plane' });
      fDesk.step(1 / 60, { tier: 0, gpuClass: 'desktop_high' });
      fDesk.render({
        W: 800, H: 600, dpr: 1, chart: 'plane', scaleE: 175,
        picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        tier: 0, gpuClass: 'desktop_high',
      });
      assert.equal(fDesk.stats().dyeRes, 512, '1x 800x600 2222 plane keeps 512 dyeRes');
    }

    // Non-colorSym hyperbolic 22*i/disc keeps 512 default grid at check.mjs 1x viewport, where a texel takes 1.1 px;
    // 23i/uhp, where it would take 2.6, has 1024 since Sun 27 Dec 2026
    for (const [sig, chart, res] of [['23i', 'uhp', 1024], ['22*i', 'disc', 512]]) {
      const m = makeModel(parseSignature(sig));
      const d = buildFluidDomain(m);
      fDesk.setDomain(d, { preserve: false, burst: false, chart });
      fDesk.step(1 / 60, { tier: 0, gpuClass: 'desktop_high' });
      fDesk.render({
        W: 1100, H: 800, dpr: 1, chart, zoom: 1,
        picToDom: picToDomMatrix(m, d), tier: 0, gpuClass: 'desktop_high',
      });
      assert.equal(fDesk.stats().dyeRes, res, `${sig}/${chart}: ${res} parent dyeRes`);
    }

    // *238c (colorSym, hypZoom disabled) upgrades to 1024 on both desktop_high and tablet_high Tier 0
    {
      const m238c = makeModel(parseSignature('*238c'));
      const d238c = buildFluidDomain(m238c);
      assert.equal(Boolean(d238c.colorSym), true);
      const M = picToDomMatrix(m238c, d238c);
      fDesk.setDomain(d238c, { preserve: false, burst: false, chart: 'uhp' });
      fDesk.step(1 / 60, { tier: 0, gpuClass: 'desktop_high' });
      fDesk.render({ W: 1200, H: 820, dpr: 2, chart: 'uhp', picToDom: M, tier: 0, gpuClass: 'desktop_high' });
      assert.equal(fDesk.stats().dyeRes, 1024, '*238c desktop_high Tier 0 upgrades dyeRes to 1024');
      assert.equal(fDesk.stats().simRes, 256);

      globalThis.screen = { width: 1024, height: 1366 };
      globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
      const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
      fTab.setVisible(true);
      fTab.setDomain(d238c, { preserve: false, burst: false, chart: 'uhp' });
      fTab.step(1 / 60, { tier: 0, gpuClass: 'tablet_high' });
      fTab.render({ W: 1236, H: 850, dpr: 2, chart: 'uhp', picToDom: M, tier: 0, gpuClass: 'tablet_high' });
      assert.equal(fTab.stats().dyeRes, 1024, '*238c tablet_high Tier 0 upgrades dyeRes to 1024');
      assert.equal(fTab.stats().simRes, 192);
      assert.ok(fTab.getGpuMetrics().fboPasses <= 28, `*238c tablet_high stays <= 28 FBO passes`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('iPad wallpapers keep the full dye grid and sharp coverage during a one-finger pan', () => {
  const { viewport, dpr } = pick('ipad-chrome')[0];
  const { width: W, height: H } = viewport;
  const env = createMockWebGL2Env();
  const prevWindow = globalThis.window, prevScreen = globalThis.screen;
  try {
    globalThis.screen = viewport;
    globalThis.window = { innerWidth: W, innerHeight: H, matchMedia: q => ({ matches: q === '(pointer: coarse)' }) };
    env.overlayCanvas.width = W * dpr;
    env.overlayCanvas.height = H * dpr;
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
    f.setVisible(true);
    const covered = [];
    for (const sig of precoded()) {
      const model = makeModel(parseSignature(sig));
      if (euclidSubtype(model) !== 'wallpaper') continue;
      const domain = buildFluidDomain(model);
      covered.push(sig);
      f.setDomain(domain, { preserve: false, burst: false, chart: 'plane' });
      const det = model.euclid ? modelOfEuclid(model.st).det : 4;
      const scaleE = flatFit(W, H, { cellScale: det > 4.01 ? 2 / Math.sqrt(det) : 1 });
      const start = picToDomMatrix(model, domain);
      for (const movingTouch of [false, true]) {
        const picToDom = { ...start, Vi: start.Vi.slice() };
        if (movingTouch) picToDom.Vi[2] += 7 / scaleE;
        f.step(1 / 60, { tier: 0, movingTouch });
        f.render({ W, H, dpr, chart: 'plane', scaleE, picToDom, tier: 0, movingTouch,
          ...(movingTouch ? { before: start, open: 1, taps: 6 } : {}) });
        const frame = f.getFidelityMetrics();
        assert.equal(!!f.stats().shut, movingTouch, sig + ' shutter');
        assert.equal(frame.dyeRes, 1024, sig + ' dye');
        assert.equal(frame.simRes, 224, sig + ' velocity');
        assert.ok(frame.worstPpt <= 1.45, sig + ' px/texel ' + frame.worstPpt);
        assert.ok(f.getGpuMetrics().fboPasses <= 32, sig + ' pass budget');
      }
    }
    assert.ok(covered.includes('22x') && covered.length >= 17, covered.join(', '));
  } finally {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('iPad tablet_high 4*2 plane keeps fboPasses <= 32 across 1x, shutter pan, and child zoom, avoids Frame-1 FBO resize, and warms 2D shutter PSOs', () => {
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const env = createMockWebGL2Env();
  let deletedFbos = 0;
  const texDims = [];
  const origDeleteFbo = env.gl.deleteFramebuffer.bind(env.gl);
  const origTexImage2D = env.gl.texImage2D.bind(env.gl);
  env.gl.deleteFramebuffer = (fb) => { deletedFbos++; return origDeleteFbo(fb); };
  env.gl.texImage2D = (target, lvl, ifmt, w, h, ...rest) => {
    texDims.push([w, h]);
    return origTexImage2D(target, lvl, ifmt, w, h, ...rest);
  };
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.bloom': true, 'fluid.fastShutter': true, 'fluid.zoom': true });
    globalThis.screen = { width: 1024, height: 1366 };
    globalThis.window = { innerWidth: 1024, innerHeight: 1366, matchMedia: () => ({ matches: true }) };
    env.overlayCanvas.width = 1800;
    env.overlayCanvas.height = 1400;

    const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
    fTab.setVisible(true);
    const d42 = buildFluidDomain(makeModel(parseSignature('4*2')));
    fTab.setDomain(d42, { preserve: false, burst: false, chart: 'plane' });
    const delAfterSetDomain = deletedFbos;

    // Frame 1..5 at 1x: 0 FBO resize deletions, no 2x2 throwaway shutter FBO, and fboPasses <= 32
    for (let i = 0; i < 5; i++) {
      fTab.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true });
      fTab.render({
        W: 900, H: 700, dpr: 2, chart: 'plane', scaleE: 210, zoom: 1,
        picToDom: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        tier: 0, gpuClass: 'tablet_high',
      });
    }
    assert.equal(deletedFbos, delAfterSetDomain, 'zero Frame-1..5 FBO resize reallocations when chart: plane is passed to setDomain');
    assert.equal(texDims.some(([w, h]) => w === 2 && h === 2), false, 'the targets of the shutter are made at the size of the picture, never at 2x2 first');
    assert.equal(fTab.stats().zoomActive, false, 'zoomGL stays off at 1x on 4*2 tablet_high');
    assert.ok(fTab.getGpuMetrics().fboPasses <= 32, `1x 4*2 tablet_high fboPasses <= 32 (got ${fTab.getGpuMetrics().fboPasses})`);

    // Shutter pan at 1x stays <= 32 FBO passes
    fTab.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true, motionAlpha: 0.7 });
    fTab.render({
      W: 900, H: 700, dpr: 2, chart: 'plane', scaleE: 210, zoom: 1,
      picToDom: { kind: 'E', Vi: [1, 0, 0.08, 0, 1, 0.05, 0, 0, 1] },
      before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
      open: 1.0, taps: 6, tier: 0, gpuClass: 'tablet_high',
    });
    assert.ok(fTab.getGpuMetrics().fboPasses <= 32, `shutter pan 4*2 tablet_high fboPasses <= 32 (got ${fTab.getGpuMetrics().fboPasses})`);

    // Deep zoom (zoom=3.5) with zoomGL active + bloom stays <= 32 FBO passes (staggered touch warmup takes ~20 frames)
    for (let i = 0; i < 48; i++) {
      fTab.step(1 / 30, { tier: 0, gpuClass: 'tablet_high', playing: true });
      fTab.render({
        W: 900, H: 700, dpr: 2, chart: 'plane', scaleE: 210 * 3.5, zoom: 3.5,
        picToDom: { kind: 'E', Vi: [1 / 3.5, 0, 0, 0, 1 / 3.5, 0, 0, 0, 1] },
        tier: 0, gpuClass: 'tablet_high', playing: true,
      });
    }
    assert.equal(fTab.stats().zoomActive, true, 'zoomGL engages at zoom=3.5 on 4*2');
    assert.ok(fTab.getGpuMetrics().fboPasses <= 32, `zoom=3.5 4*2 tablet_high fboPasses <= 32 (got ${fTab.getGpuMetrics().fboPasses})`);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('UHP 3*4 horizon anti-moire LOD fade and *3. rapid spin angular clamp + circular-arc fallback prevent horizon shimmer and whiteout', () => {
  // 1. UHP horizon anti-moire shader invariants across all 3 H display shaders (preserving *238c Disc interior colour symmetry!)
  for (const name of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'DISPLAY_CACHED_H_FS']) {
    const src = FLUID_SHADERS[name];
    assert.ok(src.includes('hypConformalLod('), `${name} computes hypConformalLod`);
    assert.ok(!src.includes('max(1.0, uhp.x - pos.y)'), `${name} removes 1 px UHP horizon LOD ceiling`);
    assert.ok(src.includes('max(0.12, uhp.x - pos.y)'), `${name} allows sub-pixel UHP horizon magnification LOD`);
    assert.ok(src.includes('sampleDomainInteriorMean'), `${name} blends crowded UHP horizon tiles toward interior orbifold mean`);
    assert.ok(src.includes('smoothstep(topLod - 3.2, topLod - 0.8, lod)'),
      `${name} gates interior-mean blend by tile-crowding (topLod - 3.2) so *238c Disc (lod ~ 3.8..5.6 < 6.8) stays 100% pure 3-ink`);
    assert.ok(!src.includes('smoothstep(2.2, 5.0, lod)'), `${name} never blends to domain mean at non-crowded lod 2.2..5.0`);
    assert.ok(src.includes('crowdFade = 1.0 - smoothstep(4.2, 6.2, lod)'), `${name} zeroes relief normal/specular gain at horizon crowding`);
  }

  // 2. *3. rapid spin circular-arc fallback, bloom NaN guard, and extreme sweep clamp
  assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('uRosette.x > 0.0') && FLUID_SHADERS.DISPLAY_E_FS.includes('clamp(dAng * tFrac, -1.35, 1.35)'),
    'DISPLAY_E_FS rotates rosette shutter fallback taps along circular arcs instead of linear chords');
  {
    // (the bloom pass, made on the stand-in, hands it its shaders at once: the one that picks out the bright part of the
    // picture divides by its alpha, and turns a pixel whose alpha is no number, or nearly none, into none)
    const benv = createMockWebGL2Env({ fboFloatComplete: true });
    try {
      const staged = [], shaderSource = benv.gl.shaderSource.bind(benv.gl);
      benv.gl.shaderSource = (sh, src) => { staged.push(String(src)); return shaderSource(sh, src); };
      createFluidBloomPass(benv.gl);
      const prefilter = staged.filter((x) => /uniform\s+float\s+uThreshold\s*;/.test(x));
      assert.ok(prefilter.length === 1 && /if\s*\(\s*!\s*\(\s*a\s*>\s*1e-4\s*\)\s*\)/.test(prefilter[0]), 'bloom shaders use NaN-safe !(a > 1e-4) alpha guard');
    } finally {
      benv.restore();
    }
  }

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const shaderSrc = new Map();
  const srcByProg = new Map();
  let curTag = '';
  let lastTaps = 0;
  let clearCalls = 0;
  const tapWrites = [];
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProgram = env.gl.useProgram.bind(env.gl);
  const origUniform1i = env.gl.uniform1i.bind(env.gl);
  const origUniform4fv = env.gl.uniform4fv.bind(env.gl);
  const origClear = env.gl.clear.bind(env.gl);

  env.gl.shaderSource = (s, src) => { shaderSrc.set(s, String(src)); return origShaderSource(s, src); };
  env.gl.attachShader = (p, s) => {
    if ((shaderSrc.get(s) || '').includes('uPureTrans')) srcByProg.set(p, 'FLOW_PLANE_FAST_FS');
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => { curTag = srcByProg.get(p) || ''; return origUseProgram(p); };
  env.gl.uniform1i = (loc, v) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTaps') lastTaps = v;
    return origUniform1i(loc, v);
  };
  env.gl.uniform4fv = (loc, arr) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTapsMat') {
      tapWrites.push({ taps: lastTaps, slice: Array.from(arr) });
    }
    return origUniform4fv(loc, arr);
  };
  env.gl.clear = (mask) => { clearCalls++; return origClear(mask); };

  try {
    globalThis.screen = { width: 1280, height: 800 };
    globalThis.window = { innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true, 'fluid.bloom': false });

    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('*3.'))), { preserve: false, burst: false });

    // Extreme single-frame angular spin (2.8 rad ~ 160 deg) must clamp angular sweep <= 1.85 rad and clear rosette backdrop
    const th = 2.8;
    const c = Math.cos(th), s = Math.sin(th);
    clearCalls = 0;
    assert.equal(f.render({
      W: 800, H: 620, dpr: 2, chart: 'plane', subtype: 'rosette', scaleE: 98,
      picToDom: { kind: 'E', Vi: [c, -s, 0, s, c, 0, 0, 0, 1] },
      before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
      open: 1.0, taps: 8, tier: 0, gpuClass: 'desktop_high',
    }), true);
    assert.ok(clearCalls >= 1, 'rosette render without bloom still clears transparent exterior');
    assert.ok(tapWrites.length >= 2, 'ran 2-pass shutter on extreme *3. spin');
    for (const w of tapWrites) {
      for (let j = 0; j < w.taps; j++) {
        const ang = Math.abs(Math.atan2(w.slice[j * 4 + 1], w.slice[j * 4]));
        assert.ok(Number.isFinite(ang) && ang <= 1.86, `tap ${j} rotation angle ${ang} clamped <= 1.85 rad`);
      }
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('R2 fixes: continuous drag advection, 333333 child cap, *432 iPad sphere zoom budget, 6• spin, 2*∞ frieze latMode=1, 4*3 pen scale, and *|*|* Klein geodesics', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const shaderSrc = new Map();
  const srcByProg = new Map();
  let curTag = '';
  const drawsByTag = new Map();
  const lastPlaneRect = [];
  const lastPlaneLatE = [];
  const lastPlaneTaps = [];
  const tapWrites = [];
  const dyeOnlyUniforms = [];
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProgram = env.gl.useProgram.bind(env.gl);
  const origDrawArrays = env.gl.drawArrays.bind(env.gl);
  const origUniform1i = env.gl.uniform1i.bind(env.gl);
  const origUniform4f = env.gl.uniform4f.bind(env.gl);
  const origUniform4fv = env.gl.uniform4fv.bind(env.gl);
  const HYP_SRCS = new Set(Object.values(HYP_ZOOM_SHADERS));

  let curPlaneTaps = 0;
  env.gl.shaderSource = (s, src) => {
    const str = String(src);
    shaderSrc.set(s, str);
    if (HYP_SRCS.has(str)) s.__r2Tag = 'HYP';
    else if (str.includes('uPureTrans')) s.__r2Tag = 'FLOW_PLANE_FAST_FS';
    else if (str.includes('uDyeOnly') && (str.includes('uPicToDom') || str.includes('uDisplayUv'))) s.__r2Tag = 'DISPLAY_H';
    else if (str.includes('uPressure') && str.includes('uDivergence')) s.__r2Tag = 'PRESSURE_FS';
    return origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s && s.__r2Tag) srcByProg.set(p, s.__r2Tag);
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => { curTag = srcByProg.get(p) || ''; return origUseProgram(p); };
  env.gl.drawArrays = (mode, first, count) => {
    if (curTag) drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1);
    return origDrawArrays(mode, first, count);
  };
  env.gl.uniform1i = (loc, v) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTaps') {
      curPlaneTaps = v;
      lastPlaneTaps.push(v);
    }
    if (curTag === 'DISPLAY_H' && loc && loc.name === 'uDyeOnly') dyeOnlyUniforms.push(v);
    return origUniform1i(loc, v);
  };
  env.gl.uniform4f = (loc, a, b, c, d) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uRect') lastPlaneRect.push([a, b, c, d]);
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uLatE') lastPlaneLatE.push([a, b, c, d]);
    return origUniform4f(loc, a, b, c, d);
  };
  env.gl.uniform4fv = (loc, arr) => {
    if (curTag === 'FLOW_PLANE_FAST_FS' && loc && loc.name === 'uTapsMat') {
      tapWrites.push({ taps: curPlaneTaps, slice: Array.from(arr) });
    }
    return origUniform4fv(loc, arr);
  };

  try {
    // 1. Issue 1: tablet_high & desktop_high Tier 0 keep continuous drag advection (no swipeSurrogate freeze)
    const origGetExt = env.gl.getExtension.bind(env.gl);
    const origGetParam = env.gl.getParameter ? env.gl.getParameter.bind(env.gl) : () => 0;
    const mockRenderer = 'Apple GPU';
    env.gl.MAX_TEXTURE_SIZE = 0x0d33;
    env.gl.getExtension = (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : origGetExt(name));
    env.gl.getParameter = (pname) => (pname === 0x9246 ? mockRenderer : (pname === 0x0d33 ? 16384 : origGetParam(pname)));
    globalThis.screen = { width: 1180, height: 740 };
    globalThis.window = { innerWidth: 1180, innerHeight: 740, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.hypZoom': true, 'fluid.euclidZoom': true, 'fluid.sphereZoom': true, 'fluid.swipeSurrogate': true, 'fluid.motionSurrogate': true, 'fluid.fastShutter': true });

    const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' });
    fTab.setVisible(true);
    const m642 = makeModel(parseSignature('*642'));
    const d642 = buildFluidDomain(m642);
    fTab.setDomain(d642, { preserve: false, burst: false });
    const M642 = picToDomMatrix(m642, d642);
    // Warm up zoomed hypZoomGL, then drag rapidly with movingTouch=true (at 3 times, until Sun 27 Dec 2026: there the piece's own ink is the finer)
    for (let i = 0; i < 30; i++) {
      fTab.render({ W: 1180, H: 740, dpr: 2, chart: 'disc', zoom: 7.0, picToDom: M642, playing: true, tier: 0, gpuClass: 'tablet_high' });
      fTab.step(1 / 60, { playing: true, tier: 0, gpuClass: 'tablet_high' });
    }
    assert.equal(fTab.stats().hypZoomActive, true, '*642 tablet_high activates hypZoomGL at zoom=7');
    const rounds = countRounds(env.gl);
    drawsByTag.clear();
    const beforeSurr = fTab.stats().swipeSurrogateFrames;
    for (let i = 0; i < 6; i++) {
      fTab.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [2, 0] }], color: [0.2, 0.8, 1], radius: 0.05 });
      fTab.step(1 / 60, { movingTouch: true, swipeFast: true, motionAlpha: 0.85, px60: 22, tier: 0, gpuClass: 'tablet_high' });
      assert.equal(fTab.stats().swipeSurrogateActive, false, `tablet_high Tier 0 drag frame ${i} never stalls in swipeSurrogate`);
    }
    assert.equal(fTab.stats().swipeSurrogateFrames, beforeSurr, 'tablet_high Tier 0 emits 0 swipeSurrogate frames on drag');
    const pressed = rounds(); assert.ok(pressed >= 24, `parent 2D pressure runs continuously across all 6 drag frames (got ${pressed})`);
    assert.ok((drawsByTag.get('HYP') || 0) >= 24, 'active hypZoomGL child keeps stepping continuously during tablet drag');

    // 2. Issue 3: *432 zoomed on tablet_high iPad caps sphereZoomGL to 768 dye / 144 sim and drops parent cubemap to 1024
    const m432 = makeModel(parseSignature('*432'));
    const d432 = buildFluidDomain(m432);
    fTab.setDomain(d432, { preserve: false, burst: false });
    const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    fTab.render({ W: 1180, H: 740, dpr: 2, chart: 'globe', zoom: 1.0, picToDom: { kind: 'S', view: I3 }, tier: 0, gpuClass: 'tablet_high' });
    assert.equal(fTab.getFidelityMetrics().dyeRes, 1536, 'unzoomed 1x *432 tablet_high keeps full 1536 (768/face) cubemap');
    for (let i = 0; i < 36; i++) {
      fTab.render({ W: 1180, H: 740, dpr: 2, chart: 'globe', zoom: 2.82, picToDom: { kind: 'S', view: I3 }, playing: true, tier: 0, gpuClass: 'tablet_high' });
      fTab.step(1 / 60, { playing: true, tier: 0, gpuClass: 'tablet_high' });
    }
    assert.equal(fTab.stats().sphereZoomActive, true, 'zoomed *432 tablet_high activates sphereZoomGL');
    const gm432 = fTab.getGpuMetrics();
    assert.ok(gm432.childRes > 0 && gm432.childRes <= 768, `tablet_high sphereZoomGL childRes capped <= 768 (got ${gm432.childRes})`);
    assert.ok(fTab.getFidelityMetrics().dyeRes <= 1024, `tablet_high parent cubemap drops to <= 1024 while covered by sphereZoomGL (got ${fTab.getFidelityMetrics().dyeRes})`);

    // 3. Issue 4: 6• rosette spin on iPad touch stays on zoomChildOn (no rotation dropout), uses unified 1.85 rad sweep without 4x5 ghosting
    const m6dot = makeModel(parseSignature('6•'));
    const d6dot = buildFluidDomain(m6dot);
    fTab.setDomain(d6dot, { preserve: false, burst: false });
    const idE = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    for (let i = 0; i < 30; i++) {
      fTab.render({ W: 1180, H: 740, dpr: 2, chart: 'plane', subtype: 'rosette', zoom: 2.0, scaleE: 320, picToDom: idE, playing: true, tier: 0, gpuClass: 'tablet_high' });
      fTab.step(1 / 60, { playing: true, tier: 0, gpuClass: 'tablet_high' });
    }
    assert.equal(fTab.stats().zoomActive, true, '6• initializes zoomGL at rest');
    const thSpin = 1.2;
    const cS = Math.cos(thSpin), sS = Math.sin(thSpin);
    tapWrites.length = 0;
    lastPlaneTaps.length = 0;
    fTab.render({
      W: 1180, H: 740, dpr: 2, chart: 'plane', subtype: 'rosette', zoom: 2.0, scaleE: 320,
      picToDom: { kind: 'E', Vi: [cS, -sS, 0, sS, cS, 0, 0, 0, 1] },
      before: idE, open: 1.0, taps: 8, movingTouch: true, motionAlpha: 0.75, tier: 0, gpuClass: 'tablet_high',
    });
    assert.equal(fTab.getFidelityMetrics().childActive, true, '6• spin keeps zoomGL childActive=true without rotation-angle dropout');
    assert.ok(tapWrites.length >= 2, '6• spin ran 2-pass FLOW_PLANE_FAST_FS shutter');
    for (const w of tapWrites) {
      for (let j = 0; j < w.taps; j++) {
        const ang = Math.abs(Math.atan2(w.slice[j * 4 + 1], w.slice[j * 4]));
        assert.ok(ang <= 1.86, `6• tap ${j} rotation angle ${ang.toFixed(3)} bounded <= 1.85 rad`);
      }
    }
    const lastTwoTaps = lastPlaneTaps.slice(-2);
    assert.ok(lastTwoTaps[0] * lastTwoTaps[1] >= 25, `6• touch spin avoids 4x5 ghosting (effective taps=${lastTwoTaps[0] * lastTwoTaps[1]})`);

    // 4. Issue 2 + Issue 5 + Issue 7 on desktop_high
    globalThis.screen = { width: 1728, height: 1117 };
    globalThis.window = { innerWidth: 1440, innerHeight: 900, matchMedia: () => ({ matches: false }) };
    const fDesk = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fDesk.setVisible(true);

    // Issue 2: 333333 (18 walls) at zoom=1 stays off hypZoomGL (no thrash), and at zoom=2.5 caps childRes <= 1280
    const m36 = makeModel(parseSignature('333333'));
    const d36 = buildFluidDomain(m36);
    fDesk.setDomain(d36, { preserve: false, burst: false });
    const M36 = picToDomMatrix(m36, d36);
    for (let i = 0; i < 20; i++) {
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: M36, playing: true, tier: 0, gpuClass: 'desktop_high' });
      fDesk.step(1 / 60, { playing: true, tier: 0, gpuClass: 'desktop_high' });
    }
    assert.equal(fDesk.stats().hypZoomActive, false, '333333 at zoom=1 stays on 1024 parent without thrashing hypZoomGL');
    for (let i = 0; i < 25; i++) {
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'disc', zoom: 2.5, picToDom: M36, playing: true, tier: 0, gpuClass: 'desktop_high' });
      fDesk.step(1 / 60, { playing: true, tier: 0, gpuClass: 'desktop_high' });
    }
    assert.equal(fDesk.stats().hypZoomActive, true, '333333 at zoom=2.5 activates hypZoomGL');
    assert.ok(fDesk.getGpuMetrics().childRes <= 1280, `333333 high-wall hypZoomGL caps childRes <= 1280 (got ${fDesk.getGpuMetrics().childRes})`);

    // Issue 5: 2*∞ frieze horizontal scroll uses latMode=1 (1D horizontal wrap only; no vertical wrap vector e2)
    const mFrieze = makeModel(parseSignature('2*∞'));
    const dFrieze = buildFluidDomain(mFrieze);
    fDesk.setDomain(dFrieze, { preserve: false, burst: false });
    lastPlaneRect.length = 0;
    lastPlaneLatE.length = 0;
    fDesk.render({
      W: 1280, H: 800, dpr: 2, chart: 'plane', subtype: 'frieze', scaleE: 140,
      picToDom: { kind: 'E', Vi: [1, 0, 0.35, 0, 1, 0, 0, 0, 1] },
      before: { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
      open: 1.0, taps: 8, tier: 0, gpuClass: 'desktop_high',
    });
    assert.ok(lastPlaneRect.length >= 2, '2*∞ frieze horizontal scroll ran 2-pass FLOW_PLANE_FAST_FS');
    for (const r of lastPlaneRect) assert.equal(r[3], 1, '2*∞ frieze passes latMode=1 (1D horizontal wrap only, never 2D vertical wrap)');
    for (const le of lastPlaneLatE) {
      assert.equal(le[2], 0, '2*∞ frieze omits vertical lattice vector e2.x');
      assert.equal(le[3], 0, '2*∞ frieze omits vertical lattice vector e2.y');
    }
    assert.ok(FLUID_SHADERS.DISPLAY_E_FS.includes('edgeMask = smoothstep(pxFade, -0.5 * pxFade, abs(xj.y) - uStripHalf)'),
      'DISPLAY_E_FS fallback frieze shutter fades out-of-strip taps cleanly');

    // Issue 7: SHADE_FLUID_GLSL gates dFdx/dFdy bevel/specular off when uDyeOnly!=0; *|*|* Klein Geodesics
    // stays on smooth 1x parent (deferDyeOnlyDiscH) and activates lightweight dyeOnly hypZoomGL when zoomed
    assert.ok(FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('uniform int uDyeOnly;') && FLUID_SHADERS.DISPLAY_H_FAST_FS.includes('reliefOn = uDyeOnly != 0 ? 0.0 : 1.0'),
      'SHADE_FLUID_GLSL disables coarse 2x2-quad dFdx/dFdy relief/specular when uDyeOnly!=0');
    const mFunnel = makeModel(parseSignature('*|*|*'));
    const dFunnel = buildFluidDomain(mFunnel);
    fDesk.setDomain(dFunnel, { preserve: false, burst: false, chart: 'klein' });
    const MFunnel = picToDomMatrix(mFunnel, dFunnel);
    dyeOnlyUniforms.length = 0;
    for (let i = 0; i < 20; i++) {
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 1.0, picToDom: MFunnel, dyeOnly: true, playing: true, tier: 0, gpuClass: 'desktop_high' });
      fDesk.step(1 / 60, { dyeOnly: true, playing: true, tier: 0, gpuClass: 'desktop_high' });
    }
    assert.ok(dyeOnlyUniforms.length > 0 && dyeOnlyUniforms.every((v) => v === 1), 'Geodesics (dyeOnly=true) binds uDyeOnly=1 on DISPLAY_H');
    assert.equal(fDesk.stats().hypZoomActive, false, '*|*|* Klein Geodesics stays on smooth 60 fps parent at zoom=1 (deferDyeOnlyDiscH)');
    for (let i = 0; i < 20; i++) {
      fDesk.render({ W: 1280, H: 800, dpr: 2, chart: 'klein', zoom: 2.0, picToDom: MFunnel, dyeOnly: true, playing: true, tier: 0, gpuClass: 'desktop_high' });
      fDesk.step(1 / 60, { dyeOnly: true, playing: true, tier: 0, gpuClass: 'desktop_high' });
    }
    assert.equal(fDesk.stats().hypZoomActive, true, '*|*|* Klein Geodesics activates lightweight dyeOnly hypZoomGL when zoomed (zoom=2)');
    assert.ok(fDesk.getFidelityMetrics().worstPpt < 2.0, `*|*|* Klein Geodesics zoomed worstPpt=${fDesk.getFidelityMetrics().worstPpt} is sharp (< 2.0)`);

    // Issue 6: 4*3 Jets pen stroke scales proportionally to screen pixel size instead of 1.8 px hairline
    const d4s3 = buildFluidDomain(makeModel(parseSignature('4*3')));
    const r4s3Z1 = viewSplatRadius(d4s3, [0, 0, 1], { targetPx: 14, scaleAt: () => 211.5, radiusScale: 0.7 });
    const r4s3Z2 = viewSplatRadius(d4s3, [0, 0, 1], { targetPx: 14, scaleAt: () => 423.0, radiusScale: 0.7 });
    const r4s3Z4 = viewSplatRadius(d4s3, [0, 0, 1], { targetPx: 14, scaleAt: () => 846.0, radiusScale: 0.7 });
    assert.ok(r4s3Z1 * 211.5 >= 9.0, `4*3 Jets pen at z=1 stays clearly visible (${(r4s3Z1 * 211.5).toFixed(2)} CSS px >= 9.0 px, not 1.8 px hairline)`);
    assert.ok(Math.abs(r4s3Z1 * 211.5 - r4s3Z2 * 423.0) < 0.05 && Math.abs(r4s3Z2 * 423.0 - r4s3Z4 * 846.0) < 0.05,
      '4*3 Jets pen radius scales proportionally to screen pixel size across zoom 1x..4x');
    const r4s3FarOut = viewSplatRadius(d4s3, [0, 0, 1], { targetPx: 20, scaleAt: () => 20, radiusScale: 0.7 });
    assert.ok(r4s3FarOut <= 0.07, `4*3 pen retains safety upper cap when zoomed far out (${r4s3FarOut})`);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('mobile_low skips bloom/sparks compiles, pools shut/uvCache/grid FBOs across resizes, and defers cold child zoom during activeMovingTouch play drags', () => {
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const env = createMockWebGL2Env();
  let texCreates = 0;
  let texDeletes = 0;
  const drawsByTag = new Map();
  const progTags = new Map();
  const origCreateTex = env.gl.createTexture;
  const origDeleteTex = env.gl.deleteTexture;
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProg = env.gl.useProgram.bind(env.gl);
  const origDrawArrays = env.gl.drawArrays.bind(env.gl);
  let curTag = 'unknown';
  env.gl.createTexture = () => { texCreates++; return origCreateTex(); };
  env.gl.deleteTexture = (t) => { texDeletes++; origDeleteTex(t); };
  env.gl.shaderSource = (s, src) => {
    for (const [k, v] of Object.entries(FLUID_SHADERS)) if (v === wholeText(src)) s._tag = k;
    return origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s._tag) progTags.set(p, s._tag);
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => { curTag = progTags.get(p) || 'unknown'; origUseProg(p); };
  env.gl.drawArrays = (...a) => { drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1); origDrawArrays(...a); };

  try {
    globalThis.screen = { width: 412, height: 915 };
    globalThis.window = { innerWidth: 412, innerHeight: 915, matchMedia: () => ({ matches: true }) };
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.bloom': true, 'fluid.hypZoom': true, 'fluid.fastShutter': true });

    const fLow = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_low' });
    fLow.setVisible(true);
    const m42 = makeModel(parseSignature('4*2'));
    const d42 = buildFluidDomain(m42);
    fLow.setDomain(d42, { preserve: false, burst: false });
    const Me = picToDomMatrix(m42, d42);

    // mobile_low compiles <= 19 shaders (skips bloom + sparks) and runs 3 pressure iters at Tier 2
    // (18 until Wed 23 Dec 2026: the ink's folding is one of the first picture's since)
    assert.ok(env.events.programsCompiled <= 19, `mobile_low skips bloom/sparks compiles (got ${env.events.programsCompiled})`);
    fLow.burst();
    const rounds = countRounds(env.gl);
    fLow.step(1 / 60, { tier: 2, gpuClass: 'mobile_low' });
    assert.equal(rounds(), 3, 'mobile_low Tier 2 runs 3 pressure iterations');

    // Warm two viewport sizes (807x1797 <-> 843x843), then flip repeatedly with 0 FBO alloc/delete churn
    setKnob('fluid.displayFilter', 'bilinear');
    fLow.render({ W: 403, H: 898, dpr: 2, chart: 'plane', picToDom: Me, tier: 2, gpuClass: 'mobile_low' });
    fLow.render({ W: 403, H: 898, dpr: 2, chart: 'plane', picToDom: Me, tier: 2, gpuClass: 'mobile_low' });
    assert.equal(fLow.getFidelityMetrics().bloomLevels, 0, 'mobile_low Tier 2 uses bloomLevels=0');
    assert.equal(fLow.stats().dyeRes, 256, 'mobile_low Tier 2 drops 4*2 dyeRes to 256');
    fLow.render({ W: 421, H: 421, dpr: 2, chart: 'plane', picToDom: Me, tier: 2, gpuClass: 'mobile_low' });
    fLow.render({ W: 421, H: 421, dpr: 2, chart: 'plane', picToDom: Me, tier: 2, gpuClass: 'mobile_low' });
    const createsBeforeFlip = texCreates;
    const deletesBeforeFlip = texDeletes;
    for (let k = 0; k < 4; k++) {
      fLow.render({ W: 403, H: 898, dpr: 2, chart: 'plane', picToDom: Me, before: Me, open: 1.5, taps: 4, movingTouch: true, tier: 2, gpuClass: 'mobile_low' });
      fLow.render({ W: 421, H: 421, dpr: 2, chart: 'plane', picToDom: Me, before: Me, open: 1.5, taps: 4, movingTouch: true, tier: 2, gpuClass: 'mobile_low' });
    }
    assert.equal(texCreates, createsBeforeFlip, 'shutFboPool/uvCachePool prevent FBO reallocs across size flips');
    assert.equal(texDeletes, deletesBeforeFlip, 'shutFboPool/uvCachePool prevent FBO deletes across size flips');

    // 3333 disc cold drag with playing:true + movingTouch:true defers cold hypZoomGL shader compiles mid-drag
    const fMid = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    fMid.setVisible(true);
    const m33 = makeModel(parseSignature('3333'));
    const d33 = buildFluidDomain(m33);
    fMid.setDomain(d33, { preserve: false, burst: false });
    const Mh = picToDomMatrix(m33, d33);
    fMid.render({ W: 412, H: 915, dpr: 2, chart: 'disc', zoom: 1.0, picToDom: Mh, movingTouch: false, tier: 0 });
    const progsBeforeDrag = env.events.programsCompiled;
    for (let i = 0; i < 6; i++) {
      fMid.render({ W: 412, H: 915, dpr: 2, chart: 'disc', zoom: 3.5, picToDom: Mh, before: Mh, open: 2.0, taps: 4, playing: true, movingTouch: true, motionAlpha: 0.7, tier: 0 });
    }
    assert.equal(fMid.stats().hypZoomActive, false, 'cold hypZoomGL stays deferred while movingTouch:true even when playing:true');
    assert.equal(env.events.programsCompiled, progsBeforeDrag, '0 cold child shaders compiled mid-drag');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('Round 2 Jets core: PowerVR D-Series area/features, 60 Hz sphere zoom play, holdGL FBO pooling, 3333 UHP scroll gating, and high-FBO bounds', () => {
  const prevWin = globalThis.window;
  const prevScreen = globalThis.screen;
  const env = createMockWebGL2Env();
  let fboCreates = 0;
  let fboDeletes = 0;
  let rendererStr = 'ANGLE (Apple, Apple M4 Max, OpenGL ES 3.0)';
  const origGetParam = typeof env.gl.getParameter === 'function' ? env.gl.getParameter.bind(env.gl) : (() => 0);
  const origCreateFbo = env.gl.createFramebuffer.bind(env.gl);
  const origDeleteFbo = env.gl.deleteFramebuffer.bind(env.gl);
  const origShaderSource = env.gl.shaderSource.bind(env.gl);
  const origAttachShader = env.gl.attachShader.bind(env.gl);
  const origUseProg = env.gl.useProgram.bind(env.gl);
  const origDrawArrays = env.gl.drawArrays.bind(env.gl);
  const progTags = new Map();
  const drawsByTag = new Map();
  let curTag = 'unknown';

  env.gl.RENDERER = 0x1f01;
  env.gl.MAX_TEXTURE_SIZE = 0x0d33;
  env.gl.getExtension = (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : {});
  env.gl.getParameter = (p) => (p === 0x9246 || p === 0x1f01 ? rendererStr : p === 0x0d33 ? 16384 : origGetParam(p));
  env.gl.createFramebuffer = () => { fboCreates++; return origCreateFbo(); };
  env.gl.deleteFramebuffer = (f) => { fboDeletes++; origDeleteFbo(f); };
  env.gl.shaderSource = (s, src) => {
    for (const [k, v] of Object.entries(FLUID_SHADERS)) if (v === wholeText(src)) s._tag = k;
    if (!s._tag && typeof src === 'string' && src.includes('uHypChildDye') === false && src.includes('foldHypDomain')) s._tag = 'HYP';
    return origShaderSource(s, src);
  };
  env.gl.attachShader = (p, s) => {
    if (s._tag) progTags.set(p, s._tag);
    return origAttachShader(p, s);
  };
  env.gl.useProgram = (p) => { curTag = progTags.get(p) || 'unknown'; origUseProg(p); };
  env.gl.drawArrays = (...a) => { drawsByTag.set(curTag, (drawsByTag.get(curTag) || 0) + 1); origDrawArrays(...a); };

  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.bloom': true, 'fluid.hypZoom': true, 'fluid.fastShutter': true });

    // 1. PowerVR D-Series render area cap (0.60e6) vs generic mobile_mid (1.45e6), catmull, bloom=1, sparks, dyeRes=256 on 2222
    assert.equal(resolveMaxRenderArea('mobile_mid', 1, { renderer: 'ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR D-Series DXT-48-1536))' }), 0.60e6);
    assert.equal(resolveMaxRenderArea('mobile_mid', 1), 1.45e6);

    rendererStr = 'ANGLE (Google Inc. (Imagination Technologies), ANGLE (Imagination Technologies Vulkan 1.4.317 (PowerVR D-Series DXT-48-1536)))';
    globalThis.screen = { width: 443, height: 771 };
    globalThis.window = { innerWidth: 443, innerHeight: 771, matchMedia: () => ({ matches: true }) };
    const fPxl = createFluidGL(env.overlayCanvas, { isPhone: true, isTouch: true, renderer: rendererStr });
    fPxl.setVisible(true);
    const m2222 = makeModel(parseSignature('2222'));
    const d2222 = buildFluidDomain(m2222);
    fPxl.setDomain(d2222, { preserve: false, burst: false });
    const mE = picToDomMatrix(m2222, d2222), rounds = countRounds(env.gl);
    for (let i = 0; i < 4; i++) {
      fPxl.step(1 / 60, { tier: 1, playing: true });
      fPxl.render({ W: 443, H: 771, dpr: 2.44, chart: 'plane', zoom: 1, picToDom: mE, tier: 1, playing: true });
    }
    const cw = env.createdCanvas.width;
    const ch = env.createdCanvas.height;
    assert.ok(cw * ch <= 610000, `PowerVR D-Series caps canvas area <= 0.60M px (got ${cw}x${ch}=${cw * ch})`);
    assert.equal(fPxl.stats().dyeRes, 256, 'PowerVR D-Series caps 2222 plane dyeRes at 256');
    assert.ok(rounds() >= 4 * 5, 'PowerVR D-Series preserves >= 5 pressureIters/step');
    assert.ok(env.events.programsCompiled > 18, 'PowerVR D-Series keeps bloom & sparks programs compiled');

    // 2. Sphere Zoom Play runs child at 60 Hz unless gpuHot
    rendererStr = 'ANGLE (Apple, Apple M4 Max, OpenGL ES 3.0)';
    globalThis.screen = { width: 1280, height: 960 };
    globalThis.window = { innerWidth: 1280, innerHeight: 960, matchMedia: () => ({ matches: false }) };
    const fSph = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fSph.setVisible(true);
    const m2s2 = makeModel(parseSignature('2s2'));
    const d2s2 = buildFluidDomain(m2s2);
    fSph.setDomain(d2s2, { preserve: false, burst: false });
    const mSph = { kind: 'S', view: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    for (let i = 0; i < 6; i++) {
      fSph.render({ W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 3.0, picToDom: mSph, playing: true, tier: 0, gpuClass: 'desktop_high' });
      fSph.step(1 / 60, { playing: true, tier: 0, gpuClass: 'desktop_high' });
    }
    assert.equal(fSph.stats().sphereZoomActive, true, '2s2 zoomed activates sphereZoomGL');
    const draws0 = env.events.drawArraysCalls;
    const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    for (let i = 0; i < 6; i++) {
      fSph.step(1 / 60, { playing: true, tier: 0, gpuClass: 'desktop_high', stepClock });
    }
    assert.equal(stepClock.childSteps, 6);
    assert.equal(Math.round(stepClock.childMs), 100);
    assert.equal(stepClock.steps, 6);
    const perPlayStep = (env.events.drawArraysCalls - draws0) / 6;
    assert.ok(perPlayStep >= 18, `sphere zoom Play steps both parent & child at 60 Hz (got ${perPlayStep} draws/step)`);

    // Without Play as well, and with a window that makes eddies of its own.
    for (const gpuClass of ['desktop_high', 'tablet_high']) {
      for (const multiscale of [false, true]) {
        fSph.setTuning({ multiscale });
        // (a window of finer ink that is told another scale is made anew, by the next picture: since Wed 23 Dec 2026 it has only the
        //  programs that its scale draws with. Twenty frames open it whole)
        for (let i = 0; i < 20; i++) {
          fSph.render({ W: 1280, H: 960, dpr: 2, chart: 'globe', zoom: 3.0, picToDom: mSph, playing: true, tier: 0, gpuClass: 'desktop_high' });
          fSph.step(1 / 60, { playing: true, tier: 0, gpuClass: 'desktop_high' });
        }
        const c = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
        for (let i = 0; i < 12; i++) fSph.step(1 / 60, { tier: 0, gpuClass, stepClock: c });
        assert.deepEqual([c.steps, c.childSteps, Math.round(c.ms), Math.round(c.childMs)], [12, 12, 200, 200], gpuClass + ' multiscale=' + multiscale);
      }
    }

    // 3. createHoldGL & createSphereHoldGL FBO pooling avoids reallocs across SIM_RES flips & slot changes
    let holdAllocs = 0;
    let holdDeletes = 0;
    const holdGl = {
      ...env.gl,
      createFramebuffer: () => { holdAllocs++; return {}; },
      deleteFramebuffer: () => { holdDeletes++; },
    };
    const hold = createHoldGL({
      gl: holdGl,
      program: () => ({ prog: {}, u: new Proxy({}, { get: (_, k) => k }) }),
      createFbo: (w) => { holdAllocs++; return { fbo: { w }, tex: {}, attach: () => 0 }; },
    });
    const velFbo = { read: { attach: () => 0 }, write: { fbo: {} }, swap: () => {} };
    const ctx160 = { ...ONE_SQUARE, SIM_RES: 160, velFmt: { internal: 1, format: 2, type: 3 }, lutFmt: { internal: 1, format: 2, type: 3 }, velFbo, inradiusCosh: 1.2, domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), blit: () => {} };
    const ctx192 = { ...ctx160, SIM_RES: 192 };
    const hE = { kind: 'E', key: 'k1', part: 2, list: [{ parts: 1, M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }] };
    hold.setClock(0); hold.step(ctx160, 1 / 60, hE);
    const after160 = holdAllocs;
    hold.setClock(0.1); hold.step(ctx192, 1 / 60, hE);
    const after192 = holdAllocs;
    hold.setClock(0.2); hold.step(ctx160, 1 / 60, hE);
    assert.equal(holdAllocs, after192, 'switching back to cached SIM_RES=160 allocates 0 new hold FBOs');
    hold.setClock(0.3); hold.step(ctx160, 1 / 60, { ...hE, key: 'k2', part: 1 });
    assert.equal(holdAllocs, after192, 'shrinking slots on cached SIM_RES allocates 0 new hold FBOs');
    hold.dispose();
    assert.equal(holdDeletes, after192, 'hold.dispose frees all pooled hold FBOs');
    assert.ok(after160 > 0);

    let cubeAllocs = 0;
    let cubeDeletes = 0;
    const sHold = createSphereHoldGL({
      gl: env.gl,
      compile: () => ({ prog: {}, u: new Proxy({}, { get: (_, k) => k }) }),
      createCube: (res) => { cubeAllocs++; return { res, attach: () => 0 }; },
      deleteCube: () => { cubeDeletes++; },
      blitCube: () => {},
    });
    const velCube = { read: { attach: () => 0 }, write: {}, swap: () => {} };
    const fmtS = { internal: 1, format: 2, type: 3 };
    const hS1 = { kind: 'S', key: 's1', part: 2, list: [{ parts: 1, G: [1, 0, 0, 0, 1, 0, 0, 0, 1] }] };
    sHold.setClock(0); sHold.step({ hold: hS1, dt: 1 / 60, velCube, simRes: 96, fmt: fmtS, mrtW: 6 });
    const cubesInit = cubeAllocs;
    sHold.setClock(0.1); sHold.step({ hold: { ...hS1, key: 's2', part: 1 }, dt: 1 / 60, velCube, simRes: 96, fmt: fmtS, mrtW: 6 });
    assert.equal(cubeAllocs, cubesInit, 'createSphereHoldGL reuses pooled cubemaps across slot count changes');
    sHold.dispose();
    assert.equal(cubeDeletes, cubesInit);

    // 4. i* frieze plane desktop_high stays <= 26 FBO passes
    const fFrieze = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_high' });
    fFrieze.setVisible(true);
    const mi = makeModel(parseSignature('i*'));
    const di = buildFluidDomain(mi);
    fFrieze.setDomain(di, { preserve: false, burst: false });
    const mFrieze = picToDomMatrix(mi, di);
    for (let i = 0; i < 4; i++) {
      fFrieze.step(1 / 60, { tier: 0, gpuClass: 'desktop_high', playing: true });
      fFrieze.render({ W: 798, H: 615, dpr: 2, chart: 'plane', zoom: 1, picToDom: mFrieze, tier: 0, gpuClass: 'desktop_high', playing: true });
    }
    assert.ok(fFrieze.getGpuMetrics().fboPasses <= 26, `i* plane desktop_high <= 26 FBO passes (got ${fFrieze.getGpuMetrics().fboPasses})`);

    // 5. tablet_high 3333 UHP scroll (2-level anti-flicker tablet bloom + 60 Hz zoomed child) <= 26 FBO passes, and 22*i/iff/of capped cleanly
    globalThis.screen = { width: 1376, height: 1000 };
    globalThis.window = { innerWidth: 1376, innerHeight: 1000, matchMedia: () => ({ matches: true }) };
    const fTab = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    fTab.setVisible(true);
    const m33 = makeModel(parseSignature('3333'));
    const d33 = buildFluidDomain(m33);
    fTab.setDomain(d33, { preserve: false, burst: false });
    const m33H = picToDomMatrix(m33, d33);
    for (let i = 0; i < 24; i++) {
      fTab.render({ W: 1376, H: 1000, dpr: 2, chart: 'uhp', zoom: 1.5, Rpx: 480, picToDom: m33H, tier: 0, gpuClass: 'tablet_high', playing: true });
      fTab.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true });
    }
    assert.equal(fTab.stats().hypZoomActive, true, '3333 UHP tablet_high activates hypZoomGL at zoom=1.5');
    assert.ok(fTab.getGpuMetrics().childRes <= 768, `tablet_high hypZoomGL childRes capped <= 768 (got ${fTab.getGpuMetrics().childRes})`);
    let maxScrollPasses = 0;
    for (let i = 0; i < 6; i++) {
      const b0 = env.events.drawArraysCalls;
      fTab.render({ W: 1376, H: 1000, dpr: 2, chart: 'uhp', zoom: 1.5, Rpx: 480, picToDom: m33H, before: m33H, open: 1.0, taps: 8, tier: 1, gpuClass: 'tablet_high', movingTouch: true, motionAlpha: 0.7 });
      fTab.step(1 / 60, { tier: 1, gpuClass: 'tablet_high', movingTouch: true, swipeFast: true, motionAlpha: 0.7 });
      maxScrollPasses = Math.max(maxScrollPasses, env.events.drawArraysCalls - b0);
    }
    assert.ok(maxScrollPasses <= 26, `3333 UHP tablet_high scroll passes <= 26 (got ${maxScrollPasses})`);

    // High-FBO hyperbolic hotspots on tablet_high: 22*i uhp, iff klein, *|*|* klein (4 times in, where each has its window: at 1.6, as this stood until Sun 27 Dec 2026, the piece's own ink is the finer)
    const zoom = 4;
    for (const [sig, chart, capMax, capAvg] of [['22*i', 'uhp', 38, 30], ['iff', 'klein', 38, 30], ['*|*|*', 'klein', 27, 27]]) {
      const fHyp = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
      fHyp.setVisible(true);
      const mh = makeModel(parseSignature(sig));
      const dh = buildFluidDomain(mh);
      fHyp.setDomain(dh, { preserve: false, burst: false });
      const matH = picToDomMatrix(mh, dh);
      for (let i = 0; i < 24; i++) {
        fHyp.render({ W: 1376, H: 1000, dpr: 2, chart, zoom, Rpx: 480, picToDom: matH, tier: 0, gpuClass: 'tablet_high', playing: true });
        fHyp.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true });
      }
      assert.equal(fHyp.stats().hypZoomActive, true, `${sig} ${chart} activates hypZoomGL for high-FBO check`);
      let hi = 0;
      let sum = 0;
      for (let i = 0; i < 8; i++) {
        const b0 = env.events.drawArraysCalls;
        fHyp.step(1 / 60, { tier: 0, gpuClass: 'tablet_high', playing: true });
        fHyp.render({ W: 1376, H: 1000, dpr: 2, chart, zoom, Rpx: 480, picToDom: matH, tier: 0, gpuClass: 'tablet_high', playing: true });
        const d = env.events.drawArraysCalls - b0;
        if (d > hi) hi = d;
        sum += d;
      }
      assert.ok(hi <= capMax && sum / 8 <= capAvg, `${sig} ${chart} tablet_high max=${hi} (<=${capMax}), avg=${(sum / 8).toFixed(1)} (<=${capAvg})`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

// "I'm scrolling on 33333 and it's actually quite slow right now" (Sat 12 Dec 2026, 08:30), "this was the 632 jets
// animation, with the time offset" (Fri 11 Dec, 10:23): an offset on a generator makes the piece three or six times
// as large and lays as many more spots, and their ink was laid twelve spots at a time by passes over all of it.
test('the ink of a step is one draw over tiles, with an offset on a generator as without, and the passes over the piece are the push alone', () => {
  const env = createMockWebGL2Env(), was = jetLook();
  const draws = [];
  env.gl.drawArrays = (_m, _f, n) => { draws.push(n); };
  try {
    resetFlags();
    setJetLook('glow');
    for (const [sig, offset] of [['3333', ''], ['3333', 't3.1.0.0'], ['632', ''], ['632', 't6.1.2'], ['33333', 't6.2.2.0.0'], ['23i', ''], ['2222', 'c2.1.0.0'], ['22*', ''], ['*238', 't6.3.0.0']]) {
      const name = `${sig} ${offset}`, m = makeModel(parseSignature(sig));
      tcClear();
      if (offset) tcSet({ ...tcParse(offset), sig: tcSigOf(m) });
      const dom = buildFluidDomain(m);
      assert.equal(!!dom.tc, !!offset, `${name}: the piece is the one of the offset`);
      const run = (tiles) => {
        setFlags({ 'fluid.inkTiles': tiles });
        const f = createFluidGL(env.overlayCanvas), set = buildJets(m, dom); // (the set counts its own sparks)
        f.setVisible(true);
        f.setDomain(dom, { preserve: false, burst: false });
        let spots = 0, most = 0, ink = 0, whole = 0;
        for (let i = 0; i < 24; i++) {
          const packets = jetPackets(set, 0.21 * i, 1 / 60);
          for (const p of packets) f.queueSplat(p);
          draws.length = 0;
          f.step(1 / 60);
          const tilesOf = 6 * Math.ceil(f.getGpuMetrics().dyeRes / INK_TILE) ** 2, inks = draws.filter((n) => n === tilesOf).length;
          spots = Math.max(spots, packets.length);
          most = Math.max(most, inks);
          ink += inks;
          whole += draws.length - inks;
        }
        return { spots, most, ink, whole };
      };
      const a = run(false), b = run(true);
      assert.equal(a.ink, 0, `${name}: the passes know no tiles`);
      assert.equal(b.most, 1, `${name}: the ink of a step is one draw`);
      assert.ok(b.ink >= 20, `${name}: ${b.ink} of 24 steps laid ink`);
      assert.ok(b.whole <= a.whole - b.ink, `${name}: a pass less over the whole piece in a step (${a.whole} -> ${b.whole} in 24, up to ${b.spots} spots in one)`);
    }
  } finally {
    tcClear();
    setJetLook(was);
    resetFlags();
    env.restore();
  }
});

test('a card that refuses the programs of the ink keeps the print: the passes lay it', () => {
  for (const parallel of [false, true]) {
    const env = createMockWebGL2Env(), attach = env.gl.attachShader, param = env.gl.getProgramParameter;
    env.gl.attachShader = (p, s) => { if (s.src.includes('uniform InkBlock')) p.ink = true; attach(p, s); };
    env.gl.getProgramParameter = (p, what) => (what === env.gl.LINK_STATUS && p.ink ? false : what === 0x91b1 ? true : param(p, what));
    if (parallel) env.gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : {});
    const draws = [];
    env.gl.drawArrays = (_m, _f, n) => { draws.push(n); };
    try {
      resetFlags();
      for (const sig of ['3333', '632']) {
        const dom = buildFluidDomain(makeModel(parseSignature(sig))), set = buildJets(makeModel(parseSignature(sig)), dom);
        const f = createFluidGL(env.overlayCanvas);
        f.setVisible(true);
        f.setDomain(dom, { preserve: false, burst: false });
        let stepped = 0;
        for (let i = 0; i < 12; i++) {
          for (const p of jetPackets(set, 0.2 * i, 1 / 60)) f.queueSplat(p);
          draws.length = 0;
          f.step(1 / 60);
          if (draws.length) stepped++;
          assert.ok(draws.every((n) => n < 1000), `${sig}: no draw over tiles`);
        }
        assert.ok(stepped >= 10, `${sig}${parallel ? ', compiled side by side' : ''}: the print runs (${stepped} of 12 steps)`);
        assert.equal(f.stats().ink.failed, true, 'and the engine says so');
      }
    } finally {
      resetFlags();
      env.restore();
    }
  }
});

// "The play should continue playing even if I interact with it" (6 Dec 2026, 18:40): under Play no frame is at rest, and
// the programs that the first picture had done without were begun in the frame that changed the surface, five of them.
test('touch Jets defer other surfaces during a gesture and only request fallback programs when needed', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  for (const parallel of [false, true]) for (const [device, sig, chart] of [
    ['pixel-10', '*642', 'disc'], ['pixel-9', '3333', 'uhp'], ['ipad-chrome', '632', 'plane'],
  ]) {
    const env = createMockWebGL2Env(), gl = env.gl;
    try {
      resetFlags();
      clearForcedKnobs();
      setFlags({ 'fluid.hypZoom': false, 'fluid.bloom': false });
      const { viewport, dpr, touch } = pick(device)[0], { width: W, height: H } = viewport;
      globalThis.screen = viewport;
      globalThis.window = { innerWidth: W, innerHeight: H, matchMedia: () => ({ matches: touch }) };
      const source = gl.shaderSource, param = gl.getProgramParameter, submitted = [];
      gl.getExtension = (name) => name === 'KHR_parallel_shader_compile'
        ? (parallel ? { COMPLETION_STATUS_KHR: 0x91b1 } : null) : {};
      gl.getProgramParameter = (p, key) => key === 0x91b1 ? true : param(p, key);
      gl.shaderSource = (shader, src) => {
        submitted.push(src);
        return source(shader, src);
      };
      const count = (name) => submitted.filter((s) => wholeText(s) === FLUID_SHADERS[name]).length;
      const f = createFluidGL(env.overlayCanvas), m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m);
      f.setVisible(true);
      f.setDomain(dom, { preserve: false, burst: false });
      const at = picToDomMatrix(m, dom), view = { W, H, dpr, chart, picToDom: at };
      const other = dom.kind === 'H' ? 'DISPLAY_E_FS' : 'DISPLAY_H_FAST_FS';
      const initial = count(other);
      for (let i = 0; i < 12; i++) {
        const hand = i < 6 ? { movingTouch: true } : { painting: true, movingTouch: false };
        f.step(1 / 60, hand);
        f.render({ ...view, ...hand, before: at, open: 2, taps: 8 });
        const live = f.getMotionStats(), snapshot = f.stats();
        for (const k of ['shut', 'flowTaps', 'swipeSurrogateActive', 'swipeSurrogateFrames']) {
          assert.deepEqual(live[k], snapshot[k], device + ' ' + k);
        }
      }
      assert.equal(count(other), initial, device + ' did not start the other geometry');
      for (let i = 0; i < 32; i++) f.render({ ...view, movingTouch: false });
      assert.equal(count(other), 1, device + ' other geometry is prepared by rest');
      assert.equal(count('SYNC_DYE_FS'), 1, 'a preserved domain still needs dye sync');
      for (const key of ['SPLAT_VEL_FS', 'SPLAT_DYE_FS', 'CLEAR_PRESSURE_FS', 'SEEP_DYE_FS', 'DISPLAY_H_FS']) {
        assert.equal(count(key), 0, device + ' unused ' + key);
      }
      setFlags({ 'fluid.fastShutter': false, 'fluid.batchSplat': false, 'fluid.fusePasses': false });
      f.queueSplat({ kind: dom.kind, q: [0, 0, 1], uv: [0.2, 0.4], v: [1, 0] });
      f.step(1 / 60);
      f.render({ ...view, before: at, open: 2, taps: 8 });
      assert.equal(count('SPLAT_VEL_FS'), 1);
      assert.equal(count('SPLAT_DYE_FS'), 1);
      assert.equal(count('CLEAR_PRESSURE_FS'), 1);
      assert.equal(count('DISPLAY_H_FS'), dom.kind === 'H' ? 1 : 0);
    } finally {
      resetFlags();
      env.restore();
      globalThis.window = prevWin;
      globalThis.screen = prevScreen;
    }
  }
});

for (const playing of [true, false]) test(`${playing ? 'under Play' : 'at rest'} the other geometry warms one program per frame before a surface change`, () => {
  for (const [from, to] of [['632', '3333'], ['3333', '632']]) {
    const env = createMockWebGL2Env(), param = env.gl.getProgramParameter;
    env.gl.getExtension = (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 0x91b1 } : {});
    env.gl.getProgramParameter = (p, what) => (what === 0x91b1 ? true : param(p, what));
    try {
      resetFlags();
      setFlags({ 'fluid.hypZoom': false, 'fluid.bloom': false });
      const sides = [from, to].map((sig) => { const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m); return { m, dom, at: picToDomMatrix(m, dom) }; });
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      f.setDomain(sides[0].dom, { preserve: false, burst: false });
      const draw = ({ dom, at }, inMotion) => {
        const was = env.events.programsCompiled, before = dom.kind === 'E' ? { ...at, Vi: at.Vi.map((v, i) => (i === 2 ? v + 0.02 : v)) } : at;
        f.step(1 / 60, { playing: inMotion });
        f.render({ W: 600, H: 450, dpr: 1, chart: dom.kind === 'E' ? 'plane' : 'disc', picToDom: at, ...(inMotion ? { before, open: 2, taps: 8, exposed: 1, playing: true } : {}) });
        return env.events.programsCompiled - was;
      };
      const made = Array.from({ length: 20 }, () => draw(sides[0], playing));
      if (playing) assert.ok(f.stats().shutFrames >= 19, `${from}: no frame of it was at rest`);
      else assert.equal(f.stats().shutFrames, 0);
      assert.ok(made.reduce((n, x) => n + x, 0) >= 2 && Math.max(...made.slice(1)) <= 1, `${from}: one program in a frame at most (${made.join(' ')})`);
      const was = env.events.programsCompiled;
      f.setDomain(sides[1].dom, { preserve: false, burst: false });
      // (the plane's own fast shutter is the plane's alone, and is begun when one comes)
      const own = sides[1].dom.kind === 'E' ? 1 : 0;
      assert.ok(env.events.programsCompiled - was <= own, `${from} to ${to}: ${env.events.programsCompiled - was} programs in the frame of the change`);
      // The first moving frame must be ready. At rest the newly eligible
      // Time + Color table can start in the background on an H surface.
      assert.equal(draw(sides[1], true), 0, `${to}: nor in the frame after it`);
    } finally {
      resetFlags();
      env.restore();
    }
  }
});

// The third quality has no sparks, and they are the fine detail of the picture: on a phone they went in one frame.
test('the sparks leave the picture a little at a time when the quality that has none comes, and come back so', () => {
  const env = createMockWebGL2Env();
  try {
    resetFlags();
    clearForcedKnobs();
    const shown = [], was = env.gl.uniform1f;
    env.gl.uniform1f = (loc, v) => { if (loc && loc.name === 'uShown') shown.push(v); return was(loc, v); };
    for (const [sig, pkt] of [['3333', { kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0] }] }], ['632', { kind: 'E', uv: [0.3, 0.6], v: [1, 0] }]]) {
      const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      const steps = (n, tier) => {
        shown.length = 0;
        for (let i = 0; i < n; i++) {
          if (i % 12 === 0) f.queueSplat({ ...pkt, color: [0.2, 0.6, 0.9], radius: 0.08, dyeRadius: 0.06, sparks: 5, sparkFrom: 1 });
          f.step(1 / 60, { tier, gpuClass: 'mobile_mid', forceStep: true });
        }
        return [...shown];
      };
      assert.ok(steps(30, 0).every((v) => v === 1), `${sig}: all of them are shown at the full quality`);
      assert.ok(steps(10, 1).every((v) => v === 1), `${sig}: and at the second`);
      const out = steps(60, 2);
      assert.ok(out.length >= 30 && out.length <= 40, `${sig}: they are drawn for about six tenths of a second more (${out.length} steps)`);
      assert.ok(out.every((v, i) => v <= (i ? out[i - 1] : 1) && (i ? out[i - 1] : 1) - v < 0.04), `${sig}: less of them at every step, by a little`);
      assert.ok(out.at(-1) < 0.02 && f.stats().sparks.lit === false && f.stats().sparks.alive === 0, `${sig}: and then there are none`);
      assert.equal(steps(10, 2).length, 0, `${sig}: nothing of them is drawn after that`);
      const back = steps(60, 1);
      assert.ok(back[0] > 0 && back[0] < 0.04 && back.every((v, i) => !i || (v >= back[i - 1] && v - back[i - 1] < 0.04)) && back.at(-1) === 1, `${sig}: and they come back so`);
      f.dispose?.();
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

// "When the quality setting drops, and the meter flags ghosting, well, this should be fixed. Maybe the quality should
// drop gradually" (Fri 11 Dec 2026, 17:57); "I don't want to have these sharp transitions between qualities while I'm
// looking at the picture" (7 Dec, 14:31).
test('the step from tier 0 to tier 1 and back leaves the grids of the fluid as they are and makes nothing, over the charts, the geometries and the device classes', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const VIEWS = [
    ['3333', 'disc'], ['3333', 'uhp'], ['3333', 'klein'], ['23i', 'uhp'], ['23i', 'disc'], ['*238', 'klein'], ['o', 'plane'], ['632', 'plane'],
    ['333', 'plane'], ['3*3', 'plane'], ['22*', 'plane'], ['6\u2022', 'plane'], ['332', 'globe'], ['332', 'stereo'], ['*432', 'globe'], ['532', 'globe'],
  ];
  // (but the globe's ink on a tablet, which gives up a third of its size: 0.7 % of the sharpness, and half of its cost)
  const smaller = (gpuClass, kind) => gpuClass === 'tablet_high' && kind === 'S';
  const CLASSES = [['tablet_high', 1024, 1366, 1236, 850, 2], ['mobile_mid', 412, 915, 412, 600, 2.5], ['desktop_igpu', 1440, 900, 900, 700, 1]];
  try {
    for (const [gpuClass, sw, sh, W, H, dpr] of CLASSES) {
      globalThis.screen = { width: sw, height: sh };
      globalThis.window = { innerWidth: sw, innerHeight: sh, matchMedia: () => ({ matches: gpuClass !== 'desktop_igpu' }) };
      for (const [sig, chart] of VIEWS) {
        const env = createMockWebGL2Env();
        try {
          resetFlags();
          clearForcedKnobs();
          setFlags({ 'perf.governor': true });
          const made = { textures: 0, programs: 0 }, tex = env.gl.createTexture, prog = env.gl.createProgram;
          env.gl.createTexture = () => { made.textures++; return tex(); };
          env.gl.createProgram = () => { made.programs++; return prog(); };
          const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), f = createFluidGL(env.overlayCanvas, { gpuClass });
          f.setVisible(true);
          f.setDomain(dom, { preserve: false, burst: false, chart });
          const picToDom = dom.kind === 'S' ? { kind: 'S', view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } : picToDomMatrix(m, dom), name = `${sig} ${chart} on ${gpuClass}`;
          const frame = (tier) => {
            f.step(1 / 60, { tier, gpuClass, playing: true });
            f.render({ W, H, dpr, chart, zoom: 1, scaleE: 210, picToDom, tier, gpuClass });
            const g = f.getGpuMetrics();
            return [g.simRes, g.dyeRes];
          };
          for (let i = 0; i < 90; i++) frame(0);
          const at0 = frame(0);
          made.textures = made.programs = 0;
          for (const tier of [1, 1, 1, 0, 0]) {
            const at = frame(tier);
            if (smaller(gpuClass, dom.kind)) { assert.equal(at[0], at0[0], `${name}: the flow's grid at tier ${tier}`); assert.ok(at[1] >= at0[1] / 1.5, `${name}: the ink at tier ${tier}`); assert.equal(made.programs, 0, name); continue; }
            assert.deepEqual(at, at0, `${name}: the grids at tier ${tier}`);
            assert.deepEqual(made, { textures: 0, programs: 0 }, `${name}: the step to tier ${tier} makes nothing`);
          }
        } finally { env.restore(); }
      }
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
  }
});

test('how much of the pencil\'s ink has been laid: a tap\'s splash comes when the pencil is up again, and what waits for a step is not laid yet', async () => {
  const { createFluidLoop } = await import('../src/fluid-loop.js');
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    const m = makeModel(parseSignature('3333')), at = (x, y) => { const u = (x - 250) / 235, v = (250 - y) / 235, r2 = u * u + v * v; return { z: [u, v], p: [2 * u / (1 - r2), 2 * v / (1 - r2), (1 + r2) / (1 - r2)] }; };
    const disc = { rect: () => ({ width: 500, height: 500 }), Rpx: () => 235, scaleE: 100, zoom: 1, stop() {}, paintView: () => ({ W: 500, H: 500, Rpx: 235, chart: 'disc', scale: 100 }), toPoint: at };
    const fl = createFluidLoop({ canvas: env.overlayCanvas, getModel: () => m, getDisc: () => disc, getPrintKind: () => 'fluid', getChartKind: () => 'disc', getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false, getTier: () => 0, request() {} });
    fl.applyOnLoad(); fl.stepAndRender(1 / 60);
    const picture = () => { fl.stepAndRender(1 / 60); return [fl.inkLaid(), fl.hasActiveBrush()]; }, was = fl.inkLaid();
    // the pencil comes down, and lies there for a picture: nothing is laid. It is lifted: the splash comes in the picture in which it is up
    fl.onPaintStart(at(250, 250), 1, [250, 250]); assert.deepEqual(picture(), [was, true]);
    fl.onPaintEnd(1, true, at(250, 250), 0.01, [250, 250]); assert.equal(fl.inkLaid(), was, 'it waits for a step');
    const [now, down] = picture(); assert.ok(now > was && !down, `${now} pieces, and no pencil down`); assert.deepEqual(picture(), [now, false]);
    // a stroke lays more with each picture that it goes on in, and none while it rests
    fl.onPaintStart(at(250, 250), 2, [250, 250]); fl.onPaintMove(at(250, 250), at(290, 240), 2, [290, 240]); const [more] = picture(); assert.ok(more > now); assert.deepEqual(picture(), [more, true]);
    fl.onPaintEnd(2, false, at(290, 240), 0.01, [290, 240]); assert.deepEqual(picture(), [more, false]);
  } finally { resetFlags(); env.restore(); }
});

test('only a timed drawing keeps its first splat when the jets fill the input queue', () => {
  const env = createMockWebGL2Env();
  try {
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    for (const [m, brush] of [[1, true], [2, false], [2, true]]) {
      const d = buildFluidDomain(makeModel('632'));
      d.tc = { m, period: 6 };
      f.setDomain(d, { preserve: false, burst: false });
      const pk = { kind: 'E', uv: [0.3, 0.6], v: [1, 0], color: [1, 0, 0], radius: 0.08 };
      f.queueSplat({ ...pk, isBrush: brush, sparks: 5, sparkFrom: 0, sparkKick: 1 });
      for (let i = 1; i < 150; i++) f.queueSplat(pk);
      const timed = m > 1 && brush;
      assert.equal(f.stats().queueLen, timed ? 150 : 64);
      f.step(1 / 20);
      assert.equal(f.stats().sparks.alive, timed ? 5 : 0);
      assert.equal(f.stats().queueLen, 0);
    }
    for (let i = 0; i < 200; i++) f.queueSplat({ isBrush: true });
    assert.equal(f.stats().queueLen, 160);
  } finally { env.restore(); }
});

test('hyperbolic Jets keep their rim and periodic cusp filters during a swipe, and restore the simulation sampler', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  for (const [device, sig, chart] of [
    ['ipad-frame', '23i', 'disc'], ['ipad-chrome', '3*4', 'disc'], ['pixel-10-frame', '*642', 'uhp'],
    ['pixel-9', '22ii', 'klein'], ['laptop', '3333', 'disc'],
  ]) {
    const env = createMockWebGL2Env();
    try {
      resetFlags();
      clearForcedKnobs();
      const { viewport, dpr, touch } = pick(device)[0];
      const { width: W, height: H } = viewport;
      globalThis.screen = viewport;
      globalThis.window = { innerWidth: W, innerHeight: H, matchMedia: () => ({ matches: touch }) };
      const gl = env.gl, saved = gl.texParameteri, uniform1f = gl.uniform1f, uniform1i = gl.uniform1i;
      gl.LINEAR_MIPMAP_LINEAR = 0x2703;
      let generated = 0, useMip = 0, cusps = 0, trilinear = 0;
      gl.generateMipmap = () => generated++;
      gl.texParameteri = (t, k, v) => {
        if (k === gl.TEXTURE_MIN_FILTER && v === gl.LINEAR_MIPMAP_LINEAR) trilinear++;
        if (k === gl.TEXTURE_MIN_FILTER && v === gl.LINEAR && trilinear > 0) trilinear--;
        saved(t, k, v);
      };
      gl.uniform1f = (l, v) => { if (l?.name === 'uUseMip') useMip = v; uniform1f(l, v); };
      gl.uniform1i = (l, v) => { if (l?.name === 'uCuspCount') cusps = v; uniform1i(l, v); };
      const model = makeModel(parseSignature(sig)), dom = buildFluidDomain(model);
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      f.setDomain(dom, { preserve: false, burst: false });
      const view = { W, H, dpr, chart, zoom: 1, dark: true, picToDom: picToDomMatrix(model, dom) };
      for (const tier of [0, 2, 1, 0]) {
        const movingTouch = tier > 0 && touch;
        f.step(1 / 60, { tier, movingTouch });
        generated = useMip = cusps = 0;
        const args = { ...view, tier, movingTouch };
        if (tier) Object.assign(args, { open: 2, taps: 6, before: { kind: 'H', M: [1,0,0,0,1,0,0,0,1] } });
        assert.ok(f.render(args));
        assert.equal(useMip, 1, sig + ' Tier ' + tier);
        assert.equal(generated, 1 + cusps, sig + ' parent and active cusps only');
        assert.equal(trilinear, 0, 'the next simulation pass still samples level zero');
        generated = 0;
        f.render(args);
        assert.equal(generated, 1, 'no repeat work on held cusp dye');
      }
    } finally {
      env.restore();
      globalThis.window = prevWin;
      globalThis.screen = prevScreen;
      resetFlags();
      clearForcedKnobs();
    }
  }
});

test('toned sparks use gl.MAX blending, sparser brush emitters, and bounded compositing while preserving zoom-window ink', async () => {
  const { SPARK_SHADERS, SPARK_EMITTERS, SPARK_LOOK } = await import('../src/fluid-gl.js');
  assert.ok(SPARK_LOOK.life <= 1.2 && SPARK_LOOK.size > 0 && SPARK_LOOK.size < 1 && SPARK_LOOK.trail <= 0.55 && SPARK_LOOK.halo > 0 && SPARK_LOOK.halo <= 0.12);
  const V = SPARK_SHADERS.SPARK_DRAW_VS;
  assert.ok(V.includes(`e >= ${SPARK_EMITTERS - 4}`), 'SPARK_DRAW_VS identifies brush emitters separately from jets');
  assert.ok(V.includes('mod(slot, 3.0)'), 'SPARK_DRAW_VS thins dense brush stroke sparkles');
  assert.ok(/if \(at >= uSpeckFrom\) \{[\s\S]*?return;\s*\}/.test(V), 'specks keep their own branch above sparks');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const gl = env.gl;
    gl.MAX = 0x8008;
    gl.FUNC_ADD = 0x8006;
    const eqCalls = [];
    const origEq = gl.blendEquation;
    gl.blendEquation = (mode) => { eqCalls.push(mode); if (origEq) origEq.call(gl, mode); };
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m = makeModel(parseSignature('3333')), dom = buildFluidDomain(m);
    f.setDomain(dom, { preserve: false, burst: false });
    f.queueSplat({ kind: 'H', copies: [{ q: [0, 0, 1], v: [1, 0] }], color: [0.1, 0.5, 0.8], radius: 0.08, dyeRadius: 0.06, sparks: 6, sparkFrom: SPARK_EMITTERS - 1, sparkTint: [0.6, 0.8, 0.9] });
    f.step(1 / 60);
    assert.ok(eqCalls.includes(gl.MAX), 'spark draw pass switches to gl.MAX to prevent additive whiteout');
    assert.equal(eqCalls.at(-1), gl.FUNC_ADD, 'blend equation is restored to gl.FUNC_ADD after spark/speck draws');
    assert.equal(f.stats().sparks.born, 6);
    assert.equal(f.stats().sparks.alive, 6);
    assert.equal(f.setSparkLook({ show: 0 }).show, 0);
    assert.equal(f.setSparkLook({ show: 1 }).show, 1);
    f.render({ W: 1100, H: 900, dpr: 2, chart: 'disc', zoom: 2.2, dark: true, picToDom: picToDomMatrix(m, dom) });
    assert.ok(FLUID_SHADERS.DISPLAY_H_FS.includes('uniform sampler2D uHypSpark;'), 'zoom window retains uHypSpark compositing');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('n-1206-201950: phone UHP Jets upgrades parent to >= 512 and child hypZoomGL to 1792 for sharp coverage while leaving disc unchanged', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.hypZoom': true, 'perf.governor': true });
    globalThis.screen = { width: 412, height: 915 };
    globalThis.window = { innerWidth: 412, innerHeight: 915, matchMedia: () => ({ matches: true }) };
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    f.setVisible(true);
    const m = makeModel(parseSignature('3333'));
    const dom = buildFluidDomain(m);
    const picToDom = picToDomMatrix(m, dom);

    // Disc stays on existing phone parent/child budgets (512 child when zoomed)
    f.setDomain(dom, { preserve: false, burst: false, chart: 'disc' });
    for (let i = 0; i < 60; i++) {
      f.render({ W: 390, H: 390, dpr: 2, chart: 'disc', zoom: 2.0, picToDom, tier: 0, playing: true });
      f.step(1 / 60, { tier: 0, playing: true });
    }
    assert.equal(f.stats().dyeRes, 256, 'phone disc parent remains 256');
    assert.equal(f.getGpuMetrics().childRes, 512, 'phone disc child remains 512');

    // UHP upgrades phone parent to 512 and child hypZoomGL to 1792, keeping <= 1.40 px/texel
    f.setDomain(dom, { preserve: false, burst: false, chart: 'uhp' });
    for (let i = 0; i < 60; i++) {
      f.render({ W: 390, H: 390, dpr: 2, chart: 'uhp', zoom: 1, picToDom, tier: 0, playing: true });
      f.step(1 / 60, { tier: 0, playing: true });
    }
    assert.equal(f.stats().dyeRes, 512, 'phone UHP parent upgrades to 512 at tier <= 1');
    assert.equal(f.stats().hypZoomActive, true, 'phone UHP child activates');
    assert.equal(f.getGpuMetrics().childRes, 1792, 'phone UHP child upgrades to 1792');
    const fid = f.getFidelityMetrics();
    assert.ok(fid.ppt <= 1.40, `phone UHP settled ppt <= 1.40 matching disc (got ${fid.ppt})`);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('n-1210-140920: 6• and peer rosettes keep soft-ended shutter tent (blurSteps >= 1.9) during fast touch spin', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.fastShutter': true, 'fluid.bloom': false });
    globalThis.screen = { width: 443, height: 771 };
    globalThis.window = { innerWidth: 443, innerHeight: 771, matchMedia: () => ({ matches: true }) };
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid' });
    f.setVisible(true);
    const dAng = 0.45;
    for (const sig of ['6•', '4•', '8•', '*6•']) {
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      let prev = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
      for (let k = 1; k <= 3; k++) {
        const thSpin = k * dAng;
        const cS = Math.cos(thSpin), sS = Math.sin(thSpin);
        const cur = { kind: 'E', Vi: [cS, -sS, 0, sS, cS, 0, 0, 0, 1] };
        f.render({
          W: 443, H: 771, dpr: 2.44, chart: 'plane', subtype: 'rosette', scaleE: 240,
          picToDom: cur, before: prev, open: 2.0, taps: 8, shutter: 2, movingTouch: true, tier: 1, gpuClass: 'mobile_mid',
        });
        prev = cur;
      }
      const flow = f.stats().flowTaps;
      assert.ok(flow && flow.steps >= 1.9, `${sig} fast spin preserves soft-ended tent blurSteps >= 1.9 (got ${flow && flow.steps})`);
      assert.ok(flow && flow.total >= 1, `${sig} engages shutter on fast spin`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('n-1207-143159: tier 1 -> 2 transition fades floating specks over SPARK_LEAVE instead of wiping in 1 frame', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    f.setDomain(buildFluidDomain(makeModel(parseSignature('3333'))), { preserve: false, burst: false });
    f.setSpecks({ n: 9, life: 30, size: 0.008, rest: 0.6, halo: 0.25 });
    for (let i = 0; i < 4; i++) f.step(1 / 60, { tier: 1 });
    assert.equal(f.stats().sparks.lit, true, 'floating specks are lit at tier 1');

    // Dropping to tier 2 clears speck generation (setSpecks n=0), then step({ tier: 2 }) fades existing
    // sparkInkFbo via uShown over SPARK_LEAVE (0.6 s) instead of cutting out on frame 0.
    f.setSpecks({ n: 0 });
    for (let i = 0; i < 10; i++) f.step(1 / 60, { tier: 2 });
    assert.equal(f.stats().sparks.lit, true, 'specks stay lit and fade smoothly during early tier 2 leave');

    // After > SPARK_LEAVE (0.6 s), the fade completes and wipes cleanly.
    for (let i = 0; i < 35; i++) f.step(1 / 60, { tier: 2 });
    assert.equal(f.stats().sparks.lit, false, 'specks finish fading and turn off after SPARK_LEAVE');
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('n-1216-095800 & n-1216-095827: PowerVR Pixel 10 UHP uses 1536 child, single child substep, <=0.50 halfR, and desktop >=2048 switches to semilag under Play shutter', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'fluid.hypZoom': true, 'fluid.inkTiles': false, 'perf.governor': true });
    globalThis.screen = { width: 443, height: 771 };
    globalThis.window = { innerWidth: 443, innerHeight: 771, matchMedia: () => ({ matches: true }) };
    const fPvr = createFluidGL(env.overlayCanvas, { gpuClass: 'mobile_mid', isPhone: true, isTouch: true, renderer: 'PowerVR D-Series DXT-48-1536' });
    fPvr.setVisible(true);
    fPvr.setTuning({ multiscale: false });
    const m642 = makeModel(parseSignature('*642'));
    const d642 = buildFluidDomain(m642);
    const picToDom = picToDomMatrix(m642, d642);
    fPvr.setDomain(d642, { preserve: false, burst: false, chart: 'uhp' });
    for (let i = 0; i < 60; i++) {
      fPvr.render({ W: 443, H: 771, dpr: 2.44, chart: 'uhp', zoom: 1, picToDom, tier: 0, playing: true });
      fPvr.step(1 / 60, { tier: 0, playing: true });
    }
    assert.equal(fPvr.getGpuMetrics().childRes, 1536, 'PowerVR UHP uses 1536 child resolution');
    assert.ok(fPvr.getFidelityMetrics().ppt <= 1.40, `PowerVR UHP stays sharp <= 1.40 ppt (got ${fPvr.getFidelityMetrics().ppt})`);

    const push = { kind: 'H', radius: 0.01, dyeRadius: 0.01, color: [0.4, 0.7, 0.8], copies: [{ q: [0, 0, 1], v: [2, 0] }] };
    const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    fPvr.queueSplat(push);
    fPvr.step(1 / 60, { playing: true, stepClock });
    assert.equal(stepClock.steps, 2, 'PowerVR parent steps 2 substeps for narrow *642 jets');
    assert.equal(stepClock.childSteps, 1, 'PowerVR skips redundant velocity-only child substep');

    // Desktop >= 2048 child uses semilag under Play shutter and MacCormack at rest
    globalThis.screen = { width: 1705, height: 1082 };
    globalThis.window = { innerWidth: 1705, height: 1082, matchMedia: () => ({ matches: false }) };
    const envDesk = createMockWebGL2Env({ fboFloatComplete: true, shaders: [FLUID_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS] });
    try {
      const fDesk = createFluidGL(envDesk.overlayCanvas, { gpuClass: 'desktop_high' });
      fDesk.setVisible(true);
      fDesk.setTuning({ multiscale: false });
      fDesk.setDomain(d642, { preserve: false, burst: false, chart: 'uhp' });
      const beforeM = { ...picToDom, M: picToDom.M.slice() };
      beforeM.M[2] += 0.02;
      for (let i = 0; i < 6; i++) {
        fDesk.render({ W: 1705, H: 1082, dpr: 2, chart: 'uhp', zoom: 1, picToDom, before: beforeM, open: 1, taps: 4, playing: true });
        fDesk.step(1 / 60, { playing: true });
      }
      envDesk.events.drawsByTag.clear();
      fDesk.render({ W: 1705, H: 1082, dpr: 2, chart: 'uhp', zoom: 1, picToDom, before: beforeM, open: 1, taps: 4, playing: true });
      fDesk.step(1 / 60, { playing: true });
      assert.equal(envDesk.events.drawsByTag.get('HYP_ZOOM_MACCORMACK_DYE_FS') || 0, 0, 'desktop >= 2048 child uses semilag under Play shutter');
    } finally {
      envDesk.restore();
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('n-1216-095156: clear() + setDomain(preserve=false) avoids duplicate 2D FBO clears', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    const m1 = makeModel(parseSignature('*642'));
    const d1 = buildFluidDomain(m1);
    f.setDomain(d1, { preserve: false, burst: false });
    f.step(1 / 60);
    // (a pass over a whole grid empties it first, blit of fluid-gl-grids.js: a clear that a draw follows sweeps nothing)
    let clears = 0, passBegun = false;
    const origClear = env.gl.clear.bind(env.gl), origBind = env.gl.bindFramebuffer.bind(env.gl), origDraw = env.gl.drawArrays.bind(env.gl);
    env.gl.clear = (...a) => { clears++; passBegun = true; return origClear(...a); };
    env.gl.bindFramebuffer = (...a) => { passBegun = false; return origBind(...a); };
    env.gl.drawArrays = (...a) => { if (passBegun) { clears--; passBegun = false; } return origDraw(...a); };
    f.clear();
    const afterFirstClear = clears;
    assert.ok(afterFirstClear >= 9, 'first clear sweeps the 9 2D FBOs');
    const d2 = buildFluidDomain(makeModel(parseSignature('*2223')));
    f.setDomain(d2, { preserve: false, burst: false });
    assert.ok(clears <= afterFirstClear + 1, `setDomain(preserve=false) immediately after clear() skips all 9 redundant 2D FBO clears (${clears} <= ${afterFirstClear + 1})`);
  } finally {
    resetFlags();
    env.restore();
  }
});

test('n-1213-094926: Euclidean wallpaper Riemann pole uses linear-light mip chain across zoomed/tilted boundary poles', () => {
  const { DISPLAY_E_FS } = FLUID_SHADERS;
  assert.ok(DISPLAY_E_FS.includes('linMipOpticalLin('), 'DISPLAY_E_FS blends Riemann mip via linear-light optical helper');
  assert.ok(DISPLAY_E_FS.includes('log2(tpp) - 0.25'), 'riemannLod delays mip blur slightly so jets stay crisp near the pole');
  assert.ok(DISPLAY_E_FS.includes('uLinMipShift'), 'DISPLAY_E_FS adjusts mip LOD by uLinMipShift');
  assert.ok(!DISPLAY_E_FS.includes('uHasLinMip') === false, 'DISPLAY_E_FS declares uHasLinMip');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const gl = env.gl;
    gl.scissor = () => {};
    gl.LINEAR_MIPMAP_LINEAR = gl.LINEAR_MIPMAP_LINEAR || 0x2703;
    gl.generateMipmap = () => {};
    const wraps = [];
    const origTexParam = gl.texParameteri.bind(gl);
    gl.texParameteri = (target, pname, param) => {
      if (pname === gl.TEXTURE_WRAP_S || pname === gl.TEXTURE_WRAP_T) wraps.push(param);
      return origTexParam(target, pname, param);
    };
    const locNames = new WeakMap();
    const uniformVals = new Map();
    const origGetUni = gl.getUniformLocation.bind(gl);
    gl.getUniformLocation = (prog, name) => {
      const loc = origGetUni(prog, name);
      if (loc && typeof loc === 'object') locNames.set(loc, name);
      return loc;
    };
    const origU1f = gl.uniform1f.bind(gl);
    gl.uniform1f = (loc, v) => {
      const n = (loc && locNames.get(loc)) || loc?.name;
      if (n) uniformVals.set(n, v);
      return origU1f(loc, v);
    };
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    for (const sig of ['**', '2222', '3*3', 'o']) {
      const m = makeModel(parseSignature(sig));
      const dom = buildFluidDomain(m);
      const picToDom = picToDomMatrix(m, dom);
      f.setDomain(dom, { preserve: false, burst: false, chart: 'riemann' });
      f.step(1 / 60);

      // Warm up linMip staged program across two frames, then verify pole and tilted-boundary poles
      for (const [r8, wantMip, label] of [
        [-1, 1, 'pole at screen center'],
        [0.35, 1, 'tilted pole near rim (0 < R[8] < 0.75)'],
        [1, 0, 'front pole facing screen (R[8] === 1) skips forced poleMip at tier 2'],
      ]) {
        const rv = [1, 0, 0, 0, r8, Math.sqrt(Math.max(0, 1 - r8 * r8)), 0, -Math.sqrt(Math.max(0, 1 - r8 * r8)), r8];
        const view = {
          W: 800,
          H: 600,
          dpr: 2,
          chart: 'riemann',
          zoom: 3.0,
          dark: true,
          tier: 2,
          jets: { on: true },
          picToDom,
          riemannView: rv,
        };
        f.render(view);
        uniformVals.clear();
        f.render(view);
        const uMip = uniformVals.get('uUseMip');
        const uLin = uniformVals.get('uHasLinMip');
        assert.equal(uMip, wantMip, `${sig} (${label}): uUseMip === ${wantMip}`);
        assert.equal(uLin, wantMip, `${sig} (${label}): uHasLinMip === ${wantMip}`);
      }
      assert.ok(wraps.includes(gl.REPEAT), `${sig}: linear-light mip FBO uses REPEAT wrapping for wallpaper tiling`);
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

// Every pass over the ink reads where its texels come home to. The table held four numbers of 32 bits a texel, twice the ink itself, and
// a surface with narrow jets carries its ink twice in a step: 64 MB of it for a picture at 1024 (his ask of Wed 23 Dec 2026 about
// rendering speed). Two numbers say all of it. (*238c, whose copies are in other colours, had four until Sun 27 Dec 2026: then every surface could have such copies, and
// the number of a copy's colours stands with the first of the two, tc-inks.test.js.)
test('the ink\'s table of the fold holds two numbers a texel, also for a piece whose copies are in other colours', () => {
  const readers = { ...FLUID_SHADERS, INK_H_VS, INK_H_FS, SPARK_UPDATE_FS, SPARK_LIT_FS };
  let reads = 0;
  for (const [name, src] of Object.entries(readers)) {
    for (const [, by] of String(src).matchAll(/(\w+\()?tex\w+\(u(?:Old)?FoldDye\b/g)) { reads++; assert.equal(by, 'foldDye(', `${name} reads the table as if it had four numbers`); }
  }
  assert.ok(reads >= 11, `${reads} reads found`);
  // (a texel at home is told by its place in two numbers: one that no piece has, for a piece reaches past its box, and there are places below 0)
  const written = Number(FOLD_AT_HOME_GLSL.match(/-[\d.]+/)[0]), told = Number(FOLD_DYE_GLSL.match(/f\.x < (-[\d.]+)/)[1]);
  assert.ok(written < told && told <= -100, `written as ${written}, told below ${told}`);

  const env = createMockWebGL2Env(), { gl } = env, live = new Map();
  let bound = null;
  const image = gl.texImage2D, bind = gl.bindTexture;
  Object.assign(gl, {
    bindTexture: (target, tex) => { bound = tex; bind(target, tex); },
    texImage2D: (target, level, internal, w, h, ...rest) => { live.set(bound, { internal, w, h }); image(target, level, internal, w, h, ...rest); },
    deleteTexture: (tex) => { live.delete(tex); },
  });
  try {
    resetFlags();
    setFlags({ 'perf.governor': true });
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high' }), names = new Map([[gl.RG32F, 'two'], [gl.RGBA32F, 'four']]);
    f.setVisible(true);
    const pieces = Object.fromEntries(['3333', '*642', '*238c'].map((k) => { const m = makeModel(parseSignature(k)); return [k, { m, d: buildFluidDomain(m) }]; }));
    /** What the table of the ink's size is kept in, once the piece is open and a picture of that level is drawn. */
    const tableOf = (k, tier) => {
      const { m, d } = pieces[k];
      f.setDomain(d, { preserve: false, burst: false, chart: 'disc' });
      for (let i = 0; i < 2; i++) {
        f.step(1 / 60, { tier, gpuClass: 'tablet_high' });
        f.render({ W: 1118, H: 726, dpr: 2, chart: 'disc', picToDom: picToDomMatrix(m, d), tier, gpuClass: 'tablet_high' });
      }
      const { dyeRes, simRes } = f.stats();
      assert.notEqual(dyeRes, simRes);
      return [...live.values()].filter((t) => t.w === dyeRes && t.h === dyeRes && names.has(t.internal)).map((t) => names.get(t.internal)).join(' and ');
    };
    const sizes = new Set();
    for (const [k, tier] of [['3333', 0], ['*238c', 0], ['*642', 0], ['*238c', 3], ['3333', 3], ['*238c', 3], ['3333', 0], ['*642', 3], ['*238c', 0]]) {
      assert.equal(tableOf(k, tier), 'two', `${k} at level ${tier}, ink of ${f.stats().dyeRes}`);
      sizes.add(f.stats().dyeRes);
    }
    assert.ok(sizes.size > 1, 'the ink had two sizes, one put away while the other was in use');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('n-1217-095522: hyperbolic disc & Klein rim use live optical infinity color in Jets/Fluid and Waves while excluding funnels', async () => {
  for (const [label, src] of [
    ['DISPLAY_H_FS', FLUID_SHADERS.DISPLAY_H_FS],
    ['DISPLAY_H_FAST_FS', FLUID_SHADERS.DISPLAY_H_FAST_FS],
    ['DISPLAY_CACHED_H_FS', FLUID_SHADERS.DISPLAY_CACHED_H_FS],
  ]) {
    assert.ok(src.includes('applyHyperbolicRimAndMip('), `${label}: applies linear-light rim & infinity continuum`);
    assert.ok(src.includes('(uChart == 0 || uChart == 2) ? 1.0 :'), `${label}: keeps full rimSoft on disc & Klein while fading UHP/band`);
  }

  const wavesSrc = (await import('../src/waves-gl.js')).FS_H;
  assert.ok(wavesSrc.includes('bool isDiscRim = uChart == 0 || uChart == 2;') && wavesSrc.includes('if (isDiscRim && hasInf > 0.0 && distRim > -3.0) {'), 'waves-gl FS_H gates rim infinity blend to disc & Klein');
  assert.ok(wavesSrc.includes('srgbToLin(') && wavesSrc.includes('linToSrgb('), 'waves-gl FS_H integrates infinity color in linear light');

  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    const gl = env.gl;
    gl.scissor = () => {};
    gl.LINEAR_MIPMAP_LINEAR = gl.LINEAR_MIPMAP_LINEAR || 0x2703;
    gl.generateMipmap = () => {};
    const wraps = [];
    const origTexParam = gl.texParameteri.bind(gl);
    gl.texParameteri = (target, pname, param) => {
      if (pname === gl.TEXTURE_WRAP_S || pname === gl.TEXTURE_WRAP_T) wraps.push(param);
      return origTexParam(target, pname, param);
    };
    const locNames = new WeakMap();
    const uniformVals = new Map();
    const origGetUni = gl.getUniformLocation.bind(gl);
    gl.getUniformLocation = (prog, name) => {
      const loc = origGetUni(prog, name);
      if (loc && typeof loc === 'object') locNames.set(loc, name);
      return loc;
    };
    const origU1f = gl.uniform1f.bind(gl);
    gl.uniform1f = (loc, v) => {
      const n = (loc && locNames.get(loc)) || loc?.name;
      if (n) uniformVals.set(n, v);
      return origU1f(loc, v);
    };
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);

    for (const [sig, chart, wantLin] of [
      ['*642', 'disc', 1],
      ['*642', 'klein', 1],
      ['2223', 'disc', 1],
      ['3*4', 'klein', 1],
      ['23f', 'disc', 0],
    ]) {
      const m = makeModel(parseSignature(sig));
      const dom = buildFluidDomain(m);
      const picToDom = picToDomMatrix(m, dom);
      f.setDomain(dom, { preserve: false, burst: false, chart });
      f.step(1 / 60);
      const view = { W: 800, H: 600, dpr: 2, chart, zoom: 1, dark: true, jets: { on: true }, picToDom };
      f.render(view);
      uniformVals.clear();
      f.render(view);
      const uLin = uniformVals.get('uHasLinMip');
      assert.equal(uLin, wantLin, `${sig} (${chart}): uHasLinMip === ${wantLin}`);
    }
    assert.ok(wraps.includes(gl.CLAMP_TO_EDGE), 'hyperbolic linear-light mip FBO uses CLAMP_TO_EDGE wrapping');
  } finally {
    resetFlags();
    env.restore();
  }
});

test('n-1205-164909: tablet_high narrow-jet substeps respect pressure caps, avoid double sparks/hold/child passes, and scale disc shutter smoothly during touch drag', async () => {
  const { SPARK_SHADERS } = await import('../src/fluid-gl.js');
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true, shaders: [FLUID_SHADERS, SPARK_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS] });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.hypZoom': true, 'fluid.fastShutter': true, 'fluid.motionSurrogate': true });
    const origGetExt = env.gl.getExtension.bind(env.gl);
    const origGetParam = env.gl.getParameter ? env.gl.getParameter.bind(env.gl) : () => 0;
    env.gl.getExtension = (name) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : origGetExt(name));
    env.gl.getParameter = (pname) => (pname === 0x9246 ? 'Apple GPU' : origGetParam(pname));
    globalThis.screen = { width: 1376, height: 894 };
    globalThis.window = { innerWidth: 1376, innerHeight: 894, matchMedia: () => ({ matches: true }) };

    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    f.setVisible(true);
    f.setTuning({ multiscale: false });

    const m642 = makeModel(parseSignature('*642'));
    const d642 = buildFluidDomain(m642);
    const picToDom = picToDomMatrix(m642, d642);
    const prevM = { ...picToDom, M: picToDom.M.slice() };
    prevM.M[2] += 0.14;
    f.setDomain(d642, { preserve: false, burst: false, chart: 'disc' });

    const narrowPush = { kind: 'H', radius: 0.01, dyeRadius: 0.01, color: [0.4, 0.7, 0.8], sparks: 3, sparkFrom: 0, copies: [{ q: [0, 0, 1], v: [2, 0] }] };

    // 1. Touch drag shutter scale ramps below 1.0 on tablet_high disc (2237x1453 > 1.35e6) without waiting for finger lift
    let shutScaleTouch = 1.0;
    for (let i = 0; i < 6; i++) {
      f.render({ W: 1376, H: 894, dpr: 2, chart: 'disc', zoom: 1, picToDom, before: prevM, open: 1, taps: 8, movingTouch: true, motionAlpha: 0.8, gpuClass: 'tablet_high' });
      f.queueSplat(narrowPush);
      f.step(1 / 60, { movingTouch: true, motionAlpha: 0.8, gpuClass: 'tablet_high' });
      shutScaleTouch = f.stats().shutScale;
    }
    assert.ok(shutScaleTouch <= 0.82, `tablet_high disc fast movingTouch scales shutScale <= 0.82 (got ${shutScaleTouch})`);

    // 2. Narrow *642 substeps during motion respect tablet_high 6->4 cap (<=8 total PRESSURE_FS vs 18 before) and run single SPARK_UPDATE
    const rounds = countRounds(env.gl);
    env.events.drawsByTag.clear();
    f.queueSplat(narrowPush);
    const stepClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    f.step(1 / 60, { movingTouch: true, motionAlpha: 0.8, gpuClass: 'tablet_high', stepClock });
    assert.equal(stepClock.steps, 2, 'narrow *642 still runs 2 advection substeps at 60 Hz');
    const capped = rounds(); assert.ok(capped > 0 && capped <= 8, `tablet_high *642 motion respects capped pressure iters <= 8 (got ${capped})`);
    assert.equal(env.events.drawsByTag.get('SPARK_UPDATE_FS') || env.events.drawsByTag.get('SPARK_LIT_FS') || 0, 1, 'sparks step once per frame across 2 substeps');

    // 3. When hypZoomGL is active on tablet_high, narrow *642 skips redundant velocity-only child substep
    for (let i = 0; i < 30; i++) {
      f.render({ W: 1376, H: 894, dpr: 2, chart: 'disc', zoom: 7.0, picToDom, playing: true, gpuClass: 'tablet_high' });
      f.step(1 / 60, { playing: true, gpuClass: 'tablet_high' });
    }
    assert.equal(f.stats().hypZoomActive, true, 'tablet_high *642 zoom=7 activates hypZoomGL');
    const zClock = { ms: 0, steps: 0, childMs: 0, childSteps: 0 };
    f.queueSplat(narrowPush);
    f.step(1 / 60, { movingTouch: true, motionAlpha: 0.8, gpuClass: 'tablet_high', stepClock: zClock });
    assert.equal(zClock.steps, 2, 'tablet_high zoomed *642 steps 2 parent substeps');
    assert.equal(zClock.childSteps, 1, 'tablet_high skips redundant velocity-only child substep');
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

// Wed 23 Dec 2026: his iPad under a quick finger, at the level the governor lowers it to, lost 16 % of its pictures on the band and 6 % on the
// disc. The smear of such a stroke is 100 to 800 px long, and what is drawn under it need not be as large as under one of 10 px.
test('a tablet at a lowered level draws a long smear from a smaller picture, and has the whole one back as the stroke slows', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.fastShutter': true });
    globalThis.screen = { width: 1376, height: 894 };
    globalThis.window = { innerWidth: 1376, innerHeight: 894, matchMedia: () => ({ matches: true }) };
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    f.setVisible(true);
    // (a slide along the strip and one across it, by `d` at the picture's middle; and a turn about that)
    const C = Math.cosh, S = Math.sinh;
    const slide = (M, d) => [0, 1, 2].flatMap((i) => [M[3 * i] * C(d) + M[3 * i + 2] * S(d), M[3 * i + 1], M[3 * i] * S(d) + M[3 * i + 2] * C(d)]);
    const across = (M, d) => [0, 1, 2].flatMap((i) => [M[3 * i], M[3 * i + 1] * C(d) + M[3 * i + 2] * S(d), M[3 * i + 1] * S(d) + M[3 * i + 2] * C(d)]);
    const turn = (M, d) => [0, 1, 2].flatMap((i) => [M[3 * i] * Math.cos(d) + M[3 * i + 1] * Math.sin(d), M[3 * i + 1] * Math.cos(d) - M[3 * i] * Math.sin(d), M[3 * i + 2]]);
    for (const [sig, chart] of [['3333', 'band'], ['*642', 'disc'], ['3333', 'klein'], ['*642', 'uhp']]) {
      const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), picToDom = picToDomMatrix(m, dom);
      f.setDomain(dom, { preserve: false, burst: false, chart });
      const sizeAt = (d, tier, gpuClass = 'tablet_high', more = null, way = slide) => {
        const before = { ...picToDom, M: way(picToDom.M, d) };
        const args = { tier, gpuClass, movingTouch: true, motionAlpha: 0.8, ...more };
        f.step(1 / 60, args);
        f.render({ W: 1376, H: 894, dpr: 2, chart, zoom: 1, picToDom, before, open: 2, taps: 8, ...args });
        return f.stats().shutScale;
      };
      const quick = sizeAt(0.6, 1), now = sizeAt(0.6, 0);
      assert.ok(quick > 0.6 && quick < 0.64, `${sig} (${chart}) at level 1 under a quick finger: ${quick}`);
      assert.ok(now >= 0.67, `${sig} (${chart}) at level 0: as it was (${now})`);
      // (the stroke slows: the size follows its smear alone, up again to the whole picture, and no lower than level 0's once the smear is short)
      const back = [0.6, 0.3, 0.15, 0.08, 0.04, 0.02, 0.01, 0.005, 0.0025, 0.0012, 0.0006].map((d) => sizeAt(d, 1));
      for (let i = 1; i < back.length; i++) assert.ok(back[i] >= back[i - 1] - 1e-9, `${sig} (${chart}): ${back.map((x) => x.toFixed(3)).join(' ')}`);
      assert.equal(back.at(-1), 1, `${sig} (${chart}): whole before the shutter closes`);
      // As it was under 10 px of smear, along the strip too, where the middle goes as far as any place; its far size from 60 px on, as a
      // slide of 0.2 has them on the disc, whose middle goes half as far; and that at once, as the hand sets out.
      for (const d of [0.015, chart === 'band' ? 0.035 : 0.0075]) assert.equal(sizeAt(d, 1), sizeAt(d, 0), `${sig} (${chart}): a slide of ${d}`);
      if (chart === 'disc') assert.ok(Math.abs(sizeAt(0.2, 1) - quick) < 1e-9, `${sig} (${chart}): a slide of 0.2 is drawn at ${sizeAt(0.2, 1).toFixed(3)}`);
      f.render({ W: 1376, H: 894, dpr: 2, chart, zoom: 1, picToDom, before: null, open: 0, taps: 0, tier: 1, gpuClass: 'tablet_high' });
      assert.equal(sizeAt(0.6, 1, 'tablet_high', { motionAlpha: 0.1 }), quick, `${sig} (${chart}): the first frame of a quick stroke`);
      assert.equal(sizeAt(0.6, 1), quick, `${sig} (${chart}): nothing of the frames before is remembered`);
      // The middle of the picture, where he looks, is seen sharp in a turn about it: the size is what it was, however fast the rest goes.
      for (const d of [0.05, 0.2, 0.6]) assert.equal(sizeAt(d, 1, 'tablet_high', null, turn), sizeAt(d, 0, 'tablet_high', null, turn), `${sig} (${chart}) turned by ${d}`);
      if (chart === 'band') {
        // (a slide across the strip that takes its ends 40 px takes its middle 7: the size keeps to what that hides)
        const cross = sizeAt(0.03, 1, 'tablet_high', null, across), along = sizeAt(0.17, 1);
        assert.ok(cross > 0.77 && along < 0.72, `${sig} (${chart}): ${cross.toFixed(3)} across the strip, ${along.toFixed(3)} along it`);
        assert.equal(sizeAt(0.6, 1, 'tablet_high', null, across), quick, `${sig} (${chart}): a quick finger across it`);
      }
      // Play after the stroke has no far size: the part grows back at once from what a short smear leaves. No other class of device has one.
      assert.ok(sizeAt(0.6, 1, 'tablet_high', { movingTouch: false, playing: true }) >= 0.67, `${sig} (${chart}) in Play`);
      assert.ok(sizeAt(0.6, 1, 'tablet_mid') >= 0.67, `${sig} (${chart}) on a weaker tablet`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

// Mon 28 Dec 2026: the picture of a card that is late gets softer a step at a time (plan-late.js, SOFTER), and every step is to spare the card
// something and to be the same picture. By the rules that go by so many pixels a moving picture of the half-plane had 1.9 times as many on an
// iPad at .8 of its size as at .85, and on a laptop's screen one had as many at .7 as whole.
test('a picture that is softer has fewer pixels in every motion, then a coarser ink, and the flow, the exposures and the passes of the whole one', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.fastShutter': true });
    /** An engine of a class with a view up: `at(step, tier, by, moving)` is what it draws with the picture so many steps softer and `by` further at every frame (0: at rest): how wide it is painted, its two grids, and all that is not to change. */
    const looksOf = (gpuClass, { isPhone, isTouch }, sig, chart, { W, H, dpr }) => {
      const env = createMockWebGL2Env({ fboFloatComplete: true });
      globalThis.screen = { width: W, height: H };
      globalThis.window = { innerWidth: W, innerHeight: H, matchMedia: () => ({ matches: isTouch }) };
      const f = createFluidGL(env.overlayCanvas, { gpuClass, isTouch, isPhone });
      f.setVisible(true);
      const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), { kind } = dom, E = kind === 'E' ? { subtype: euclidSubtype(m), scaleE: 240 } : null;
      f.setDomain(dom, { preserve: false, burst: false, chart });
      const picToDom = kind === 'S' ? { kind, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } : picToDomMatrix(m, dom);
      const back = {
        H: (d) => ({ ...picToDom, M: [0, 1, 2].flatMap((i) => [picToDom.M[3 * i] * Math.cosh(d) + picToDom.M[3 * i + 2] * Math.sinh(d), picToDom.M[3 * i + 1], picToDom.M[3 * i] * Math.sinh(d) + picToDom.M[3 * i + 2] * Math.cosh(d)]) }),
        E: (d) => ({ ...picToDom, Vi: picToDom.Vi.map((x, i) => x + (i === 2 ? d : 0)) }), S: (d) => ({ ...picToDom, view: [Math.cos(d), 0, Math.sin(d), 0, 1, 0, -Math.sin(d), 0, Math.cos(d)] }),
      }[kind];
      const frame = (softer, tier, by, moving) => {
        const args = { tier, gpuClass, isPhone, isTouch, ...moving };
        f.step(1 / 60, args);
        f.render({ W, H, dpr, chart, zoom: 1, picToDom, softer, ...E, before: by ? back(by) : null, open: by ? 2 : 0, taps: by ? 8 : 0, ...args });
      };
      const at = (...how) => {
        for (let k = 0; k < 2; k++) frame(how[0], how[1], 0, { movingTouch: false, motionAlpha: 0 });         // (at rest, where the grids are given)
        for (let k = 0; k < 2; k++) frame(...how);
        const drawn = env.events.drawArraysCalls;
        for (let k = 0; k < 2; k++) frame(...how);                    // (two: at level 1 the flow of a tablet's ball takes a step in every other one under a quick hand)
        const s = f.stats();
        return { width: env.createdCanvas.width * s.shutScale, ink: s.dyeRes, flow: s.simRes, taps: Math.max(s.shut?.taps || 0, s.flowTaps?.total || 0), draws: env.events.drawArraysCalls - drawn };
      };
      for (let k = 0; k < 12; k++) frame(0, 0, 0);                    // (an engine's first pictures have fewer passes)
      return { at, done: () => env.restore() };
    };
    const hand = (motionAlpha) => ({ movingTouch: true, motionAlpha });
    const motions = [['at rest', 0], ['under a slow hand', 0.02, hand(0.1)], ['under a quick one', 0.12, hand(0.5)], ['in a flick', 0.6, hand(1)], ['in Play', 0.12, { playing: true }]];
    const EVERY = [['*642', 'uhp'], ['3333', 'disc'], ['*642', 'band'], ['3333', 'klein'], ['2222', 'plane'], ['*332', 'globe']];
    for (const [gpuClass, flags, screen, tiers, views] of [
      ['tablet_high', { isPhone: false, isTouch: true }, { W: 1376, H: 894, dpr: 2 }, [0, 1], EVERY], ['tablet_high', { isPhone: false, isTouch: true }, { W: 747, H: 485.5, dpr: 2 }, [0], EVERY.slice(0, 2)],
      ['desktop_high', { isPhone: false, isTouch: false }, { W: 1512, H: 860, dpr: 2 }, [0], EVERY], ['mobile_mid', { isPhone: true, isTouch: true }, { W: 448, H: 780, dpr: 2.8 }, [0, 1], EVERY],
    ]) for (const [sig, chart] of views) {
      const engine = looksOf(gpuClass, flags, sig, chart, screen);
      try {
        for (const tier of tiers) for (const [how, by, moving] of motions) {
          const seen = SOFTER.map((_, step) => engine.at(step, tier, by, moving)), who = `${gpuClass}, ${sig} (${chart}, ${screen.W} by ${screen.H}) at level ${tier}, ${how}`;
          SOFTER.forEach(({ size, ink }, step) => {
            const now = seen[step], whole = seen[0];
            assert.ok(Math.abs(now.width / whole.width - size) < 0.02, `${who}: ${seen.map((x) => Math.round(x.width)).join(' ')} px wide`);
            assert.equal(now.ink, inkSide(whole.ink, ink), `${who}: the ink's side`);
            // (a shorter way in pixels may be laid in one pass, or in fewer moments: never in more)
            assert.ok(now.flow === whole.flow && now.taps <= whole.taps && now.draws <= whole.draws, `${who}, step ${step}: ${JSON.stringify([whole, now])}`);
          });
        }
      } finally { engine.done(); }
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
  }
});

// Wed 23 Dec 2026. A card that draws by tiles, as every Apple one does, reads a target back from memory at the beginning of a pass, but where
// the pass begins with a clear. Of the passes of his iPad's Jets at rest five in six began without one and painted over all they had read.
test('a pass that is not laid over a picture begins on an empty target, and a scene that is emptied at rest is painted at once', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags();
    clearForcedKnobs();
    setFlags({ 'perf.governor': true, 'fluid.fastShutter': true });
    globalThis.screen = { width: 1376, height: 894 };
    globalThis.window = { innerWidth: 1376, innerHeight: 894, matchMedia: () => ({ matches: true }) };
    Object.assign(env.gl, { LINEAR_MIPMAP_LINEAR: 0x2703, generateMipmap() {} });
    const card = watchPasses(env.gl);
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    f.setVisible(true);
    const c = Math.cos(0.1), s = Math.sin(0.1), C = Math.cosh(0.1), Sh = Math.sinh(0.1);
    const back = {
      H: (at) => ({ ...at, M: [0, 1, 2].flatMap((i) => [at.M[3 * i] * C + at.M[3 * i + 2] * Sh, at.M[3 * i + 1], at.M[3 * i] * Sh + at.M[3 * i + 2] * C]) }),
      E: (at) => ({ ...at, Vi: at.Vi.map((x, i) => x + (i === 2 ? 0.1 : 0)) }),
      S: (at) => ({ ...at, view: [c, 0, s, 0, 1, 0, -s, 0, c] }),
    };
    const jet = { color: [0.2, 0.6, 0.9], radius: 0.05, dyeRadius: 0.04, sparks: 4, sparkFrom: 0, sparkKick: 2, sparkSpread: 0.6, sparkRho: 0.05, sparkTint: [1, 1, 1] };
    const push = { H: { kind: 'H', copies: [{ q: [0, 0, 1], v: [1.5, -0.5] }] }, E: { kind: 'E', uv: [0.3, 0.6], v: [1, 0] }, S: { kind: 'S', splats: [{ p: [0, 0, 1], v: [1, 0, 0] }] } };
    let seen = 0;
    const watch = (sig, chart, zoom = 1, warm = 3) => {
      const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), kind = dom.kind;
      const at = kind === 'S' ? { kind, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } : picToDomMatrix(m, dom);
      const E = kind === 'E' ? { subtype: euclidSubtype(m), scaleE: 240 } : null;
      f.setDomain(dom, { preserve: false, burst: false, chart });
      let first = true;
      for (const [how, moving] of [['at rest', null], ['under a hand', { movingTouch: true, motionAlpha: 0.8 }], ['in Play', { playing: true, motionAlpha: 0.8 }], ['at rest again', null]]) {
        const args = { tier: 0, gpuClass: 'tablet_high', ...moving };
        const frame = () => {
          f.queueSplat({ ...push[kind], ...jet });
          f.step(1 / 60, args);
          f.render({ W: 1376, H: 894, dpr: 2, chart, zoom, picToDom: at, before: moving ? back[kind](at) : null, open: moving ? 2 : 0, taps: moving ? 8 : 0, ...E, ...args });
        };
        // (a surface's first frame makes its own tables, once: it is left out. The frames that make a view's tables are looked at)
        frame();
        if (first) { card.take(); first = false; }
        for (let i = 1; i < warm; i++) frame();
        const before = card.take();
        frame();
        const passes = card.take(), all = [...before, ...passes], says = `${sig}, ${chart} at ${zoom} times, ${how}`;
        assert.ok(passes.length > 8, `${says}: ${passes.length} passes`);
        const read = all.filter((p) => !p.cleared && !p.draws[0].over && !p.draws[0].box);
        const left = passes.filter((p) => !p.draws.length && String(p.size) === String(passes.at(-1).size));
        assert.equal(read.length, 0, `${says}: ${read.length} of ${all.length} passes read back what they paint over`);
        if (!moving) assert.equal(left.length, 0, `${says}: the scene is emptied and left`);
        seen++;
      }
    };
    for (const chart of [...CHARTS, ...CHARTS_MORE, 'log']) watch('*642', chart);
    for (const chart of ['disc', 'band']) for (const sig of ['3333', '23\u221e', '\u221e\u221ef']) watch(sig, chart);
    for (const chart of EUCLID_WALLPAPER_CHARTS) for (const sig of ['442', '*333']) watch(sig, chart);
    for (const chart of EUCLID_FRIEZE_CHARTS) watch('2*\u221e', chart);
    for (const chart of EUCLID_ROSETTE_CHARTS) watch('6\u2022', chart);
    for (const chart of SPHERE_CHARTS) watch('*532', chart, 1, 12);
    // (and with the zoom's own window over the picture)
    for (const [sig, chart] of [['3333', 'disc'], ['*642', 'uhp'], ['442', 'plane'], ['*532', 'globe']]) watch(sig, chart, 6, 40);
    assert.ok(seen > 120, `${seen} views`);
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

// Wed 23 Dec 2026: narrow jets take two steps of the flow to a frame, and their ink is laid in the second on what the first has just moved. The
// push stood between the two, into another target, and the card stored the ink's picture and loaded it again.
test('the ink of a frame of two steps is laid on in the pass that moved it, before the push', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true, shaders: [FLUID_SHADERS, { INK_H_FS, INK_E_FS }] });
  try {
    resetFlags();
    clearForcedKnobs();
    const card = watchPasses(env.gl);
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    f.setVisible(true);
    const narrow = { color: [0.2, 0.6, 0.9], radius: 0.012, dyeRadius: 0.012 };
    for (const [sig, ink, jet] of [
      ['*642', 'INK_H_FS', { kind: 'H', copies: [{ q: [0, 0, 1], v: [1.5, -0.5] }] }],
      ['442', 'INK_E_FS', { kind: 'E', uv: [0.3, 0.6], v: [1.5, -0.5] }],
    ]) {
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      for (let i = 0; i < 3; i++) {
        card.take();
        f.queueSplat({ ...jet, ...narrow });
        f.step(1 / 60, { tier: 0, gpuClass: 'tablet_high' });
      }
      const passes = card.take().map((p) => p.draws.map((d) => d.tag)), at = passes.findIndex((p) => p.includes(ink));
      assert.equal(passes.filter((p) => p.includes('ADVECT_DYE_FS')).length, 2, `${sig}: two steps`);
      assert.match(String(passes.filter((p) => p.includes(ink))), new RegExp(`^(ADVECT|MACCORMACK)_DYE_FS,${ink}$`), `${sig}: the ink in one pass with its moving`);
      assert.deepEqual(passes[at + 1], ['BATCH_SPLAT_VEL_FS'], `${sig}: and the push after it, before the flow is worked out`);
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    env.restore();
  }
});

test('the bloom is taken and laid on within the box of a round picture, beside which there is nothing, and over the whole of any other', () => {
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true, shaders: [FLUID_SHADERS, BLOOM_SHADERS] });
  try {
    resetFlags();
    clearForcedKnobs();
    globalThis.screen = { width: 1376, height: 894 };
    globalThis.window = { innerWidth: 1376, innerHeight: 894, matchMedia: () => ({ matches: true }) };
    const card = watchPasses(env.gl);
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'tablet_high', isTouch: true });
    f.setVisible(true);
    const m = makeModel(parseSignature('*642')), dom = buildFluidDomain(m), picToDom = picToDomMatrix(m, dom), W = 1376, H = 894, R = 0.47 * H;
    // (a disc in the middle, one with two sides off the screen, one that is off it, and one that is larger than it)
    const PLACES = [[W / 2, H / 2, R], [100, 60, R], [-2 * R, H / 2, R], [W + 2 * R, -2 * R, R], [W / 2, H / 2, 8 * R]];
    for (const chart of [...CHARTS, ...CHARTS_MORE, 'log']) {
      f.setDomain(dom, { preserve: false, burst: false, chart });
      for (const [cx, cy, Rpx] of PLACES) {
        for (let i = 0; i < 3; i++) {
          f.step(1 / 60, { tier: 0, gpuClass: 'tablet_high' });
          card.take();
          f.render({ W, H, dpr: 2, chart, zoom: 1, cx, cy, Rpx, picToDom, before: null, open: 0, taps: 0, tier: 0, gpuClass: 'tablet_high' });
        }
        const passes = card.take(), says = `${chart}, radius ${Rpx.toFixed(0)} about ${cx.toFixed(0)}, ${cy.toFixed(0)}`;
        assert.equal(passes.filter((p) => p.draws.some((d) => d.box)).length, chart === 'uhp' || chart === 'band' ? 0 : 2, `${says}: no other pass is kept to a box`);
        for (const tag of ['BLOOM_PREFILTER_FS', 'BLOOM_COMPOSITE_FS']) {
          const pass = passes.find((p) => p.draws.some((d) => d.tag === tag));
          assert.ok(pass && pass.cleared && pass.draws.length === 1, `${says}: ${tag} draws once, into an empty target`);
          const { box } = pass.draws[0], [w, h] = pass.size;
          if (chart === 'uhp' || chart === 'band') { assert.equal(box, null, `${says}: ${tag} over the whole`); continue; }
          // the box holds every pixel that the disc touches, and goes a few beyond them
          const at = [(cx - Rpx) / W * w, (1 - (cy + Rpx) / H) * h, (cx + Rpx) / W * w, (1 - (cy - Rpx) / H) * h];
          const cut = (x, most) => Math.max(0, Math.min(most, x)), far = 3 * w / 2237 + 3;
          assert.ok(box[2] >= 0 && box[3] >= 0, `${says}: ${tag} in ${box}`);
          if (at[2] < 0 || at[0] > w || at[3] < 0 || at[1] > h) { assert.equal(box[2] * box[3], 0, `${says}: ${tag} in ${box}`); continue; }
          const edges = [box[0], box[1], box[0] + box[2], box[1] + box[3]];
          const most = [w, h, w, h], out = [-1, -1, 1, 1];
          for (let i = 0; i < 4; i++) {
            const least = cut(at[i], most[i]), beyond = (edges[i] - least) * out[i];
            assert.ok(beyond >= 0 && beyond <= far, `${says}: ${tag} in ${box}, its side ${i} at ${edges[i]} of ${at[i].toFixed(1)}`);
          }
        }
      }
    }
  } finally {
    resetFlags();
    clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

test('the scene that is kept is that of the frame drawn last: a picture drawn without its glow keeps none, on the plane, the hyperbolic plane and a ball', () => {
  // (the pencil of the Jets takes its colour from it, fluid-paint.js. Until Sun 27 Dec 2026 a flat and a hyperbolic picture that had lost its glow, as a weak phone's does at its
  //  third level, or one of more than twelve million pixels, six on any but a strong desk, handed it the last one that had one)
  const prevWin = globalThis.window, prevScreen = globalThis.screen;
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  try {
    resetFlags(); clearForcedKnobs();
    globalThis.screen = { width: 1705, height: 1082 };
    globalThis.window = { innerWidth: 1705, innerHeight: 1082, matchMedia: () => ({ matches: false }) };
    const f = createFluidGL(env.overlayCanvas, { gpuClass: 'desktop_mid' });
    f.setVisible(true);
    for (const [sig, chart] of [['2222', 'plane'], ['*642', 'disc'], ['*532', 'globe']]) {
      const m = makeModel(parseSignature(sig)), dom = buildFluidDomain(m), picToDom = picToDomMatrix(m, dom);
      f.setDomain(dom, { preserve: false, burst: false, chart });
      const draw = (W, H) => { f.step(1 / 60, { tier: 0 }); assert.equal(f.render({ W, H, dpr: 2, chart, zoom: 1, picToDom, dark: true, before: null, open: 0, taps: 0, tier: 0 }), true, `${sig}: drawn`); return f.getSceneTex(); };
      for (let i = 0; i < 3; i++) draw(900, 700);
      assert.ok(draw(900, 700), `${sig}: a picture with its glow keeps the one before it`);
      setFlags({ 'fluid.bloom': false });
      assert.equal(draw(900, 700), null, `${sig}: one without keeps none`);
      setFlags({ 'fluid.bloom': true });
      assert.ok(draw(900, 700), `${sig}: and with the glow back it is there again`);
      assert.equal(f.getFidelityMetrics().bloomLevels > 0, true);
    }
  } finally {
    resetFlags(); clearForcedKnobs();
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevScreen === undefined) delete globalThis.screen; else globalThis.screen = prevScreen;
    env.restore();
  }
});

// The average of the ink's light is brighter than the ink where that is thin, and which of the two a pixel shows goes by how many cells of ink fall on it. Until Fri 25 Dec 2026 a level down, which makes the canvas
// smaller, had more of the average: his iPad's Jets were 8 % brighter from one picture to the next on 3333, in the middle of a stroke (QUEUE.md, item 56). And until Sun 27 Dec, as a
// zoom ended and the ink went back from 1,024 cells a side to 512, the Jets of 3333, ∗237 and ∗642 were 6 to 13 % darker from one picture to the next (item 62): the light goes over in a second of the print's own time now, and here, where no step is made, not at all.
test('the average of the ink\'s light is weighed by the window\'s pixels at level 0, at every level of every class, zoomed or not, in a picture that rests and in one that moves, and stays as it was in the picture in which the ink goes to another grid', () => {
  const env = createMockWebGL2Env({ fboFloatComplete: true });
  let dprNow = 0, told = null;                               // (the pixels to a CSS pixel that the program was told just before, and it)
  env.gl.uniform1f = (loc, v) => { if (loc?.name === 'uDpr') dprNow = v; else if (loc?.name === 'uCoarser') told = [dprNow, v]; };
  try {
    resetFlags(); clearForcedKnobs();
    for (const [gpuClass, W, H, dpr] of [['tablet_high', 1376, 894, 2], ['desktop_igpu', 1440, 900, 2], ['mobile_low', 412, 915, 2.6], ['mobile_mid', 412, 915, 2.6], ['desktop_high', 1705, 1082, 2], ['desktop_high', 1200, 900, 2]]) {
      const f = createFluidGL(env.overlayCanvas, { gpuClass }), m = makeModel(parseSignature('3333')), d = buildFluidDomain(m), p = picToDomMatrix(m, d);
      f.setVisible(true); f.setDomain(d, { preserve: false, burst: false });
      const sizes = new Set(), grids = new Set();
      let by = 0;
      for (const [tier, drsScale, zoom] of [[0, 1, 1], [0, 1, 2.4], [0, 1, 1], [1, 1, 1], [2, 1, 1], [2, 1, 2.4], [3, 0.62, 1]]) for (const moves of [null, { before: { ...p, M: mul(tx(0.02), p.M) }, open: 1, taps: 6, movingTouch: true, motionAlpha: 0.8 }]) {
        told = null;
        f.render({ W, H, dpr, chart: 'disc', picToDom: p, dark: true, tier, drsScale, zoom, gpuClass, ...moves });
        const where = `${gpuClass}, ${W} wide, level ${tier}, ${zoom} times, ${moves ? 'moving' : 'at rest'}`, grid = f.stats().dyeRes;
        assert.ok(told, `${where}: the picture is told it`);
        const [has, coarser] = told, cells = (grid / has) * 2 ** -coarser;
        // (how the light goes over to the new grid, and what it rests at there: test/riemann-light.test.js)
        if (!by) { by = grid / has; assert.equal(coarser, 0, `${where}: to the last bit`); }
        sizes.add(f.getFidelityMetrics().wPx); grids.add(grid);
        assert.ok(Math.abs(Math.log2(cells / by)) < 2e-3, `${where}: ${cells.toFixed(1)} cells of ink to a pixel, by which it is weighed, and ${by.toFixed(1)} at first`);
      }
      assert.ok(sizes.size > 1 && grids.size > 1, `${gpuClass}: a level makes the canvas smaller, and the ink's grid, or nothing is tried here (${[...grids]})`);
      f.dispose?.();
    }
  } finally {
    resetFlags();
    env.restore();
  }
});

// Wed 23 Dec 2026: where many copies fall on a pixel the light of the ink is averaged, and there the ink itself is neither read nor shaded. The
// average covers it whole from one level of the coarser copies on; and the relief of a pixel that is seen goes by the ink of those beside it.
test('the ink is left unread only where the average of its light covers it whole, at a pixel and at those beside it', () => {
  for (const label of ['DISPLAY_H_FS', 'DISPLAY_H_FAST_FS', 'DISPLAY_CACHED_H_FS']) {
    const src = stripComments(FLUID_SHADERS[label]);
    const covers = /float lodW = smoothstep\(([\d.]+), ([\d.]+), lod - uCoarser\)/.exec(src), left = /return lod - uCoarser - fwidth\(lod\) >= ([\d.]+) && ([^;]*);/.exec(src);
    assert.ok(covers && left, `${label}: both levels stand in it`);
    assert.equal(left[1], covers[2], `${label}: the ink is left where its average has all the weight`);
    for (const need of ['uHasLinMip > 0.5', 'uUseMip > 0.5', 'uOverlay <= 0.5', 'uHasFunnel == 0']) assert.ok(left[2].includes(need), `${label}: and where there is an average (${need})`);
    // the ink's reading stands behind the question, and so does the fine window's
    const asked = src.indexOf('onlyLightH(lod) &&'), read = src.indexOf('sampleDyeClampedLod(uDye', asked), child = src.indexOf('applyHypChild(dye, pos', asked);
    assert.ok(asked > 0 && read > asked && child > read, `${label}: asked before it is read`);
    assert.equal(src.slice(0, asked).split('sampleDyeClampedLod(uDye').length, 1, `${label}: not read before`);
    // (and the question that the shading of the ink stands behind asks after the relief's slopes, so that no pixel of a quad leaves its own out)
    assert.match(src, /float dy = dFdy\(relief\);\s*vec3 col = groundShaded;\s*if \(inkAmt > 1e-4 \|\| abs\(dx\) \+ abs\(dy\) > 1e6\)/, `${label}: the slopes are worked out before the question`);
  }
});
