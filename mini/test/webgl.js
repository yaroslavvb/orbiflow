// A stand-in for WebGL 2, on which the renderer runs in Node. It draws nothing. But
// it reads the text of a program, and lists the uniforms that its main() can reach, as a
// driver does. It refuses a text that is no GLSL, a name that nobody declares, a value that does not fit, a
// texture that is read while it is drawn into, and more textures than a phone takes.
import assert from 'node:assert/strict';
import { encode } from '../viewer/link.js';
import { uniformsOf } from './glsl.js';
import { stand } from './kit.js';

globalThis.devicePixelRatio = 2;
const samplers = { sampler2D: 'SAMPLER_2D', sampler2DArray: 'SAMPLER_2D_ARRAY' };
const types = { float: 'FLOAT', int: 'INT', mat3: 'FLOAT_MAT3', ...samplers };
const lengths = { FLOAT_MAT3: 9, FLOAT_VEC2: 2, FLOAT_VEC3: 3, FLOAT_VEC4: 4 };
// What linking makes of the text of a shader.
function linked(code) {
  if (!/void main\(/.test(code) || /gl_VertexID/.test(code)) return { uniforms: [], fault: '' };
  try {
    const uniforms = uniformsOf(code);
    return {
      uniforms: uniforms.map((u) => ({ ...u, type: types[u.type] ?? 'FLOAT_' + u.type.toUpperCase() })),
    };
  } catch ({ message }) {
    return { uniforms: [], fault: message };
  }
}

export function screen() {
  const canvas = { width: 300, height: 150 };
  const live = {};
  const bound = [];
  let made = 0;
  let drawn = 0;
  let program, target, unit;
  function fill({ name, type, size }, value) {
    const each = lengths[type] ?? 1;
    assert.ok([...value].every(Number.isFinite), `${name} is not a number`);
    assert.ok(
      value.length % each === 0 && value.length <= each * size,
      `${name} has ${value.length} numbers`,
    );
    // A program keeps the numbers that it was given for the surface before. No count stands beside
    // the walls, so all places of their list have to be filled.
    assert.ok(name !== 'walls' || value.length === each * size, 'the walls of the surface before stay');
  }
  const known = {
    drawingBufferWidth: 1,
    drawingBufferHeight: 1,
    getExtension: (name) => (name.includes('timer') ? null : {}),
    shaderSource: (shader, code) => (shader.code = code),
    getShaderInfoLog: ({ code }) => linked(code).fault,
    attachShader: (program, { code }) => Object.assign(program, linked(code)),
    getProgramParameter: ({ uniforms, fault }, what) => (what === 'LINK_STATUS' ? !fault : uniforms.length),
    getActiveUniform: ({ uniforms }, i) => uniforms[i],
    getUniformLocation: ({ uniforms }, name) => uniforms.find((u) => u.name === name),
    useProgram: (next) => (program = next),
    bindFramebuffer: (_, buffer) => (target = buffer),
    framebufferTexture2D: (_, __, ___, texture) => (target.texture = texture),
    framebufferTextureLayer: (_, __, texture) => (target.texture = texture),
    activeTexture: (n) => (unit = n),
    bindTexture: (_, texture) => (bound[unit] = texture),
    uniform1i: (at, n) => (at.unit = n),
    uniformMatrix3fv: (at, _, value) => fill(at, value),
    drawArrays() {
      drawn++;
      const textures = program.uniforms.filter((u) => u.type.startsWith('SAMPLER'));
      // WebGL promises sixteen textures for a shader, and a phone has thirteen.
      assert.ok(textures.length <= 13, `${textures.length} textures are too many for a phone`);
      for (const { name, unit } of textures)
        assert.ok(!target?.texture || bound['TEXTURE0' + unit] !== target.texture, name + ' is drawn into');
    },
  };
  for (const kind of ['Texture', 'Framebuffer', 'Shader', 'Program']) {
    known['create' + kind] = () => (made++, (live[kind] = (live[kind] ?? 0) + 1), {});
    known['delete' + kind] = (object) => {
      assert.ok(!object.deleted, 'deleted twice: ' + kind);
      live[kind]--;
      object.deleted = true;
    };
  }
  for (const n of ['1f', '1i', '2f', '3f', '4f']) known[`uniform${n}v`] = fill;
  // A constant is its own name, and any other call does nothing.
  const gl = new Proxy(known, {
    get: (all, name) => all[name] ?? (/^[A-Z\d_]+$/.test(name) ? name : () => ({})),
  });
  canvas.getContext = () => gl;
  return { canvas, made: () => made, live: () => ({ ...live }), drawn: () => drawn };
}

// The first picture of a view, at rest or on its way, ready to draw.
export const picture = (state, moving = true) =>
  stand(encode({ ...state, playing: moving, rate: 16, marks: true })).step();
