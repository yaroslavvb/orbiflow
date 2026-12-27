// film.js — ink that runs backwards as Orbiflow has it today, a film of the ink played backwards, and the two smallest mends of it.
//
// Orbiflow keeps 36 pictures of the forward ink a period, six a second, and shows the last period from its end to its beginning (src/fluid-turn-gl.js). Ten frames
// of the screen come between two pictures, and what they show has to be made up. The three ways differ in that alone:
//
//   today   each of the two pictures round the mirrored moment is carried to it along V, the flow of the jets that blow; the two are faded into one another; and at a
//           nozzle they are shown as they stand. Then the stronger of the two inks takes each place, judged by how strong the two are round about.
//   wind    the same, but the pictures are carried along W, the whole wind, which is what moved the ink. Nothing else is changed.
//   one     no two pictures are faded. The fluid of a place is followed back along W to the last picture before the mirrored moment, the ink that has come out
//           since then is laid on the way, and the picture is read once. The two inks meet by the claims of ink.js.
//
// The programs of `today` are Orbiflow's own text (src/fluid-turn-shaders.js: how a picture is kept, the layer, how strong the inks are round about; and what a zoom window
// does to show the layer). So are its numbers: the page that the pictures are of, 832 cells a side at his size, eight bits by the cube root, and pictures of the flow of
// 192 cells a side. Where the lab lacks what Orbiflow has, it gives the nearest true thing:
//   - The pictures are traced (ink.js), and not carried on from one to the next: they are as fine as their cells, where Orbiflow's own have lost a little at each of the
//     twelve steps or so that an ink lives for. How much of an ink there is, which the stronger of two is told by, is kept as Orbiflow tells it: it goes down as the light does.
//   - The flow of the lab comes round to the last digit, so the film of one period before, which Orbiflow fades in for 0.4 s where the film's time comes round, is the same film,
//     and it is left out. So is the picture of just now, which stands in for the next one to be kept while there is none.
//   - Orbiflow's forward ink is the fluid's own, on its grid. Here it is the painter's: the short walk along W, from the film's own last picture instead of a sheet, because the film
//     holds the ink of every moment. So a film way needs no sheet, and `one` has the law of time to the last digit: both inks are read by one function from the same pictures.

import { HEAD, VS, BALL, WIND } from './glsl.js';
import { INK, TRACE, FROM_SHEET, PARTNER, MEET } from './ink.js';
import { DRIFT_FS } from './painter.js';
import { TURN_PROGRAMS, TURN_PAGE_GLSL } from '../src/fluid-turn-shaders.js';
import { TURN_MEET_GLSL, STEEPEN_GLSL } from '../src/fluid-shaders-common.js';
import { buildSampleCrispGLSL } from '../src/fluid-zoom-shaders.js';

// The film's page, as Orbiflow's own code works it out for 432 with time turned round about the 4-fold axis (src/tc-turn.js, turnPage), in the cube's frame: B takes the page's own
// frame to the ball (by rows), the page is a box of [-HALF, HALF] on Lambert's even map, and P0 is the place whose nearest copy is the piece that the page is of.
const B = [-0.229605547, 0.453527448, 0.861158607, 0.444768466, -0.738115526, 0.507313002, 0.865714909, 0.499498072, -0.032239288], HALF = [0.548886572, 0.437828355], P0 = [0.825886236, 0.520916135, -0.215773735];
// A picture is taken at the partners' places: what a place of the page shows of the film stands at the same place of the picture. The partner here is half a turn, (y, x, −z), as
// Orbiflow has it; it is the quarter turn of ink.js but for one that costs nothing.
const FROM = [B[3], B[4], B[5], B[0], B[1], B[2], -B[6], -B[7], -B[8]];
const columns = (M) => new Float32Array([M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);

/** How strong the inks are round about is told on a picture of so many cells a side: 64 to a copy of the surface's own piece, of which the page holds two. */
const STRONG = Math.round(64 * Math.SQRT2);

// The lab's ink, with the pace at which a claim goes down as a number that can be set. (Orbiflow's strength of an ink goes down as its light does; the claim of ink.js faster.)
const YOUNG = +(/const float YOUNG = ([\d.]+);/.exec(INK(1)) || [])[1];
function inkGLSL(n) {
  if (!(YOUNG > 0)) throw new Error('ink.js has no YOUNG: film.js cannot set how fast a claim goes down');
  return INK(n).replace(/const float YOUNG = [\d.]+;/, 'uniform float uYoung;\n#define YOUNG uYoung');
}
// The painter's place of the ball under a pixel (painter.js, CHART). It does not hand that out by itself; it stands in DRIFT_FS, before main.
const CHART = DRIFT_FS.slice(DRIFT_FS.indexOf('uniform vec2 uMiddle'), DRIFT_FS.indexOf('void main()'));

// ---- the pictures

/** The ink of one moment at the places of a picture: the whole walk. (Several looks to a cell are added up; uShare: the part of one.) */
const TAKE_FS = (n) => HEAD + `
uniform mat3 uFrom;
uniform float uSide, uAt, uShare;        // (uAt: the moment, in periods)
uniform vec2 uNudge;
out vec4 o;` + TURN_PAGE_GLSL + BALL + WIND + inkGLSL(n) + TRACE + `
void main() { o = uShare * inkTraced(uFrom * pageDir((2.0 * (gl_FragCoord.xy + uNudge) / uSide - 1.0) * uHalf), uAt); }`;

/** A flow of one moment at the places of a picture, as Orbiflow keeps it (radians a second). */
const FLOW_FS = HEAD + `
uniform mat3 uFrom;
uniform float uSide, uAt, uPeriod;
out vec4 o;` + TURN_PAGE_GLSL + BALL + WIND + `
void main() { vec2 s = (2.0 * gl_FragCoord.xy / uSide - 1.0) * uHalf; o = vec4(pageRolled(s, (windAt(uFrom * pageDir(s), uAt) / uPeriod) * uFrom), 0.0, 1.0); }`;

// ---- reading them

const KEPT = FROM_SHEET + `
uniform float uAged;                     // (1: what is kept beside the light is how strong the ink is; else the power that makes ink.js's claim of it)
// Of the twelve copies of a place the one on the film's piece, nearest to P0: the axes change places in turn, and the half turns about them change two signs.
vec3 homeOn(vec3 d) {
  const vec3 P0 = vec3(${P0.join(', ')});
  vec3 best = d; float most = -9.0;
  for (int k = 0; k < 3; k++) {
    vec3 q = d * P0, e = abs(q), s = vec3(q.x < 0.0 ? -1.0 : 1.0, q.y < 0.0 ? -1.0 : 1.0, q.z < 0.0 ? -1.0 : 1.0); float least = min(e.x, min(e.y, e.z)), near = e.x + e.y + e.z;
    if (s.x * s.y * s.z < 0.0) { near -= 2.0 * least; if (e.x == least) s.x = -s.x; else if (e.y == least) s.y = -s.y; else s.z = -s.z; }
    if (near > most) { most = near; best = s * d; }
    d = d.yzx;
  }
  return best;
}
/** The ink that a picture has at the place a of the ball. */
vec4 kept(sampler2D pic, vec3 a) { vec4 c = cubic(pic, pageUv(pageAt(homeOn(vec3(a.y, a.x, -a.z))))); c = c * c * c; return vec4(c.rgb, pow(c.a, uAged)); }
/** The ink at the place d and the time t, by one short walk to the last picture, which was taken the part of a period before; what is new since then is laid on the way (as inkFrom). */
vec4 inkKept(sampler2D pic, vec3 d, float t, float part) {
  float free = 1.0, sec = part * uPeriod; vec4 ink = vec4(0.0); vec3 a = d;
  if (part > 1e-5) { vec3 m = stride(d, t, -0.5 * part), b = stride(m, t - 0.5 * part, -0.5 * part); lay(a, b, t, t - part, windAt(a, t), windAt(b, t - part), 0.0, ink, free); a = b; }
  return ink + free * kept(pic, a) * vec2(pow(uFade, sec), pow(YOUNG, sec)).xxxy;
}
uniform sampler2D uKeptA;                // (the last picture before now)
uniform vec2 uPart;                      // (how long ago it was taken; and the last one before the mirrored moment, how long before that: in periods)
uniform float uNow;`;

/** The forward ink at the places of the page. */
const FORE_FS = (n) => HEAD + `
uniform float uSide;
out vec4 o;` + TURN_PAGE_GLSL + BALL + WIND + inkGLSL(n) + KEPT + `
void main() { o = inkKept(uKeptA, uPage * pageDir((2.0 * gl_FragCoord.xy / uSide - 1.0) * uHalf), uNow, uPart.x); }`;

// ---- the picture

const PICTURE = (n, how) => HEAD + `
uniform int uKinds;                      // (as the painter's: 1 the ink that was blown, 2 the ink that will be caught, 3 both)
uniform vec2 uNudge;
out vec4 o;` + TURN_PAGE_GLSL + BALL + WIND + inkGLSL(n) + KEPT + PARTNER + MEET + CHART + how;

/** today and wind: the film's layer is seen as a zoom window of Orbiflow's sees it (fluid-sphere-zoom-shaders.js, SPHERE_ZOOM_TURN_SHOW_FS), and meets the forward ink by Orbiflow's rule. */
const LAID_FS = (n) => PICTURE(n, TURN_MEET_GLSL + STEEPEN_GLSL + buildSampleCrispGLSL({ fnName: 'sampleDyeCrispS', fixedCrisp: '0.45' }) + buildSampleCrispGLSL({ fnName: 'sampleDyeSoftS' }) + `
uniform sampler2D uLayer, uStrong;
uniform float uSide;
void main() {
  vec3 d; if (!placeOf(gl_FragCoord.xy + uNudge, d)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // (how many cells of the layer a pixel goes: a step on the page is √2 of itself in angle)
  vec2 uv = pageUv(pageAt(homeOn(d))), cells = 0.5 * (length(dFdx(d)) + length(dFdy(d))) * uSide / (2.8284271 * uHalf); float by;
  vec4 film = steepen(uLayer, uv, vec2(1.0 / uSide), vec4(cells.x, 0.0, 0.0, cells.y), sampleDyeSoftS(uLayer, uv, uSide, 0.0), by);
  if (by < 1.0) film = mix(sampleDyeCrispS(uLayer, uv, uSide), film, by);
  vec4 ink = uKinds == 2 ? vec4(0.0) : inkKept(uKeptA, d, uNow, uPart.x), both = meet(ink, film, textureLod(uStrong, uv, 0.0).xy, 1.0);
  o = vec4(lit(uKinds == 1 ? ink.rgb : uKinds == 2 ? film.rgb : both.rgb), 1.0);
}`);

/** one: the same walk for both inks, the second at the partner's place and the mirrored moment. */
const ONE_FS = (n) => PICTURE(n, `
uniform sampler2D uKeptB;                // (the last picture before the mirrored moment)
void main() {
  vec3 d; if (!placeOf(gl_FragCoord.xy + uNudge, d)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 a = (uKinds & 1) != 0 ? inkKept(uKeptA, d, uNow, uPart.x) : vec4(0.0), b = (uKinds & 2) != 0 ? inkKept(uKeptB, partner(d), -uNow, uPart.y) : vec4(0.0);
  o = vec4(lit(meet(a, b)), 1.0);
}`);

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s); gl.deleteShader(s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
  return { p, u };
}

/**
 * The film ways of a scene. shots: pictures a period; side, flowSide: cells a side of a picture of the ink and of a flow; looks: to a cell of the ink (1 or 4); strips: a
 * picture of the ink is traced in so many parts, each a pass by itself. moments, hops: as the painter has them.
 *
 *   *making(wind, blown)  a film, pass by pass: it yields after each, so that some can be made in each frame, and returns the film. wind, blown: what painter.ready() gives for the
 *                         whole wind and for the flow of the jets that blow (without it there is no `today`). They must outlive the film
 *   ready(wind, blown)    the same, all at once
 *   draw(film, { way, …}) a picture, by painter.draw's options: t, view, w, h, target, kinds, soft (of `one`), nudge, clip, parts. (An ink's fade and its life are those that the film was made with)
 *   free(film)
 */
export function createFilm(gl, scene, painter, opts = {}) {
  const { shots = 36, side = 832, flowSide = 192, looks = 1, strips = 4, moments = painter.moments || 60, hops = painter.hops || 48, life = 9 } = opts, n = scene.mouths.length, FORE = 4 * STRONG;
  const vao = gl.createVertexArray(), frame = gl.createFramebuffer(), pageOf = columns(B), fromOf = columns(FROM), programs = {}, fade = scene.fade, period = scene.period;
  const made = (name, vs, fs) => (programs[name] ||= program(gl, vs, fs()));
  const mouths = new Float32Array(4 * n); scene.mouths.forEach(({ at, ink }, i) => mouths.set([...at, ink], 4 * i));
  const put = (unit, kind, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); return unit; };
  function picture(w, h, internal, format, type, data = null) {
    const t = gl.createTexture(); put(0, gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  const ofBytes = (s) => picture(s, s, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), ofInk = (s) => picture(s, s, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), ofPairs = (s) => picture(s, s, gl.RG16F, gl.RG, gl.HALF_FLOAT);
  const inks = picture(scene.inks.wide, scene.inks.count, gl.RGBA16F, gl.RGBA, gl.FLOAT, scene.inks.table); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const strong = [ofPairs(STRONG), ofPairs(STRONG)], fore = ofInk(FORE);

  const begin = ({ p, u }) => { gl.disable(gl.BLEND); gl.bindVertexArray(vao); gl.useProgram(p); if (u.uPage) gl.uniformMatrix3fv(u.uPage, false, pageOf); if (u.uFrom) gl.uniformMatrix3fv(u.uFrom, false, fromOf); if (u.uHalf) gl.uniform2f(u.uHalf, HALF[0], HALF[1]); return u; };
  const into = (t, s) => { gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, s, s); };
  const go = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  /** What every program of the lab's ink is told. The wind stands on the unit 1. claims: the claims of ink.js, else Orbiflow's strength. */
  function tell(u, wind, { parts = 14, claims = false } = {}) {
    const young = claims ? YOUNG : fade; gl.uniform1i(u.uInks, put(0, gl.TEXTURE_2D, inks)); gl.uniform1i(u.uWind, put(1, gl.TEXTURE_3D, wind.wind)); gl.uniform1f(u.uMoments, moments);
    gl.uniform4fv(u.uMouth, mouths); gl.uniform1i(u.uJets, scene.jets); gl.uniform1f(u.uPeriod, period); gl.uniform1f(u.uFade, fade); gl.uniform1i(u.uParts, parts);
    gl.uniform1f(u.uYoung, young); gl.uniform1f(u.uAged, Math.log(young) / Math.log(fade));
  }

  function* making(wind, blown) {
    const film = { wind, ink: [], flows: { today: [], wind: [] }, layers: {}, every: period / shots, side, bytes: 0 }; let work = null, done = false;
    try {
      const flow = made('flow', VS, () => FLOW_FS);
      for (let k = 0; k < shots; k++) {
        const u = begin(flow); gl.uniform1i(u.uWind, 1); gl.uniform1f(u.uMoments, moments); gl.uniform1f(u.uPeriod, period); gl.uniform1f(u.uSide, flowSide); gl.uniform1f(u.uAt, k / shots);
        for (const [way, of] of [['today', blown], ['wind', wind]]) if (of) { const t = film.flows[way][k] = ofPairs(flowSide); film.bytes += 4 * flowSide ** 2; put(1, gl.TEXTURE_3D, of.wind); into(t, flowSide); go(); }
        yield;
      }
      work = ofInk(side);
      const take = made('take', VS, () => TAKE_FS(n)), keep = made('keep', TURN_PROGRAMS.keep[0], () => TURN_PROGRAMS.keep[1]);
      for (let k = 0; k < shots; k++) {
        into(work, side); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        for (let i = 0; i < looks * strips; i++) {
          const u = begin(take), look = Math.floor(i / strips), row = i % strips, y0 = Math.floor((row * side) / strips), y1 = Math.floor(((row + 1) * side) / strips);
          tell(u, wind); gl.uniform1i(u.uHops, put(2, gl.TEXTURE_2D_ARRAY, wind.hop)); gl.uniform1f(u.uHopN, hops); gl.uniform1f(u.uLife, life);
          gl.uniform1f(u.uSide, side); gl.uniform1f(u.uAt, k / shots); gl.uniform1f(u.uShare, 1 / looks); gl.uniform2f(u.uNudge, ...(looks > 1 ? [(look & 1) / 2 - 0.25, (look >> 1) / 2 - 0.25] : [0, 0]));
          into(work, side); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, side, y1 - y0); go(); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
          if (i < looks * strips - 1) yield;
        }
        const u = begin(keep), t = film.ink[k] = ofBytes(side); film.bytes += 4 * side ** 2; gl.uniform1i(u.uSrc, put(3, gl.TEXTURE_2D, work)); into(t, side); go();
        yield;
      }
      done = true; return film;
    } finally { if (work) gl.deleteTexture(work); if (!done) free(film); }
  }
  function ready(wind, blown) { const g = making(wind, blown); for (;;) { const r = g.next(); if (r.done) return r.value; } }
  function free(film) { for (const t of [...film.ink, ...film.flows.today, ...film.flows.wind, ...Object.values(film.layers).map((l) => l.t)]) if (t) gl.deleteTexture(t); film.ink = []; film.flows = { today: [], wind: [] }; film.layers = {}; }

  /** The picture that was taken last before the moment `at` (periods), and how many of the times between two pictures ago that is. */
  function last(at) { const x = (((at % 1) + 1) % 1) * shots, k = Math.floor(x + 1e-4); return { k: k % shots, next: (k + 1) % shots, past: Math.max(0, x - k) }; }

  /** The film's ink at the mirrored moment on its page, by Orbiflow's own program (TURN_LAYER_FS). It stands until another moment is asked for. */
  function layerOf(film, way, now) {
    const l = film.layers[way] ||= { t: ofInk(side), at: NaN }; if (l.at === now) return l.t;
    const { k, next, past } = last(-now), u = begin(made('layer', TURN_PROGRAMS.layer[0], () => TURN_PROGRAMS.layer[1])), v = film.flows[way];
    const units = [film.ink[k], film.ink[next], v[k], v[next]].map((t, i) => put(3 + i, gl.TEXTURE_2D, t));
    ['uIA', 'uIB', 'uVA', 'uVB'].forEach((name, i) => { gl.uniform1i(u[name], units[i]); gl.uniform1i(u[name + '2'], units[i]); }); gl.uniform1i(u.uLut, units[0]);
    gl.uniform3f(u.uT1, past, past * film.every, (1 - past) * film.every); gl.uniform3f(u.uT2, 0, 0, 0); gl.uniform1f(u.uW2, 0); gl.uniform1i(u.uHueN, 0); gl.uniform1i(u.uMode, 2); gl.uniform1i(u.uRes, side);
    into(l.t, side); go(); l.at = now; return l.t;
  }
  /** How strong the two inks are round about, by Orbiflow's own program: the forward ink is found on the page for it, one cell to each of its looks. */
  function measure(film, layer, now, a, opts) {
    let u = begin(made('fore', VS, () => FORE_FS(n))); tell(u, film.wind, opts); gl.uniform1i(u.uKeptA, put(3, gl.TEXTURE_2D, film.ink[a.k])); gl.uniform1f(u.uNow, now); gl.uniform2f(u.uPart, a.past / shots, 0); gl.uniform1f(u.uSide, FORE); into(fore, FORE); go();
    u = begin(made('strong', TURN_PROGRAMS.strong[0], () => TURN_PROGRAMS.strong[1])); gl.uniform1i(u.uRes, STRONG); gl.uniform1i(u.uSrc, put(3, gl.TEXTURE_2D, fore)); gl.uniform1i(u.uLayer, put(4, gl.TEXTURE_2D, layer));
    for (const [to, was, spread] of [[0, 1, 0], [1, 0, 1], [0, 1, 1]]) { gl.uniform1i(u.uWas, put(5, gl.TEXTURE_2D, strong[was])); gl.uniform1i(u.uSpread, spread); into(strong[to], STRONG); go(); }
  }

  function draw(film, { way = 'today', t, view, w, h, target = null, kinds = 3, soft = 0.12, nudge = [0, 0], clip = null, parts = 14 }) {
    const now = t / period, a = last(now), b = last(-now), one = way === 'one', layer = one ? null : layerOf(film, way, now);
    if (!one && kinds === 3) measure(film, layer, now, a, { parts });
    const u = begin(one ? made('one', VS, () => ONE_FS(n)) : made('laid', VS, () => LAID_FS(n))); tell(u, film.wind, { parts, claims: one });
    gl.uniform1i(u.uKeptA, put(3, gl.TEXTURE_2D, film.ink[a.k])); gl.uniform2f(u.uPart, a.past / shots, b.past / shots); gl.uniform1f(u.uNow, now); gl.uniform1i(u.uKinds, kinds); gl.uniform2f(u.uNudge, nudge[0], nudge[1]);
    if (one) { gl.uniform1i(u.uKeptB, put(4, gl.TEXTURE_2D, film.ink[b.k])); gl.uniform1f(u.uSoft, soft); }
    else { gl.uniform1i(u.uLayer, put(4, gl.TEXTURE_2D, layer)); gl.uniform1i(u.uStrong, put(5, gl.TEXTURE_2D, strong[0])); gl.uniform1f(u.uSide, side); }
    gl.uniform1i(u.uChart, view.chart); gl.uniform2f(u.uMiddle, view.middle[0], view.middle[1]); gl.uniform2f(u.uPan, view.pan[0], view.pan[1]); gl.uniform1f(u.uPx, view.px); gl.uniform1f(u.uTall, h); gl.uniformMatrix3fv(u.uToBall, false, view.toBall);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h);
    if (clip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(clip[0], 0, Math.max(0, clip[1] - clip[0]), h); }
    go(); if (clip) gl.disable(gl.SCISSOR_TEST);
  }
  return { making, ready, draw, free };
}
