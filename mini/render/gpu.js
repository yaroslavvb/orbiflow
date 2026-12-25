// An owner of textures and buffers, which releases them together. The display has one
// and so does the memory of a print. A field can go earlier, when another takes its place.
//
// A program stays with the page, under its text, for the next view that has the same. A
// card can take a tenth of a second to build one.
import { pictureHz } from '../clock.js';
import { range } from '../math.js';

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
export function gpu(canvas, programs = {}) {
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
  // A field has half floats unless it asks for something else. Not every device can filter full
  // ones. It takes the place of an old one, and is that one if it has the same size.
  function field(width, height, { format = 'RGBA16F', mipmaps } = {}, old) {
    if (old?.width === width && old.height === height) return old;
    old?.release();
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
  // Two pictures between passes, so fine beside the canvas and of its size. They keep light, in
  // the eight bits of a screen.
  const kept = {};
  function offscreen(fine) {
    const [width, height] = [canvas.width, canvas.height].map((n) => Math.round(fine * n));
    const sheet = (old) => field(width, height, { format: 'SRGB8_ALPHA8' }, old);
    return (kept[fine] = [0, 1].map((i) => sheet(kept[fine]?.[i])));
  }
  function mipmap(field) {
    gl.bindTexture(T, field.texture);
    gl.generateMipmap(T);
  }

  // An image with a number to a pixel, and not a color.
  function load(image) {
    const numbers = field(image.naturalWidth, image.naturalHeight, { format: 'R8' });
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.bindTexture(T, numbers.texture);
    gl.texSubImage2D(T, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, image);
    return numbers;
  }

  const floats = [gl.FLOAT, gl.FLOAT_VEC2, gl.FLOAT_VEC3, gl.FLOAT_VEC4];
  const setterOf = (type) => (type === gl.INT ? 'uniform1iv' : `uniform${floats.indexOf(type) + 1}fv`);
  function attach(program, type, code) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  }
  // The uniforms that a program reads, once it is built. Any that it never reads is not among them.
  function uniformsOf(program, shader) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getShaderInfoLog(shader) || gl.getProgramInfoLog(program));
    return range(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)).map((i) => {
      const { type, name } = gl.getActiveUniform(program, i);
      return { type, key: name.split('[')[0], at: gl.getUniformLocation(program, name) };
    });
  }
  function programOf(fragment) {
    const program = gl.createProgram();
    attach(program, gl.VERTEX_SHADER, triangle);
    const shader = attach(program, gl.FRAGMENT_SHADER, preamble + fragment);
    gl.linkProgram(program);
    let uniforms;
    return { program, reads: () => (uniforms ??= uniformsOf(program, shader)) };
  }
  // A pass fills a field, the picture between two passes or the canvas. It takes each
  // uniform by name from the draw or its own constants. A list that is empty stays as it was,
  // and has a count beside it.
  //
  // Programs are built side by side as long as nobody asks for one. So a view makes all of its
  // passes and then calls build(), which fails if one of their shaders does. What was drawn
  // before that waits until then.
  const passes = [];
  let waiting = [];
  function pass(fragment, constants) {
    const { program, reads } = (programs[fragment] ??= programOf(fragment));
    passes.push(reads);
    function draw(target, values) {
      const { buffer = null, width, height } = target ?? canvas;
      gl.bindFramebuffer(F, buffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      let unit = 0;
      for (const { type, key, at } of reads()) {
        const value = values[key] ?? constants[key];
        if (value == null) throw Error('Missing uniform ' + key);
        if (value.length === 0) continue;
        if (type === gl.SAMPLER_2D) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(T, value.texture);
          gl.uniform1i(at, unit++);
        } else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, true, value.flat());
        else gl[setterOf(type)](at, value.length ? value : [value]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return (...how) => (waiting ? waiting.push(() => draw(...how)) : draw(...how));
  }
  function build() {
    passes.forEach((reads) => reads());
    waiting?.forEach((draw) => draw());
    waiting = null;
  }
  function dispose() {
    [...owned.keys()].reverse().forEach(free);
  }
  return { gl, pass, build, field, load, offscreen, mipmap, dispose };
}
