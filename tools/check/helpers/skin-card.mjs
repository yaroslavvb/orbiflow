// skin-card.mjs — the Quotient and the Pants as the graphics card answers them, beside the rule's own answer.
//
// The Surface asks a rule for the colour of each of its pixels (src/skin-shaders.js), and the same rule is written in
// JavaScript (src/skin-print.js, skinInk), where the unit tests hold it to the Pattern's own layer. This lays a small flat
// picture of the rule twice: by the shader, in a page's own WebGL, its pixels read back; and by the twin, pixel for pixel.
import { SKIN_GLSL, createSkinWear } from '../../../src/skin-shaders.js';
import { skinInk, skinStart, liftOf } from '../../../src/skin-print.js';

/** What `createSkinWear` tells a program, written down: the uniforms by name, and the table. */
function toldTo(rule, start, px, wide) {
  const told = {}, gl = new Proxy({}, { get: (_, name) => {
    if (typeof name !== 'string') return undefined;
    if (name === 'canvas') return null;
    if (name === 'createBuffer') return () => ({});
    if (name === 'bufferSubData') return (_t, _o, data) => { told.table = Array.from(data); };
    if (/^uniform/.test(name)) return (at, ...v) => { told[at] = { call: name, v: v.map((x) => (x && x.length !== undefined ? Array.from(x) : x)) }; };
    return /^[A-Z0-9_]+$/.test(name) ? name : () => {};
  } });
  const u = new Proxy({}, { get: (_, name) => name }), wear = createSkinWear(gl);
  wear.set(rule);
  wear.look(u, px, wide);
  wear.from(u, start);
  return told;
}

/**
 * Pictures of rules by the card, each n by n pixels: { rule, start, at, size, px, wide }, `size` of the picture's own units
 * to a pixel, about the place `at` of the flat picture (Poincaré's disc, the plane, the sphere from its pole). Their bytes,
 * as they are read back: rows from the foot up. A text where the card refuses.
 */
export function skinByCard(page, pictures, n) {
  const fs = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uAt; out vec4 o;
${SKIN_GLSL}
void main() {
  vec3 q = skinAt(uAt.xy + uAt.z*(gl_FragCoord.xy - ${(n / 2).toFixed(1)}));
  o = skinInk(q, dFdx(q), dFdy(q));
}`;
  return page.evaluate(([fs, pictures, n]) => {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false }), p = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1)*4. - 1., 0., 1.); }'], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return gl.getShaderInfoLog(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return gl.getProgramInfoLog(p);
    gl.useProgram(p);
    const size = gl.getActiveUniformBlockParameter(p, 0, gl.UNIFORM_BLOCK_DATA_SIZE), out = [];
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
    gl.bindVertexArray(gl.createVertexArray());
    for (const { told, at, size: step } of pictures) {
      const table = new Float32Array(size / 4); table.set(told.table);
      gl.bufferData(gl.UNIFORM_BUFFER, table, gl.STATIC_DRAW);
      for (const [name, t] of Object.entries(told)) if (name !== 'table') gl[t.call](gl.getUniformLocation(p, name), ...t.v);
      gl.uniform3f(gl.getUniformLocation(p, 'uAt'), at[0], at[1], step);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const bytes = new Uint8Array(4 * n * n);
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      out.push(Array.from(bytes));
    }
    const error = gl.getError();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return error ? 'gl error ' + error : out;
  }, [fs, pictures.map(({ rule, start = skinStart(rule), at, size, px, wide }) => ({ told: toldTo(rule, start, px, wide), at, size })), n]);
}

/** The same picture by the twin: a pixel's step is the one the card takes, from one to the other of its square of four. */
export function skinByRule({ rule, start = skinStart(rule), at, size, px, wide }, n) {
  const K = rule.kappa, out = new Uint8Array(4 * n * n), place = (x, y) => liftOf(K, at[0] + size * (x + 0.5 - n / 2), at[1] + size * (y + 0.5 - n / 2)), less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const x0 = x & ~1, y0 = y & ~1, ink = skinInk(rule, place(x, y), { dx: less(place(x0 + 1, y), place(x0, y)), dy: less(place(x, y0 + 1), place(x, y0)), px, wide }, start);
    for (let k = 0; k < 4; k++) out[4 * (n * y + x) + k] = Math.round(255 * Math.max(0, Math.min(1, ink[k])));
  }
  return out;
}

/** How many of the pixels differ by more than `most` of 255 in a colour or in how much is covered, and the largest difference. (Of a picture of the disc, those well inside its rim: beyond it there is no place to ask for.) */
export function skinApart(a, b, n, { rule, at, size }, most = 3) {
  let off = 0, far = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (rule.kappa > 0 && Math.hypot(at[0] + size * (x + 0.5 - n / 2), at[1] + size * (y + 0.5 - n / 2)) > 0.98) continue;
    const i = 4 * (n * y + x), d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
    if (d > most) off++;
    if (d > far) far = d;
  }
  return { off, far };
}
