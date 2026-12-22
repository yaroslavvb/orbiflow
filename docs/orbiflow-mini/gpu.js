// A field is a square texture. A pass evaluates one expression at each pixel,
// reading named textures and writing a different field (or the screen).
const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0 * uv - 1.0, 0.0, 1.0);
}`;

export function gpu(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl?.getExtension('EXT_color_buffer_float')) {
    throw new Error('This example needs WebGL 2 with floating-point colour buffers.');
  }

  const texture2D = gl.TEXTURE_2D;
  const cleanup = [];
  function dispose() {
    for (const release of cleanup.splice(0)) release();
  }
  function texture(canvas) {
    const texture = gl.createTexture();
    cleanup.push(() => gl.deleteTexture(texture));
    gl.bindTexture(texture2D, texture);
    gl.texImage2D(texture2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.texParameteri(texture2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(texture2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(texture2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { texture };
  }
  function field(size, { mipmaps = false, lookup = false } = {}) {
    const texture = gl.createTexture();
    gl.bindTexture(texture2D, texture);
    const levels = mipmaps ? 1 + Math.floor(Math.log2(size)) : 1;
    // A half-float atlas address can drift nearly half a texel on every
    // pass. Addresses are read exactly once per pixel, without filtering.
    gl.texStorage2D(texture2D, levels, lookup ? gl.RGBA32F : gl.RGBA16F, size, size);
    if (lookup) gl.texParameteri(texture2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(texture2D, gl.TEXTURE_MIN_FILTER, lookup ? gl.NEAREST : mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(texture2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(texture2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const buffer = gl.createFramebuffer();
    cleanup.push(() => { gl.deleteTexture(texture); gl.deleteFramebuffer(buffer); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture2D, texture, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Unable to allocate a fluid field.');
    }
    return { texture, buffer, size };
  }

  function shader(kind, source) {
    const id = gl.createShader(kind);
    gl.shaderSource(id, source);
    gl.compileShader(id);
    if (!gl.getShaderParameter(id, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(id));
    return id;
  }

  const triangle = shader(gl.VERTEX_SHADER, vertex);
  cleanup.push(() => gl.deleteShader(triangle));
  const columns = ([a,b,c,d,e,f,g,h,i]) => [a,d,g,b,e,h,c,f,i];
  const setters = {
    [gl.INT]: gl.uniform1i, [gl.FLOAT]: gl.uniform1f,
    [gl.FLOAT_VEC2]: gl.uniform2fv, [gl.FLOAT_VEC3]: gl.uniform3fv, [gl.FLOAT_VEC4]: gl.uniform4fv,
    [gl.FLOAT_MAT3]: (loc, m) => gl.uniformMatrix3fv(loc, false,
      m[0]?.length === 9 ? m.flatMap(columns) : m.length === 9 ? columns(m) : columns(m.flat())),
  };

  function pass(source, defaults = {}) {
    const program = gl.createProgram();
    cleanup.push(() => gl.deleteProgram(program));
    const fragment = shader(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      precision highp sampler2D;
      in vec2 uv;
      out vec4 result;
      ${source}`);
    gl.attachShader(program, triangle);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));

    // Use the shader's own declarations as the list of inputs.
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    const uniforms = Array.from({ length: count }, (_, i) => {
      const { name, type } = gl.getActiveUniform(program, i);
      if (type !== gl.SAMPLER_2D && !setters[type]) throw new Error('Unsupported uniform ' + name);
      const location = gl.getUniformLocation(program, name);
      return { key: name.replace('[0]', ''), type, location };
    });

    return (target, inputs = {}) => {
      if (!target) {
        const [width, height] = inputs.size.map(n => Math.round(n * (inputs.dpr ?? devicePixelRatio)));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
      }
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
      gl.viewport(0, 0, target?.size ?? canvas.width, target?.size ?? canvas.height);
      let unit = 0;
      for (const { key, type, location } of uniforms) {
        const value = inputs[key] ?? defaults[key];
        if (value === undefined) throw new Error('Missing uniform ' + key);
        if (type === gl.SAMPLER_2D) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(texture2D, value.texture);
          gl.uniform1i(location, unit++);
        } else setters[type].call(gl, location, value);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }

  function filter(field) {
    gl.bindTexture(texture2D, field.texture);
    gl.generateMipmap(texture2D);
  }
  return { field, pass, filter, texture, dispose, gl };
}
