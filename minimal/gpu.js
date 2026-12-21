// One owner per set of fields or display program. Build the replacement
// completely before releasing any resources still in use by the viewer.
import { transpose } from './math.js';

const triangle = `#version 300 es
out vec2 uv;
void main() {
  vec2 p[3]=vec2[3](vec2(0,0),vec2(2,0),vec2(0,2));
  uv=p[gl_VertexID];
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
const preamble = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp int;
in vec2 uv;
out vec4 result;
`;

export function gpu(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl?.getExtension('EXT_color_buffer_float'))
    throw Error('WebGL 2 with floating point targets is required.');
  const T = gl.TEXTURE_2D,
    F = gl.FRAMEBUFFER,
    releases = [];
  function own(type) {
    const object = gl['create' + type]();
    if (!object) throw Error('GPU allocation failed for ' + type);
    releases.push(() => gl['delete' + type](object));
    return object;
  }
  function allocate(min, mag) {
    const handle = own('Texture');
    gl.bindTexture(T, handle);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, mag);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(T, axis, gl.CLAMP_TO_EDGE);
    return handle;
  }
  function texture(source) {
    const texture = allocate(gl.LINEAR, gl.LINEAR);
    gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    return { texture };
  }
  function field(size, { lookup, mipmaps } = {}) {
    const sampler = lookup ? gl.NEAREST : gl.LINEAR;
    const texture = allocate(mipmaps ? gl.LINEAR_MIPMAP_LINEAR : sampler, sampler);
    // A rounded address reused at every step looks like a current.
    gl.texStorage2D(
      T,
      mipmaps ? Math.floor(Math.log2(size)) + 1 : 1,
      lookup ? gl.RGBA32F : gl.RGBA16F,
      size,
      size,
    );
    const buffer = own('Framebuffer');
    gl.bindFramebuffer(F, buffer);
    gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
    if (gl.checkFramebufferStatus(F) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Cannot allocate ' + size + '² simulation field.');
    return { texture, buffer, size };
  }
  function filter(field) {
    gl.bindTexture(T, field.texture);
    gl.generateMipmap(T);
  }
  function compile(type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw Error(log);
    }
    return shader;
  }

  const setters = new Map([
    [gl.FLOAT, 'uniform1f'],
    [gl.INT, 'uniform1i'],
    [gl.FLOAT_VEC2, 'uniform2fv'],
    [gl.FLOAT_VEC3, 'uniform3fv'],
    [gl.FLOAT_VEC4, 'uniform4fv'],
  ]);
  // Reflection happens once, when the pass is built. Optional uniforms
  // removed by the shader compiler never appear in the list.
  function bindings(program, defaults) {
    let next = 0;
    return Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) }, (_, i) => {
      const { type, name } = gl.getActiveUniform(program, i);
      const at = gl.getUniformLocation(program, name),
        key = name.split('[')[0];
      const unit = type === gl.SAMPLER_2D ? next++ : null;
      return (args) => {
        const value = args[key] ?? defaults[key];
        if (value == null) throw Error('Missing uniform ' + key);
        if (unit !== null) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(T, value.texture);
          gl.uniform1i(at, unit);
        } else if (type === gl.FLOAT_MAT3) {
          const matrices = typeof value[0] === 'number' ? [value] : value;
          gl.uniformMatrix3fv(at, false, matrices.flatMap(transpose));
        } else gl[setters.get(type)](at, value);
      };
    });
  }
  function pass(fragment, defaults = {}) {
    const program = own('Program');
    for (const [type, source] of [
      [gl.VERTEX_SHADER, triangle],
      [gl.FRAGMENT_SHADER, preamble + fragment],
    ]) {
      const shader = compile(type, source);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const bind = bindings(program, defaults);
    return (target, args = {}) => {
      if (!target) {
        const [w, h] = args.size.map((n) => Math.round(n * args.dpr));
        if (w !== canvas.width) canvas.width = w;
        if (h !== canvas.height) canvas.height = h;
      }
      gl.bindFramebuffer(F, target?.buffer ?? null);
      gl.viewport(0, 0, target?.size ?? canvas.width, target?.size ?? canvas.height);
      gl.useProgram(program);
      for (const set of bind) set(args);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }
  function dispose() {
    while (releases.length) releases.pop()();
  }
  return { gl, pass, field, filter, texture, dispose };
}
