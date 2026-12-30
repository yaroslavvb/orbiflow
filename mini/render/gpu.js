// An owner of textures and buffers, which releases them together. Each view has one, for the
// memory of its print. A field can go earlier, when another takes its place.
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
precision highp sampler2DArray;
precision highp int;
in vec2 uv;
out vec4 result;
// From a color of the screen, in sRGB, to the light that it gives, and back.
vec3 lightOf(vec3 c) { return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 colorOf(vec3 l) { return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
`;

// WebKit fills the alpha of an opaque canvas anew for every picture, and holds it while we
// draw. That took a tenth of the time at 120 pictures a second. Ours is one in any case.
const options = { alpha: pictureHz > 60, antialias: false, powerPreference: 'high-performance' };
export function gpu(canvas, programs = {}) {
  const gl = canvas.getContext('webgl2', options);
  if (!gl?.getExtension('EXT_color_buffer_float'))
    throw Error('WebGL 2 with floating point targets is required.');
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  const T = gl.TEXTURE_2D;
  const F = gl.FRAMEBUFFER;
  const owned = new Set(); // what releases each field
  // A field has half floats unless it asks for something else. Not every device can filter full
  // ones. It ends at its sides or `repeats` beyond them. It takes the place of an old one, and is
  // that one if it has the same size. With layers it is a pile of fields in one texture, and has a
  // buffer for each. A shader that reads many has them so, for a phone takes no more than thirteen textures.
  function field(width, height, { format = 'RGBA16F', mipmaps, repeats, layers } = {}, old) {
    if (old?.width === width && old.height === height) return old;
    old?.release();
    const T = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const texture = gl.createTexture();
    const sampler = format === 'RGBA32F' ? gl.NEAREST : gl.LINEAR;
    gl.bindTexture(T, texture);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, sampler);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : sampler);
    const levels = mipmaps ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
    for (const way of ['S', 'T'])
      gl.texParameteri(T, gl['TEXTURE_WRAP_' + way], repeats ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    // What repeats is seen at a slant too. There the card takes two looks along the long side of a pixel. With more
    // of them a rim is sharper at rest, and flickers when it moves.
    const slant = repeats && gl.getExtension('EXT_texture_filter_anisotropic');
    if (slant) gl.texParameterf(T, slant.TEXTURE_MAX_ANISOTROPY_EXT, 2);
    if (layers) gl.texStorage3D(T, levels, gl[format], width, height, layers);
    else gl.texStorage2D(T, levels, gl[format], width, height);
    const buffers = range(layers ?? 1).map((layer) => {
      const buffer = gl.createFramebuffer();
      gl.bindFramebuffer(F, buffer);
      if (layers) gl.framebufferTextureLayer(F, gl.COLOR_ATTACHMENT0, texture, 0, layer);
      else gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
      return buffer;
    });
    function release() {
      buffers.forEach((buffer) => gl.deleteFramebuffer(buffer));
      gl.deleteTexture(texture);
      owned.delete(release);
    }
    owned.add(release);
    return { width, height, texture, buffers, buffer: buffers[0], release };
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
  // A pass fills a field, the picture between two passes or the canvas. It takes each uniform
  // by name from the draw, or from what was given with the pass. That is read at each draw,
  // so its owner can change it in between. A list that is empty stays as it was, and has a
  // count beside it. A pass with a weight below one is laid over what is there, by so much.
  //
  // Programs are built side by side as long as nobody asks for one. So a view makes all of its
  // passes and then calls build(), which fails if one of their shaders does. What was drawn
  // before that waits until then.
  let waiting = [];
  function pass(fragment, given) {
    const { program, reads } = (programs[fragment] ??= programOf(fragment));
    waiting?.push(reads);
    function draw(target, values) {
      const { buffer = null, width, height } = target ?? canvas;
      gl.bindFramebuffer(F, buffer);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);
      let unit = 0;
      for (const { type, key, at } of reads()) {
        const value = values[key] ?? given[key];
        if (value == null) throw Error('Missing uniform ' + key);
        if (value.length === 0) continue;
        if (type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_ARRAY) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(type === gl.SAMPLER_2D ? T : gl.TEXTURE_2D_ARRAY, value.texture);
          gl.uniform1i(at, unit++);
        } else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, true, value.flat());
        else gl[setterOf(type)](at, value.length ? value : [value]);
      }
      const { weight = 1 } = values;
      if (weight < 1) gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, weight);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
    return (...how) => (waiting ? waiting.push(() => draw(...how)) : draw(...how));
  }
  function build() {
    waiting.forEach((act) => act());
    waiting = null;
  }
  const dispose = () => owned.forEach((release) => release());
  return { gl, pass, build, field, load, offscreen, mipmap, dispose };
}
