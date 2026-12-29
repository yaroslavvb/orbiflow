// A stand-in for WebGL 2, on which the renderer runs in Node. It draws nothing. But
// it reads from the text of a program which uniforms its main() can reach, as a
// driver lists them, and refuses a name that nobody declares, a value that does not fit, a
// texture that is read while it is drawn into, and more textures than a card may have.
import assert from 'node:assert/strict';
import { pictureOf } from '../viewer/picture.js';
import { stand } from './kit.js';

globalThis.devicePixelRatio = 2;
const types = { float: 'FLOAT', int: 'INT', mat3: 'FLOAT_MAT3', sampler2D: 'SAMPLER_2D' };
const lengths = { FLOAT_MAT3: 9, FLOAT_VEC2: 2, FLOAT_VEC3: 3, FLOAT_VEC4: 4 };
function uniformsOf(source) {
  const code = source.replace(/\/\/.*/g, '');
  const words = (text) => text.match(/[A-Za-z_]\w*/g) ?? [];
  const bare = (text) => (/\(/.test(text) ? bare(text.replace(/\([^()]*(\)|$)/g, '')) : text);
  const reads = {};
  for (const { 0: head, 1: name, 2: args, index } of code.matchAll(
    /\w+\s+(?!if|for)(\w+)\(([^()]*)\)\s*\{/g,
  )) {
    let end = index + head.length;
    for (let depth = 1; depth; end++) depth += { '{': 1, '}': -1 }[code[end]] ?? 0;
    const body = code.slice(index + head.length, end);
    // An argument or a variable hides a uniform of the same name.
    const own = args.split(',').map((arg) => words(arg).at(-1));
    for (const [, list] of body.matchAll(/\b(?:float|int|bool|[ib]?vec\d|mat\d) ([^;]*)/g))
      own.push(
        ...bare(list)
          .split(',')
          .map((variable) => words(variable)[0]),
      );
    (reads[name] ??= []).push(words(body).filter((word) => !own.includes(word)));
  }
  // Only a compiler knows which of two functions with one name is meant.
  const reached = new Set(['main']);
  for (const word of reached) if (reads[word]?.length === 1) reads[word][0].forEach((w) => reached.add(w));
  const [, walls, tiles] = code.match(/int WALLS = (\d+), TILES = (\d+)/) ?? [];
  const sizeOf = Function('text', 'WALLS', 'TILES', 'max', 'return eval(text)');
  return [...code.matchAll(/uniform (\w+) ([^;]+);/g)]
    .flatMap(([, type, names]) =>
      [...names.matchAll(/(\w+)(?:\[([^\]]+)\])?/g)].map(([, name, size]) => ({
        name,
        type: types[type] ?? 'FLOAT_' + type.toUpperCase(),
        size: size ? sizeOf(size, +walls, +tiles, Math.max) : 1,
      })),
    )
    .filter(({ name }) => reached.has(name));
}

// The names in a text that nobody declares. Those of the language itself are listed here, as far
// as our shaders use them.
const language =
  'uniform const in out inout struct if else for return break continue discard true false ' +
  'abs acos acosh asin asinh atan atanh ceil clamp cos cosh cross dFdx dFdy distance dot exp floor fract ' +
  'fwidth inversesqrt length log log2 max min mix mod normalize pow round sign sin sinh smoothstep ' +
  'sqrt step tanh texelFetch texture textureGrad textureLod textureSize gl_FragCoord gl_Position gl_VertexID';
function strangersIn(source) {
  const code = source.replace(/\/\/.*|^\s*(#|precision).*/gm, '');
  const structs = [...code.matchAll(/struct (\w+)/g)].map(([, name]) => name);
  const type = ['float|int|bool|void|[ib]?vec\\d|mat\\d(x\\d)?|sampler2D', ...structs].join('|');
  const flat = (text) =>
    /[([]/.test(text) ? flat(text.replace(/\([^()]*(\)|$)|\[[^[\]]*(\]|$)/g, '')) : text;
  const declared = new Set(language.split(' '));
  for (const { index } of code.matchAll(RegExp(`(?<=\\b(${type})\\s+)[A-Za-z_]`, 'g')))
    for (const name of flat(/[^;{]*/.exec(code.slice(index))[0]).split(','))
      declared.add(/\w+/.exec(name)?.[0]);
  const names = new Set(code.match(/(?<![.\w])[A-Za-z_]\w*/g));
  return [...names].filter((name) => !declared.has(name) && !RegExp(`^(${type})$`).test(name));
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
    getShaderInfoLog: ({ code }) => 'nobody declares ' + strangersIn(code),
    attachShader: (program, { code }) =>
      Object.assign(program, { uniforms: uniformsOf(code), whole: !strangersIn(code).length }),
    getProgramParameter: ({ uniforms, whole }, what) => (what === 'LINK_STATUS' ? whole : uniforms.length),
    getActiveUniform: ({ uniforms }, i) => uniforms[i],
    getUniformLocation: ({ uniforms }, name) => uniforms.find((u) => u.name === name),
    useProgram: (next) => (program = next),
    bindFramebuffer: (_, buffer) => (target = buffer),
    framebufferTexture2D: (_, __, ___, texture) => (target.texture = texture),
    activeTexture: (n) => (unit = n),
    bindTexture: (_, texture) => (bound[unit] = texture),
    uniform1i: (at, n) => (at.unit = n),
    uniformMatrix3fv: (at, _, value) => fill(at, value),
    drawArrays() {
      drawn++;
      const samplers = program.uniforms.filter((u) => u.type === 'SAMPLER_2D');
      assert.ok(samplers.length <= 16, 'a card may have no more than 16 textures for a shader');
      for (const { name, unit } of samplers)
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

// The view of a link, at rest or on its way, as a picture that is ready to draw.
export function picture(state, moving = true) {
  Object.assign(state, { playing: moving, rate: 16, marks: true, preview: 0 });
  const { eye } = stand(state);
  const shot = eye.expose(1 / 60);
  return pictureOf(state, shot, { delta: 1 / 60, time: 1, zoom: 1, hash: '' });
}
