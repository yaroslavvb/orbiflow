// An owner of programs, textures and buffers, which releases them together.
// The display has one and so does the memory of a print. A field can go
// earlier, when another takes its place.
import { pictureHz } from '../clock.js';

const triangle = `#version 300 es
out vec2 uv;
void main() {
  uv = 2.*vec2(gl_VertexID & 1,gl_VertexID >> 1);
  gl_Position = vec4(uv*2.-1.,0.,1.);
}`;
const preamble = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp int;
in vec2 uv;
out vec4 result;
// From a color of the screen, in sRGB, to the light that it gives, and back.
vec3 lightOf(vec3 c) { return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 colorOf(vec3 l) { return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
`;

// WebKit fills the alpha of an opaque canvas anew for every picture, and holds it while we
// draw. That took a tenth of the time at 120 pictures a second. Ours is one in any case.
const alpha = pictureHz > 60;
const options = { alpha, antialias: false, powerPreference: 'high-performance' };
export function gpu(canvas) {
  const gl = canvas.getContext('webgl2', options);
  if (!gl?.getExtension('EXT_color_buffer_float'))
    throw Error('WebGL 2 with floating point targets is required.');
  const T = gl.TEXTURE_2D;
  const F = gl.FRAMEBUFFER;
  const owned = new Map(); // each object with its type
  function own(type, ...args) {
    const object = gl['create' + type](...args);
    if (!object) throw Error('GPU allocation failed for ' + type);
    owned.set(object, type);
    return object;
  }
  function free(object) {
    gl['delete' + owned.get(object)](object);
    owned.delete(object);
  }
  // A field has half floats unless it asks for something else. Not every device
  // can filter full ones.
  function field(width, height, { format = 'RGBA16F', mipmaps } = {}) {
    const texture = own('Texture');
    const buffer = own('Framebuffer');
    const sampler = format === 'RGBA32F' ? gl.NEAREST : gl.LINEAR;
    gl.bindTexture(T, texture);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, sampler);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : sampler);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texStorage2D(T, mipmaps ? Math.floor(Math.log2(width)) + 1 : 1, gl[format], width, height);
    gl.bindFramebuffer(F, buffer);
    gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
    const release = () => [buffer, texture].forEach(free);
    return { width, height, texture, buffer, release };
  }
  // Two pictures between passes, so fine beside the canvas. They keep light, in the eight
  // bits of a screen, and are made again when the canvas has another size.
  const kept = {};
  function offscreen(fine) {
    const [width, height] = [canvas.width, canvas.height].map((n) => Math.round(fine * n));
    const sheets = kept[fine];
    if (sheets?.[0].width === width && sheets[0].height === height) return sheets;
    sheets?.forEach((sheet) => sheet.release());
    return (kept[fine] = [0, 1].map(() => field(width, height, { format: 'SRGB8_ALPHA8' })));
  }
  function mipmap(field) {
    gl.bindTexture(T, field.texture);
    gl.generateMipmap(T);
  }

  const setters = {
    [gl.FLOAT]: 'uniform1fv',
    [gl.INT]: 'uniform1iv',
    [gl.FLOAT_VEC2]: 'uniform2fv',
    [gl.FLOAT_VEC3]: 'uniform3fv',
    [gl.FLOAT_VEC4]: 'uniform4fv',
  };
  function attach(program, type, code) {
    const shader = own('Shader', type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  // A pass fills a field, the picture between two passes or the canvas. It takes each
  // uniform by name from the draw or its own constants. An empty list stays zero.
  function pass(fragment, constants) {
    const program = own('Program');
    attach(program, gl.VERTEX_SHADER, triangle);
    attach(program, gl.FRAGMENT_SHADER, preamble + fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    // Ask the program once which uniforms it has. Those that the shader never reads
    // are not among them.
    const uniforms = Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) }, (_, i) => {
      const { type, name } = gl.getActiveUniform(program, i);
      return { type, key: name.split('[')[0], at: gl.getUniformLocation(program, name) };
    });
    return (target, values) => {
      const { buffer = null, width, height } = target ?? canvas;
      gl.bindFramebuffer(F, buffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      let unit = 0;
      for (const { type, key, at } of uniforms) {
        const value = values[key] ?? constants[key];
        if (value == null) throw Error('Missing uniform ' + key);
        if (value.length === 0) continue;
        if (type === gl.SAMPLER_2D) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(T, value.texture);
          gl.uniform1i(at, unit++);
        } else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, true, value.flat());
        else gl[setters[type]](at, value.length ? value : [value]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }
  function dispose() {
    [...owned.keys()].reverse().forEach(free);
  }
  return { gl, pass, field, offscreen, mipmap, dispose };
}
