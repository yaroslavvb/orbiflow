// painter.js — the ink of a film (films.js), found at every pixel by a walk along the wind.
//
// The film has the flow and never the ink. For the blown ink a pixel is walked back in time until the walk comes through a jet that was
// blowing, for the caught ink ahead in time until it comes through one that will be catching. So both are as sharp as the screen, at any moment.
// (Orbiflow keeps a picture of the ink every sixth of a second, and walks no farther than to that.)
//
// One card's context serves all figures of the page, for a phone gives a page only a few: each picture is painted here and copied to the figure's own canvas.
//
// The walk is long, and four of five of its strides end in black. So the picture is painted very small first, and a pixel is walked only where that one has ink round about.
// And a slow card that is held for a second by one picture is taken away from the page, and from everything else on the screen. So the painter finds out what a pixel costs (priceOf). While a figure moves, its picture is as fine as the card can do in a few milliseconds. One that stands still is made fine afterwards, a strip at a time (refine).

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(2.*p - 1., 0., 1.); }`;

import { layerOf } from './films.js';
import { INKS, inkOf } from './inks.js';

const JETS_MOST = 6, MOMENTS = 256;
const FS = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv; out vec4 colour;
uniform sampler2DArray blowing, catching;  // the wind that carries the one ink and the other, a layer for each step
uniform vec4 view;                         // the middle of the picture and half its width and height
uniform vec2 size;                         // of the strip
uniform float steps, dt, period, tau, now; // steps in a period; now, in seconds
uniform int count; uniform vec3 jets[${JETS_MOST}];   // where each stands, and how wide it is
uniform sampler2D laid;                    // what each lays through its loop, two rows for each, blown and then caught: the ink's colour and how much of it; how wide
uniform float life, fade; uniform vec2 much; uniform float lift;
uniform sampler2D before; uniform vec4 small;                             // the very small picture: how much of its frame is in use, and a pixel of it (0: this is that one)

vec4 row(int j, float t, float k) { return textureLod(laid, vec2(t/period, (2.*float(j) + k + .5)/float(4*${JETS_MOST})), 0.); }
vec2 wind(sampler2DArray film, vec2 p, float n) { return textureLod(film, vec3(p/size + .5, mod(n, steps)), 0.).xy; }

// way 1: the ink that was blown, by a walk into the past; -1: the ink that will be caught, by a walk into the future.
vec3 walk(sampler2DArray film, vec2 p, float way) {
  float k = now/dt, n = way > 0. ? ceil(k - 1e-4) - 1. : floor(k + 1e-4), rest = dt*(way > 0. ? k - n : n + 1. - k), t = now, gone = 0., bare = 1., left = 1.;
  vec3 ink = vec3(0.); vec2 v = wind(film, p, n);
  for (int i = 0; i < 700; i++) {
    // (a stretch of time is gone in one stride, or in up to five where the fluid is fast. The wind of a stride is that in the middle of its way)
    float s = rest/clamp(ceil(rest*length(v)/.035), 1., 5.);
    v = wind(film, p - way*.5*s*v, n);
    vec2 middle = p - way*.5*s*v; float wide = .5*s*length(v);
    for (int j = 0; j < count; j++) {                      // what the jets lay on the way: asked at four places of it, or the ink would have a ring for each stride
      vec2 e = middle - vec2(way*jets[j].x, jets[j].y); e.x -= size.x*floor(e.x/size.x + .5);
      float r = jets[j].z; if (dot(e, e) > (3.*r + wide)*(3.*r + wide)) continue;
      int c = way > 0. ? j : j + ${JETS_MOST};
      for (int q = 0; q < 4; q++) {
        float go = (float(q) + .5)/4., at = t - way*go*s, own = way > 0. ? at : tau - at; // (a catching jet does at t what its partner does at tau - t)
        vec4 lays = row(c, own, 0.); if (lays.a <= 0.) continue;
        vec2 f = e - way*(go - .5)*s*v; float R = r*row(c, own, 1.).x, take = bare*(1. - exp(-24.*s*lays.a*exp(-dot(f, f)/(.72*R*R))));
        ink += take*left*exp(-fade*go*s)*smoothstep(life, life - .5, gone + go*s)*lays.rgb; bare -= take;
      }
    }
    p -= way*s*v; left *= exp(-fade*s); gone += s; t -= way*s; rest -= s;
    if (bare < .02 || gone >= life) break;
    if (rest < 1e-5) { n -= way; rest = dt; }
  }
  return ink;
}
// Two dyes in one fluid: a place shows their mixture, nearly all of it the stronger one (Orbiflow's own rule, TURN_MEET_GLSL).
float most(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 meet(vec3 a, vec3 b) { vec2 s = vec2(most(a), most(b)), k = s/max(1e-6, max(s.x, s.y)), w = k*k*k; return (w.x*a + w.y*b)/max(1e-6, dot(w, k)); }
void main() {
  vec2 p = view.xy + (2.*uv - 1.)*view.zw;
  bool bare = abs(p.y) > .5*size.y;
  if (!bare && small.z > 0.) { bare = true; for (int k = 0; k < 9 && bare; k++) bare = most(textureLod(before, clamp(uv*small.xy + vec2(k % 3 - 1, k / 3 - 1)*small.zw, .5*small.zw, small.xy - .5*small.zw), 0.).rgb) < .01; }
  if (bare) { colour = vec4(0., 0., 0., 1.); return; }
  vec3 a = much.x > 0. ? much.x*walk(blowing, p, 1.) : vec3(0.), b = much.y > 0. ? much.y*walk(catching, p, -1.) : vec3(0.);
  colour = vec4(pow(clamp(meet(a, b), 0., 1.), vec3(lift)), 1.);
}`;

// One look a pixel leaves stairs at an edge. They are evened along the edge and not across it (after Lottes, FXAA, 2009). And of a thread that is much thinner than a pixel it leaves a row of dots:
// a pixel that shines alone gives its light to the eight round it.
const EVEN = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour; uniform sampler2D ink; uniform vec2 part, px; // (how much of the picture is in use, and a pixel of it)
vec3 at(vec2 p) { return textureLod(ink, clamp(p, .5*px, part - .5*px), 0.).rgb; }
float light(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
void main() {
  vec2 p = uv*part, q = vec2(px.x, -px.y); vec3 m = at(p), A = at(p - q), B = at(p + px), C = at(p - px), D = at(p + q); float a = light(A), b = light(B), c = light(C), d = light(D), e = light(m);
  vec3 ring = A + B + C + D + at(p + vec2(px.x, 0.)) + at(p - vec2(px.x, 0.)) + at(p + vec2(0., px.y)) + at(p - vec2(0., px.y));
  if (e > .7*light(ring) + .01) { colour = vec4((ring + m)/9., 1.); return; }
  float low = min(e, min(min(a, b), min(c, d))), high = max(e, max(max(a, b), max(c, d))); colour = vec4(m, 1.); if (high - low < .035) return;
  vec2 way = vec2(c + d - a - b, b + d - a - c);
  way = clamp(way/(min(abs(way.x), abs(way.y)) + max((a + b + c + d)*.03, 1./128.)), -8., 8.)*px;
  vec3 near = .5*(at(p - way/6.) + at(p + way/6.)), wide = .5*near + .25*(at(p - .5*way) + at(p + .5*way)); float w = light(wide);
  colour = vec4(w < low || w > high ? near : wide, 1.);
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

const again = () => { one = null; for (const f of anew) f(); };
/** Films that stand on the card at the same time, at the most: a phone has little room. */
const KEPT = matchMedia?.('(pointer: coarse)').matches ? 3 : 6;

/** Who is to draw again when there is another painter. */
export const anew = new Set();
let one = null, losses = 0;
/** How often the card has been taken from the page. After the third time nothing is asked of it any more: it may be this very work that it cannot do. */
export const lost = () => losses;
/** The page's painter, or null where there is no card for it. */
export function painter() {
  if (one) return one.gl ? one : null;
  one = { gl: null };
  if (losses > 2) return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) { if (losses) { losses++; setTimeout(again, 3000); } return null; } // (a browser that has just lost its card may give none for a while)
  const shader = program(gl, FS), even = program(gl, EVEN), vao = gl.createVertexArray(), frames = {}, films = new Map(), prices = new Map(), jobs = new Map(); // (films: their parts on the card, the last used one at the end)
  let laid = null, working = 0;
  // (a context that is taken away may never come back. So this painter goes, and the next picture makes another)
  canvas.addEventListener('webglcontextlost', () => { losses++; setTimeout(again, 100 * 4 ** losses); });

  /** The picture that the ink is painted on first, at least so large: 'now' for one that goes to the screen at once, 'fine' for the one that is made by and by. */
  function frameOf(name, w, h) {
    const had = frames[name];
    if (had && had.w >= w && had.h >= h) return had;
    const size = { w: Math.max(w, had?.w || 0), h: Math.max(h, had?.h || 0) };
    if (had) { gl.deleteTexture(had.t); gl.deleteFramebuffer(had.f); }
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size.w, size.h);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return (frames[name] = { ...size, t, f });
  }
  /** The table of what each jet lays, made again where another scene or other inks are asked for. */
  function table(jets, T, inks) {
    if (laid && laid.jets === jets && laid.inks === inks) { gl.bindTexture(gl.TEXTURE_2D, laid.t); return; }
    const t = laid?.t || gl.createTexture(), a = new Float32Array(4 * MOMENTS * 4 * JETS_MOST);
    jets.slice(0, JETS_MOST).forEach((jet, j) => { for (const way of [1, -1]) for (let i = 0; i < MOMENTS; i++) { const [r, g, b, much, wide] = inkOf(jet, (i + 0.5) * T / MOMENTS, T, inks(j, way)), k = 4 * (2 * (way > 0 ? j : j + JETS_MOST) * MOMENTS + i); a.set([r, g, b, much], k); a[k + 4 * MOMENTS] = wide; } });
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, MOMENTS, 4 * JETS_MOST, 0, gl.RGBA, gl.FLOAT, a);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    laid = { t, jets, inks };
  }
  function picture(film, part) {
    let of = films.get(film);
    if (of) films.delete(film); else of = {};
    films.set(film, of);
    while (films.size > KEPT) { const [oldest, had] = films.entries().next().value; for (const t of Object.values(had)) gl.deleteTexture(t); films.delete(oldest); }
    if (of[part]) return of[part];
    const kind = gl.TEXTURE_2D_ARRAY, { nx, ny, N } = film, t = gl.createTexture(), one = new Float32Array(2 * nx * ny);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t); gl.texStorage3D(kind, 1, gl.RG16F, nx, ny, N);
    for (let n = 0; n < N; n++) gl.texSubImage3D(kind, 0, 0, 0, n, nx, ny, 1, gl.RG, gl.FLOAT, layerOf(film, part, n, one));
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, k, gl.LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    of[part] = t;
    return t;
  }

  one.gl = gl; one.canvas = canvas;
  /**
   * The ink of a film at the moment t (seconds), w by h pixels, into the frame of that name; of it the rows from `from` to `to` (the first strip comes first). `view`: [middle x, y, half width, half height].
   * `much`: how much is shown of the blown ink and of the caught. `carriers`: which part of the film carries each. `inks(j, way)`: the two tones of a jet's ink.
   */
  function ink(name, what, from = 0, to = what.h) {
    const { film, t, view, w, h, much = [1, 1], carriers = ['wind', 'wind'], inks = INKS, life = 3.2, fade = 0.5, lift = 0.64, inked = null } = what, W = 128, H = Math.max(8, Math.round(128 * view[3] / view[2]));
    const { of } = shader, { scene, N, T } = film, first = picture(film, carriers[0]), other = picture(film, carriers[1]), jets = inked || scene.jets, n = Math.min(JETS_MOST, jets.length), J = new Float32Array(3 * JETS_MOST);
    const frame = frameOf(name, w, h), before = frameOf(`${name}, small`, W, H);
    gl.useProgram(shader.p); gl.bindVertexArray(vao); gl.disable(gl.SCISSOR_TEST);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, first); gl.uniform1i(of.blowing, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, other); gl.uniform1i(of.catching, 1);
    gl.activeTexture(gl.TEXTURE3); gl.uniform1i(of.laid, 3); table(jets, T, inks);
    jets.slice(0, n).forEach(({ x, y, r }, j) => J.set([x, y, r], 3 * j));
    gl.uniform4f(of.view, ...view); gl.uniform2f(of.size, film.w, film.h); gl.uniform1i(of.count, n); gl.uniform3fv(of.jets, J);
    gl.uniform1f(of.steps, N); gl.uniform1f(of.dt, T / N); gl.uniform1f(of.period, T); gl.uniform1f(of.tau, scene.tau); gl.uniform1f(of.now, ((t % T) + T) % T);
    gl.uniform1f(of.life, Math.min(life, T)); gl.uniform1f(of.fade, fade); gl.uniform1f(of.lift, lift); gl.uniform2f(of.much, ...much); gl.uniform1i(of.before, 4);
    if (from === 0) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.uniform4f(of.small, 0, 0, 0, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, before.f); gl.viewport(0, 0, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, before.t); gl.uniform4f(of.small, W / before.w, H / before.h, 1 / before.w, 1 / before.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame.f); gl.viewport(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(0, from, w, to - from); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
    return frame;
  }
  /** The frame's lower left w by h pixels, their stairs evened, into the same corner of `canvas`. */
  function show(frame, w, h) {
    if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.useProgram(even.p); gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, frame.t); gl.uniform1i(even.of.ink, 2);
    gl.uniform2f(even.of.part, w / frame.w, h / frame.h); gl.uniform2f(even.of.px, 1 / frame.w, 1 / frame.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /**
   * What a pixel of this film's ink costs the card, in milliseconds: the picture is painted very small and waited for, and twice as large each time until there is something to measure.
   * Whatever else the card has to do only makes it look dearer. So where it seems dear it is measured again now and then, and the least counts.
   */
  function priceOf(what) {
    const had = prices.get(what.film), now = performance.now();
    if (had && (had.price < 5e-6 || now - had.at < 700)) return had.price;
    const timed = (w, h) => { const t0 = performance.now(); ink('now', { ...what, w, h }); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - t0; };
    timed(8, 8);                                                    // (a first picture also builds the program)
    const idle = timed(8, 8); let w = 64, h = Math.max(8, Math.round(64 * what.view[3] / what.view[2])), ms = timed(w, h) - idle;
    while (ms < 4 && w < 1500) { w *= 2; h *= 2; ms = timed(w, h) - idle; }
    ms = Math.min(ms, timed(w, h) - idle);
    const price = Math.min(had?.price ?? 1, Math.max(ms, 1e-3) / (w * h) * (one.slower || 1)); // (`slower`: a check's own, to see what a slow card does)
    prices.set(what.film, { price, at: performance.now() }); if (prices.size > 40) prices.delete(prices.keys().next().value);
    return price;
  }
  /**
   * Paints `what` (as ink() has it; w and h: how large it is to be on the screen) into the lower left corner of `canvas`, as finely as the card can at once: [width, height, whether that is all].
   * `moving`: from 0 to 1 how fine a picture may be that is followed by another at once, but not under `least` if the card can help it; 0 for one that stays.
   */
  one.paint = (what, moving = 0, least = 0.16) => {
    if (gl.isContextLost()) return null;
    const ms = priceOf(what) * what.w * what.h, most = Math.min(1, Math.max(0.16, Math.sqrt(24 / ms))), k = moving ? Math.min(most, Math.max(ms * least * least < 14 ? least : 0.16, moving * Math.min(1, Math.sqrt(10 / ms)))) : most, w = Math.max(8, Math.round(what.w * k)), h = Math.max(8, Math.round(what.h * k));
    show(ink('now', { ...what, w, h }), w, h);
    return [w, h, k > 0.99];
  };
  /** The same as finely as the screen has it, a strip at every picture of the screen, some ten milliseconds each; then `done([w, h, true])`, with the picture in `canvas`. One for each `who`. */
  one.refine = (who, what, done) => { jobs.set(who, { what, done, row: 0 }); if (!working) working = requestAnimationFrame(work); };
  one.drop = (who) => { jobs.delete(who); };
  function work() {
    working = 0;
    const next = jobs.entries().next().value;
    if (!next || gl.isContextLost()) { jobs.clear(); return; }
    const [who, job] = next, { what } = job, { w, h } = what, rows = Math.max(1, Math.floor(10 / (priceOf(what) * w))), to = Math.min(h, job.row + rows), frame = ink('fine', what, job.row, to);
    gl.flush(); job.row = to;
    if (to === h) { jobs.delete(who); show(frame, w, h); job.done([w, h, true]); }
    if (jobs.size) working = requestAnimationFrame(work);
  }
  return one;
}
