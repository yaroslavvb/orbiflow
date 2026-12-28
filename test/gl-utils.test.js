import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { askAhead, bindTex2D, bindUniforms, compileProgramBatch, deletePrograms, finalizeReadyBatch, limitsOf, probeFormat, setAnisotropy, stageProgramSpec, stageProgramSpecs, withFacts } from '../src/gl-utils.js';
import { createMockGl } from './_gl-mock.js';

function createRecorderGl() {
  const calls = [];
  const rec = (name) => (...args) => calls.push([name, ...args]);
  const { gl, events } = createMockGl({
    own: () => ({
      activeTexture: rec('activeTexture'),
      bindTexture: rec('bindTexture'),
      uniform1f: rec('uniform1f'),
      uniform1i: rec('uniform1i'),
      uniform1fv: rec('uniform1fv'),
      uniform1iv: rec('uniform1iv'),
      uniform2f: rec('uniform2f'),
      uniform2fv: rec('uniform2fv'),
      uniform2i: rec('uniform2i'),
      uniform2iv: rec('uniform2iv'),
      uniform3f: rec('uniform3f'),
      uniform3fv: rec('uniform3fv'),
      uniform4f: rec('uniform4f'),
      uniform4fv: rec('uniform4fv'),
      uniformMatrix3fv: rec('uniformMatrix3fv'),
      deleteProgram: (p) => { events.deletedPrograms++; calls.push(['deleteProgram', p]); },
    }),
  });
  return { gl, events, calls };
}

test('bindUniforms dispatches scalars, bools, textures, attachables, single & array vectors, and mat3', () => {
  const { gl, calls } = createRecorderGl();
  const progObj = {
    prog: {},
    u: {
      uF: { n: 'uF' },
      uI: { n: 'uI' },
      uB: { n: 'uB' },
      uIArr: { n: 'uIArr' },
      uAttach: { n: 'uAttach' },
      uTex: { n: 'uTex' },
      uTexUnit: { n: 'uTexUnit' },
      uV2: { n: 'uV2' },
      uV2Arr: { n: 'uV2Arr' },
      uV3: { n: 'uV3' },
      uV3Arr: { n: 'uV3Arr' },
      uV4: { n: 'uV4' },
      uV4Arr: { n: 'uV4Arr' },
      uIV2: { n: 'uIV2' },
      uIV2Arr: { n: 'uIV2Arr' },
      uM3: { n: 'uM3' },
      uFArr: { n: 'uFArr' },
      uWrapI: { n: 'uWrapI' },
      uNull: null,
    },
    types: {
      uF: gl.FLOAT,
      uI: gl.INT,
      uB: gl.BOOL,
      uIArr: gl.INT,
      uAttach: gl.SAMPLER_2D,
      uTex: gl.SAMPLER_2D,
      uTexUnit: gl.SAMPLER_2D,
      uV2: gl.FLOAT_VEC2,
      uV2Arr: gl.FLOAT_VEC2,
      uV3: gl.FLOAT_VEC3,
      uV3Arr: gl.FLOAT_VEC3,
      uV4: gl.FLOAT_VEC4,
      uV4Arr: gl.FLOAT_VEC4,
      uIV2: gl.INT_VEC2,
      uIV2Arr: gl.INT_VEC2,
      uM3: gl.FLOAT_MAT3,
      uFArr: gl.FLOAT,
    },
  };

  const attached = [];
  const mat = new Float32Array(9);
  const v2Arr = new Float32Array([1, 2, 3, 4]);
  const v3Arr = new Float32Array([1, 2, 3, 4, 5, 6]);
  const v4Arr = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const iv2Arr = new Int32Array([1, 2, 3, 4]);
  const iArr = new Int32Array([1, 2]);
  const fArr = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5]);

  bindUniforms(gl, progObj, {
    uF: 1.5,
    uI: 3,
    uB: true,
    uIArr: iArr,
    uAttach: { attach: (u) => { attached.push(u); return u; } },
    uTex: { tex: 'T0' },
    uTexUnit: { tex: 'T5', unit: 5 },
    uV2: [1, 2],
    uV2Arr: v2Arr,
    uV3: [1, 2, 3],
    uV3Arr: v3Arr,
    uV4: [1, 2, 3, 4],
    uV4Arr: v4Arr,
    uIV2: [7, 8],
    uIV2Arr: iv2Arr,
    uM3: mat,
    uFArr: fArr,
    uWrapI: { i: 9 },
    uAbsent: 42,
    uNull: 42,
  });

  assert.deepEqual(attached, [0]);
  assert.deepEqual(calls, [
    ['uniform1f', progObj.u.uF, 1.5],
    ['uniform1i', progObj.u.uI, 3],
    ['uniform1i', progObj.u.uB, 1],
    ['uniform1iv', progObj.u.uIArr, iArr],
    ['uniform1i', progObj.u.uAttach, 0],
    ['activeTexture', gl.TEXTURE0 + 1],
    ['bindTexture', gl.TEXTURE_2D, 'T0'],
    ['uniform1i', progObj.u.uTex, 1],
    ['activeTexture', gl.TEXTURE0 + 5],
    ['bindTexture', gl.TEXTURE_2D, 'T5'],
    ['uniform1i', progObj.u.uTexUnit, 5],
    ['uniform2f', progObj.u.uV2, 1, 2],
    ['uniform2fv', progObj.u.uV2Arr, v2Arr],
    ['uniform3f', progObj.u.uV3, 1, 2, 3],
    ['uniform3fv', progObj.u.uV3Arr, v3Arr],
    ['uniform4f', progObj.u.uV4, 1, 2, 3, 4],
    ['uniform4fv', progObj.u.uV4Arr, v4Arr],
    ['uniform2i', progObj.u.uIV2, 7, 8],
    ['uniform2iv', progObj.u.uIV2Arr, iv2Arr],
    ['uniformMatrix3fv', progObj.u.uM3, false, mat],
    ['uniform1fv', progObj.u.uFArr, fArr],
    ['uniform1i', progObj.u.uWrapI, 9],
  ]);
});

test('withFacts writes a uniform into a shader\'s text as what it is, wherever it is told, and leaves alone what the text has not', () => {
  const text = 'uniform float uOpen;\nuniform int uTaps; // how many\nuniform int uTapsMost;\nuniform float uTapW[24];\nvoid main() { if (uTaps > 1) return; }';
  assert.equal(withFacts(text, { uTaps: '0', uOpen: '0.0', uNone: '1', uTapW: '0.0' }), 'const float uOpen = 0.0;\nconst int uTaps = 0; // how many\nuniform int uTapsMost;\nuniform float uTapW[24];\nvoid main() { if (uTaps > 1) return; }');
  assert.equal(withFacts(text, {}), text);
});

test('bindTex2D, finalizeReadyBatch, and deletePrograms work cleanly', () => {
  const { gl, events, calls } = createRecorderGl();
  assert.equal(bindTex2D(gl, 'TEX', 3), 3);
  assert.deepEqual(calls.slice(0, 2), [
    ['activeTexture', gl.TEXTURE0 + 3],
    ['bindTexture', gl.TEXTURE_2D, 'TEX'],
  ]);

  const { gl: pGl, finishCompile } = createMockGl({ ext: 'parallel', parallel: true, completion: true });
  const ext = pGl.getExtension('KHR_parallel_shader_compile');
  const batch = [stageProgramSpec(pGl, ['void main(){}', 'uniform highp vec2 uA; void main(){}'])];
  assert.equal(finalizeReadyBatch(pGl, batch, ext), null);
  finishCompile();
  const ready = finalizeReadyBatch(pGl, batch, ext);
  assert.equal(ready.length, 1);
  assert.equal(ready[0].types.uA, pGl.FLOAT_VEC2);

  deletePrograms(gl, [null, ready[0], { prog: null }, 'RAW_PROG']);
  assert.equal(events.deletedPrograms, 2);
});

test('where one program of a list cannot be begun, those that were begun are let go', () => {
  const spec = ['void main(){}', 'void main(){}'];
  for (const [name, begin] of [['begun side by side', stageProgramSpecs], ['made at once', compileProgramBatch]]) {
    const { gl, events } = createMockGl({ parallel: true, completion: true }), make = gl.createProgram;
    let made = 0;
    gl.createProgram = () => (++made === 3 ? null : make());
    assert.throws(() => begin(gl, [spec, spec, spec, spec]), /createProgram/, name);
    assert.equal(made, 3, `${name}: none is begun after it`);
    assert.equal(events.deletedPrograms, 2, `${name}: the two before it are deleted`);
  }
  const { gl, events } = createMockGl({ parallel: true, completion: true });
  assert.equal(stageProgramSpecs(gl, [spec, spec]).length, 2);
  assert.equal(events.deletedPrograms, 0);
});

// His ask of Wed 23 Dec 2026, 12:40 ("drops in frames, hitches"): a limit or an extension asked for at a painter's first use waited until
// the card was through with every program that was being made on any canvas, up to a second.
test('what a painter wants to know of its card is asked as its context opens, and by no painter after that', () => {
  const asked = [], { gl } = createMockGl({ own: () => ({
    MAX_TEXTURE_SIZE: 0x0d33, texParameterf() {},
    getParameter: (what) => { asked.push(what); return what === 0x0d33 ? 8192 : what === 0x84ff ? 16 : 0; },
    getExtension: (name) => { asked.push(name); return name === 'EXT_texture_filter_anisotropic' ? { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff, TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe } : null; },
  }) });
  assert.equal(askAhead(gl), gl);
  assert.ok(asked.includes('EXT_color_buffer_float') && asked.includes('KHR_parallel_shader_compile') && asked.includes(0x84ff));
  asked.length = 0;
  assert.deepEqual(limitsOf(gl), { side: 8192, slant: 16 });
  setAnisotropy(gl, gl.TEXTURE_2D, { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe }, 4);
  assert.deepEqual(asked, []);
  assert.equal(askAhead(null), null);

  // (with its options a context is opened; without them the one that is there is meant. draw-beside.js is a tool's, for two pictures
  // side by side, and chain-gl.js looks whether the Surface's is there)
  const src = new URL('../src/', import.meta.url), left = [];
  for (const file of fs.readdirSync(src).filter((f) => f.endsWith('.js') && f !== 'draw-beside.js')) {
    const text = fs.readFileSync(new URL(file, src), 'utf8');
    for (const { index } of text.matchAll(/getContext\('webgl2', /g)) {
      if (!/askAhead\(/.test(text.slice(index - 60, index + 900)) && !/canUse = !!/.test(text.slice(index - 30, index))) left.push(file);
    }
  }
  assert.deepEqual(left, []);
});

// (a card that goes down as the page opens takes the context with it, and says of a lost one that it can draw into nothing. The fluid asks again as it comes back, and went without its half floats for that whole visit)
test('what the card can draw into is asked once of a context, and again of one that was lost as it was asked', () => {
  let lost = true, asked = 0;
  const { gl } = createMockGl({ own: () => ({ isContextLost: () => lost, FRAMEBUFFER_COMPLETE: 0x8cd5, checkFramebufferStatus: () => { asked++; return lost ? 0x8cdd : 0x8cd5; } }) }), can = () => probeFormat(gl, 1, 2, 3, 4);
  assert.equal(can(), false);
  lost = false;
  assert.deepEqual([can(), can(), asked], [true, true, 2]);
});
