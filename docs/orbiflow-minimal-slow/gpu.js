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

  function field(size, { mipmaps = false } = {}) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const levels = mipmaps ? 1 + Math.floor(Math.log2(size)) : 1;
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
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
  function pass(source) {
    const program = gl.createProgram();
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

    const uniforms = [];
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type } = gl.getActiveUniform(program, i);
      uniforms.push({ key: name.replace('[0]', ''), type, location: gl.getUniformLocation(program, name) });
    }

    return (target, values) => {
      gl.useProgram(program);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
      gl.viewport(0, 0, target?.size ?? canvas.width, target?.size ?? canvas.height);
      let unit = 0;
      for (const { key, type, location } of uniforms) {
        const value = values[key];
        if (value === undefined) throw new Error('Missing uniform ' + key);
        switch (type) {
          case gl.SAMPLER_2D:
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, value.texture);
            gl.uniform1i(location, unit++);
            break;
          case gl.INT: gl.uniform1i(location, value); break;
          case gl.FLOAT: gl.uniform1f(location, value); break;
          case gl.FLOAT_VEC2: gl.uniform2fv(location, value); break;
          case gl.FLOAT_VEC3: gl.uniform3fv(location, value); break;
          case gl.FLOAT_VEC4: gl.uniform4fv(location, value); break;
          case gl.FLOAT_MAT3:
            gl.uniformMatrix3fv(location, false, [0,3,6,1,4,7,2,5,8].map(i => value[i]));
            break;
          default: throw new Error('Unsupported uniform ' + key);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }
  function filter(field) {
    gl.bindTexture(gl.TEXTURE_2D, field.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  return { field, pass, filter };
}
