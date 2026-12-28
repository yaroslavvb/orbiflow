// painter.js — the ink of a film (films.js), found at every pixel by a walk along the wind.
//
// The film has the flow and never the ink. For the blown ink a pixel is walked back in time until the walk comes through a jet that was
// blowing, for the caught ink ahead in time until it comes through one that will be catching. So both are as sharp as the screen, at any moment.
// (Orbiflow keeps a picture of the ink every sixth of a second, and walks no farther than to that.)
//
// One card's context serves all figures of the page, for a phone gives a page only a few: each picture is painted here and copied to the figure's own canvas.

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(2.*p - 1., 0., 1.); }`;

import { layerOf } from './films.js';

export const JETS_MOST = 6;
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv; out vec4 colour;
uniform sampler2DArray blowing, catching;  // the wind that carries the one ink and the other, a layer for each step
uniform vec4 view;                         // the middle of the picture and half its width and height
uniform vec2 size;                         // of the strip
uniform float steps, dt, period, tau, now; // steps in a period; now, in seconds
uniform int count; uniform vec4 jets[${JETS_MOST}], times[${JETS_MOST}]; // place and heading; when it begins, how long it blows, how wide it is, how fast it comes up
uniform vec3 deep[${2 * JETS_MOST}], light[${2 * JETS_MOST}];            // the two tones of each jet's ink, blown and then caught
uniform float life, fade, band; uniform vec2 much; uniform float lift; uniform int spline;

float strength(vec4 z, float t) { float s = mod(t - z.x, period); return s >= z.y ? 0. : smoothstep(0., z.w, s)*smoothstep(0., z.w, z.y - s); }
// (a cubic spline, from four looks that the card blends: Sigg and Hadwiger, 2005)
vec2 wind(sampler2DArray film, vec2 p, float n) {
  float z = mod(n, steps); if (spline == 0) return textureLod(film, vec3(p/size + .5, z), 0.).xy;
  vec2 s = vec2(textureSize(film, 0).xy), x = (p/size + .5)*s - .5, i = floor(x), f = x - i, g = 1. - f;
  vec2 a = g*g*g/6., b = (4. - 6.*f*f + 3.*f*f*f)/6., d = f*f*f/6., c = 1. - a - b - d, u = a + b, v = c + d, q = (i - .5 + b/u)/s, r = (i + 1.5 + d/v)/s;
  return u.y*(u.x*textureLod(film, vec3(q, z), 0.).xy + v.x*textureLod(film, vec3(r.x, q.y, z), 0.).xy) + v.y*(u.x*textureLod(film, vec3(q.x, r.y, z), 0.).xy + v.x*textureLod(film, vec3(r, z), 0.).xy);
}

// way 1: the ink that was blown, by a walk into the past; -1: the ink that will be caught, by a walk into the future.
vec4 walk(sampler2DArray film, vec2 p, float way) {
  float k = now/dt, n = way > 0. ? ceil(k - 1e-4) - 1. : floor(k + 1e-4), rest = dt*(way > 0. ? k - n : n + 1. - k), t = now, gone = 0., bare = 1., left = 1.;
  vec4 ink = vec4(0.); vec2 v = wind(film, p, n);
  for (int i = 0; i < 700; i++) {
    // (a stretch of time is gone in one stride, or in up to five where the fluid is fast. The wind of a stride is that in the middle of its way)
    float s = rest/clamp(ceil(rest*length(v)/.035), 1., 5.);
    v = wind(film, p - way*.5*s*v, n);
    vec2 middle = p - way*.5*s*v; float wide = .5*s*length(v);
    for (int j = 0; j < count; j++) {                      // what the jets lay on the way: asked at four places of it, or the ink would have a ring for each stride
      vec2 e = middle - vec2(way*jets[j].x, jets[j].y); e.x -= size.x*floor(e.x/size.x + .5);
      float r = times[j].z; if (dot(e, e) > (2.6*r + wide)*(2.6*r + wide)) continue;
      int c = way > 0. ? j : j + ${JETS_MOST};
      for (int q = 0; q < 4; q++) {
        float go = (float(q) + .5)/4., at = t - way*go*s, own = way > 0. ? at : tau - at, a = strength(times[j], own); // (a catching jet does at t what its partner does at tau - t)
        if (a <= 0.) continue;
        vec2 f = e - way*(go - .5)*s*v;
        float take = bare*(1. - exp(-24.*s*a*exp(-dot(f, f)/(.72*r*r)))), age = mod(own - times[j].x, period), tone = .5 + .5*cos(6.2832*age/band);
        vec3 ground = mix(mix(deep[c], light[c], tone), vec3(1.), .4*exp(-age/.1));
        ink += take*left*exp(-fade*go*s)*smoothstep(life, life - .5, gone + go*s)*vec4(ground, 1.); bare -= take;
      }
    }
    p -= way*s*v; left *= exp(-fade*s); gone += s; t -= way*s; rest -= s;
    if (bare < .02 || gone >= life) break;
    if (rest < 1e-5) { n -= way; rest = dt; }
  }
  return ink;
}
// Two dyes in one fluid: a place shows their mixture, nearly all of it the stronger one (Orbiflow's own rule, TURN_MEET_GLSL).
vec4 meet(vec4 a, vec4 b) { vec2 s = vec2(a.a, b.a), k = s/max(1e-6, max(s.x, s.y)), w = k*k*k; return (w.x*a + w.y*b)/max(1e-6, dot(w, k)); }
void main() {
  vec2 p = view.xy + (2.*uv - 1.)*view.zw;
  if (abs(p.y) > .5*size.y) { colour = vec4(0., 0., 0., 1.); return; }
  vec4 a = much.x > 0. ? much.x*walk(blowing, p, 1.) : vec4(0.), b = much.y > 0. ? much.y*walk(catching, p, -1.) : vec4(0.), c = meet(a, b);
  colour = vec4(pow(clamp(c.rgb, 0., 1.), vec3(lift)), 1.);
}`;

// One look a pixel leaves stairs at an edge. They are evened along the edge and not across it (after Lottes, FXAA, 2009).
const EVEN = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour; uniform sampler2D ink; uniform vec2 part, px; // (how much of the picture is in use, and a pixel of it)
vec3 at(vec2 p) { return textureLod(ink, clamp(p, .5*px, part - .5*px), 0.).rgb; }
float light(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  vec2 p = uv*part; vec3 m = at(p); float a = light(at(p + vec2(-px.x, px.y))), b = light(at(p + px)), c = light(at(p - px)), d = light(at(p + vec2(px.x, -px.y))), e = light(m);
  float low = min(e, min(min(a, b), min(c, d))), high = max(e, max(max(a, b), max(c, d))); colour = vec4(m, 1.); if (high - low < .035) return;
  vec2 way = vec2(c + d - a - b, b + d - a - c);
  way = clamp(way/(min(abs(way.x), abs(way.y)) + max((a + b + c + d)*.03, 1./128.)), -8., 8.)*px;
  vec3 near = .5*(at(p - way/6.) + at(p + way/6.)), wide = .5*near + .25*(at(p - .5*way) + at(p + .5*way)); float w = light(wide);
  colour = vec4(w < low || w > high ? near : wide, 1.);
}`;

// A film on the card has twice as many cells each way as the engine's, made by a cubic: between the cells of a coarser one the card draws straight lines, and an ink that has gone along those for seconds has teeth.
const FINER = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv; out vec4 flow; uniform sampler2DArray film; uniform int layer, sharpen;
vec4 w(float a) { return vec4(a*(-.5 + a*(1. - .5*a)), 1. + a*a*(-2.5 + 1.5*a), a*(.5 + a*(2. - 1.5*a)), a*a*(-.5 + .5*a)); }
vec2 at(vec2 x) {
  ivec2 n = textureSize(film, 0).xy; vec2 f = fract(x); ivec2 i = ivec2(floor(x)); vec4 a = w(f.x), b = w(f.y); vec2 sum = vec2(0.);
  for (int k = 0; k < 4; k++) for (int l = 0; l < 4; l++) sum += a[k]*b[l]*texelFetch(film, ivec3((i.x + k - 1 + n.x)%n.x, clamp(i.y + l - 1, 0, n.y - 1), layer), 0).xy;
  return sum;
}
// (the painter reads it by a spline, which has no corners and smooths a little: by a sixth of what a place differs from its four neighbours. That is taken off here beforehand)
void main() {
  vec2 x = uv*vec2(textureSize(film, 0).xy) - .5, c = at(x);
  flow = vec4(c, 0., 1.); if (sharpen == 1) flow = vec4(c - (at(x + vec2(.5, 0.)) + at(x - vec2(.5, 0.)) + at(x + vec2(0., .5)) + at(x - vec2(0., .5)) - 4.*c)/6., 0., 1.);
}`;

function program(gl, FS) {
  const p = gl.createProgram(), of = {};
  for (const [type, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); of[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
  return { p, of };
}

/** Films that stand on the card at the same time, at the most: a phone has little room. */
const KEPT = matchMedia?.('(pointer: coarse)').matches ? 3 : 6;

let one = null;
/** The page's painter, or null where there is no card for it. */
export function painter() {
  if (one) return one.gl ? one : null;
  one = { gl: null };
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  let shader = null, even = null, finer = null, vao = null, frame = null, films = new Map();        // (the pictures of a film's parts on the card, the last used one at the end)
  const begin = () => { shader = program(gl, FS); even = program(gl, EVEN); finer = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float') ? program(gl, FINER) : null; vao = gl.createVertexArray(); frame = null; films = new Map(); };
  begin();
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); shader = null; });
  canvas.addEventListener('webglcontextrestored', begin);

  /** The picture that the ink is painted on first, at least so large. */
  function fit(w, h) {
    if (frame && frame.w >= w && frame.h >= h) return;
    const size = { w: Math.max(w, frame?.w || 0), h: Math.max(h, frame?.h || 0) };
    if (frame) { gl.deleteTexture(frame.t); gl.deleteFramebuffer(frame.f); }
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size.w, size.h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    frame = { ...size, t, f };
  }
  function picture(film, part) {
    let of = films.get(film);
    if (of) films.delete(film); else of = {};
    films.set(film, of);
    while (films.size > KEPT) { const [oldest, had] = films.entries().next().value; for (const t of Object.values(had)) gl.deleteTexture(t); films.delete(oldest); }
    if (of[part]) return of[part];
    const kind = gl.TEXTURE_2D_ARRAY, { nx, ny, N } = film;
    const layers = (w, h, how) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t); gl.texStorage3D(kind, 1, gl.RG16F, w, h, N);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, k, how);
      gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    let t = layers(nx, ny, finer ? gl.NEAREST : gl.LINEAR);
    const one = new Float32Array(2 * nx * ny); for (let n = 0; n < N; n++) gl.texSubImage3D(kind, 0, 0, 0, n, nx, ny, 1, gl.RG, gl.FLOAT, layerOf(film, part, n, one));
    if (finer) {
      const fine = layers(2 * nx, 2 * ny, gl.LINEAR), f = gl.createFramebuffer();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t); gl.useProgram(finer.p); gl.uniform1i(finer.of.film, 0); gl.uniform1i(finer.of.sharpen, 0); gl.bindVertexArray(vao); gl.viewport(0, 0, 2 * nx, 2 * ny); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      for (let n = 0; n < N; n++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, fine, 0, n); gl.uniform1i(finer.of.layer, n); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); t = fine;
    }
    of[part] = t;
    return t;
  }

  one.gl = gl; one.canvas = canvas;
  /**
   * Paints the film at the moment t (seconds) into the lower left w by h pixels of `canvas`. `view`: [middle x, y, half width, half height].
   * `much`: how much is shown of the blown ink and of the caught. `carriers`: which part of the film carries each. `inks(j, way)`: the two tones of a jet's ink.
   */
  one.paint = (film, t, view, w, h, { much = [1, 1], carriers = ['wind', 'wind'], inks = INKS, life = 3.2, fade = 0.5, band = 0.34, lift = 0.64, inked: o_jets = null } = {}) => {
    if (!shader || gl.isContextLost()) return false;
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
    const { of } = shader, { scene, N, T } = film, one_ = picture(film, carriers[0]), other = picture(film, carriers[1]);
    fit(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame.f); gl.viewport(0, 0, w, h); gl.useProgram(shader.p); gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, one_); gl.uniform1i(of.blowing, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, other); gl.uniform1i(of.catching, 1);
    gl.uniform4f(of.view, ...view); gl.uniform2f(of.size, film.w, film.h);
    gl.uniform1f(of.steps, N); gl.uniform1f(of.dt, T / N); gl.uniform1f(of.period, T); gl.uniform1f(of.tau, scene.tau); gl.uniform1f(of.now, ((t % T) + T) % T);
    const jets = o_jets || scene.jets, n = Math.min(JETS_MOST, jets.length), J = new Float32Array(4 * JETS_MOST), Z = new Float32Array(4 * JETS_MOST), A = new Float32Array(6 * JETS_MOST), B = new Float32Array(6 * JETS_MOST);
    for (let j = 0; j < n; j++) {
      const { x, y, dx, dy, at, blow, r, rise = 0.12 } = jets[j]; J.set([x, y, dx, dy], 4 * j); Z.set([at, blow, r, rise], 4 * j);
      for (const way of [1, -1]) { const [a, b] = inks(j, way), k = 3 * (way > 0 ? j : j + JETS_MOST); A.set(a, k); B.set(b, k); }
    }
    gl.uniform1i(of.count, n); gl.uniform4fv(of.jets, J); gl.uniform4fv(of.times, Z); gl.uniform3fv(of.deep, A); gl.uniform3fv(of.light, B);
    gl.uniform1f(of.life, Math.min(life, T)); gl.uniform1f(of.fade, fade); gl.uniform1f(of.band, band); gl.uniform1f(of.lift, lift); gl.uniform1i(of.spline, finer && 0); gl.uniform2f(of.much, ...much);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(even.p);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, frame.t); gl.uniform1i(even.of.ink, 2);
    gl.uniform2f(even.of.part, w / frame.w, h / frame.h); gl.uniform2f(even.of.px, 1 / frame.w, 1 / frame.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
  return one;
}

/** The inks of the small example: orange for what was blown, blue for what will be caught. (Told apart by every eye, and by their light.) */
export const ORANGE = [[0.98, 0.33, 0.04], [1, 0.66, 0.2]], BLUE = [[0.05, 0.4, 1], [0.34, 0.8, 1]];
export const INKS = (j, way) => (way > 0 ? ORANGE : BLUE);
