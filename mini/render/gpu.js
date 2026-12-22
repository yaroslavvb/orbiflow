// An owner of programs, textures and buffers, which releases them together.
// The display has one and so does the memory of a pattern. A field can go
// earlier, when another takes its place.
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
// The light that a color of the screen gives, and the color of some light.
vec3 lightOf(vec3 c) { return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
vec3 colorOf(vec3 l) { return mix(l*12.92,1.055*pow(l,vec3(1./2.4))-.055,step(.0031308,l)); }
`;

const options = { alpha: false, antialias: false, powerPreference: 'high-performance' };
export function gpu(canvas) {
  const gl = canvas.getContext('webgl2', options);
  if (!gl?.getExtension('EXT_color_buffer_float'))
    throw Error('WebGL 2 with floating point targets is required.');
  const T = gl.TEXTURE_2D,
    F = gl.FRAMEBUFFER,
    releases = [];
  function own(type, ...args) {
    const object = gl['create' + type](...args);
    if (!object) throw Error('GPU allocation failed for ' + type);
    releases.push(() => gl['delete' + type](object));
    return object;
  }
  function allocate(mag, min = mag) {
    const texture = own('Texture');
    gl.bindTexture(T, texture);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }
  function texture(source) {
    const texture = allocate(gl.LINEAR);
    gl.texImage2D(T, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    return { texture };
  }
  // A field has half floats unless it asks for something else. Not every browser
  // can filter whole ones.
  function field(size, { format = 'RGBA16F', mipmaps } = {}) {
    const sampler = format === 'RGBA32F' ? gl.NEAREST : gl.LINEAR;
    const texture = allocate(sampler, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : sampler);
    const levels = mipmaps ? Math.floor(Math.log2(size)) + 1 : 1;
    return { size, ...target(texture, levels, gl[format], size, size) };
  }
  function target(texture, levels, format, width, height) {
    gl.texStorage2D(T, levels, format, width, height);
    const buffer = own('Framebuffer');
    gl.bindFramebuffer(F, buffer);
    gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, T, texture, 0);
    const release = () => (gl.deleteFramebuffer(buffer), gl.deleteTexture(texture));
    return { texture, width, height, buffer, release };
  }
  // The picture between two passes. It keeps light, in the eight bits of a
  // screen, and is made again when the canvas has another size.
  let light;
  function sheet(width, height) {
    if (light?.width === width && light.height === height) return light;
    light?.release();
    return (light = target(allocate(gl.LINEAR), 1, gl.SRGB8_ALPHA8, width, height));
  }
  function filter(field) {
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
  // A pass fills a field, the sheet or the canvas. It takes each uniform by
  // name from the values of the draw or its own constants. An empty list stays
  // zero.
  function pass(fragment, constants) {
    const program = own('Program');
    attach(program, gl.VERTEX_SHADER, triangle);
    attach(program, gl.FRAGMENT_SHADER, preamble + fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    // Reflection happens once, when the pass is built. Optional uniforms
    // removed by the shader compiler never appear in the list.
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
    while (releases.length) releases.pop()();
  }
  return { gl, pass, field, sheet, filter, texture, dispose };
}
