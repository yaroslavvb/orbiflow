// painter.js — the ink of jets that run both ways in time, found by walking along the flow.
//
// The flow is a book (harmonics.js): one period of a wind that keeps the law of time. Nothing of the ink is kept. The ink at a pixel is found by going back
// along the wind to the mouth that it came out of. What will be caught is not another matter: by the law it is what stands at the partner's place at the
// mirrored moment, so it is asked of the same function. Whatever the one kind looks like, the other looks like, run backwards.

import { HEAD, VS, BALL, WIND } from './glsl.js';
import { MOUTHS, INK, TRACE, SHEET, FROM_SHEET, PARTNER, MEET } from './ink.js';
import { legendre } from './harmonics.js';
import { PEIRCE_GLSL } from '../src/sphere-chart.js';

// ---- the wind, out of its numbers

// uRows: for each circle of the ball and each m (0, 2, 4 …) what goes with cos mφ and sin mφ in the flow along φ and along θ
const WIND_FS = HEAD + `
uniform sampler2D uRows;
uniform vec2 uSize;
uniform int uM;
uniform float uScale;
out vec4 o;` + BALL + `
void main() {
  vec3 d = atlasDir(gl_FragCoord.xy / uSize);
  float n = float(textureSize(uRows, 0).y), y = acos(clamp(d.z, -1.0, 1.0)) / 3.14159265358979 * n - 0.5, i = floor(y), f = y - i, f2 = f * f, f3 = f2 * f, rho = length(d.xy);
  vec4 w = vec4(-0.5 * f3 + f2 - 0.5 * f, 1.5 * f3 - 2.5 * f2 + 1.0, -1.5 * f3 + 2.0 * f2 + 0.5 * f, 0.5 * f3 - 0.5 * f2);
  vec2 e = rho > 1e-6 ? d.xy / rho : vec2(1.0, 0.0), e2 = vec2(e.x * e.x - e.y * e.y, 2.0 * e.x * e.y), c = vec2(1.0, 0.0);
  float vf = 0.0, vt = 0.0;
  for (int k = 0; k <= uM; k++) {
    vec4 q = vec4(0.0);
    for (int j = 0; j < 4; j++) {
      // (past a pole the circle goes on down the other side, half a turn on: with m even that is the same number, but both directions there are turned about)
      float r = i + float(j) - 1.0, s = 1.0; if (r < 0.0) { r = -1.0 - r; s = -1.0; } if (r > n - 1.0) { r = 2.0 * n - 1.0 - r; s = -1.0; }
      q += w[j] * s * texelFetch(uRows, ivec2(k, int(r)), 0);
    }
    vf += q.x * c.x + q.y * c.y; vt += q.z * c.x + q.w * c.y;
    c = vec2(c.x * e2.x - c.y * e2.y, c.x * e2.y + c.y * e2.x);
  }
  o = vec4(uScale * vec3(vt * d.z * e.x - vf * e.y, vt * d.z * e.y + vf * e.x, -vt * rho), 1.0);
}`;

/** The table of one moment of a book for WIND_FS. */
function rowsOf(L, rows, leg, a, at) {
  const M = Math.floor(L / 2) + 1, out = new Float32Array(4 * M * rows);
  for (let r = 0; r < rows; r++) {
    const { Q, D } = leg[r]; let k = at;
    for (let l = 1; l <= L; l++) for (let m = l % 2 ? 2 : 0; m <= l; m += 2) {
      const x = a[k++], i = (l * (l + 1)) / 2 + m, o = 4 * (r * M + m / 2);
      if (l % 2) { out[o + 1] += x * D[i]; out[o + 2] -= x * m * Q[i]; } else { out[o] += x * D[i]; out[o + 3] += x * m * Q[i]; }
    }
  }
  return out;
}

// ---- a hop: where the fluid at a place stood one hop earlier, and how near a mouth it came on the way

const HOP_FS = (n) => HEAD + `
uniform vec2 uSize;
uniform float uT, uHop;                  // (periods)
out vec4 o;` + BALL + WIND + MOUTHS(n) + `
float nearest(vec3 d) { float b = 9.0; for (int i = 0; i < MOUTHS; i++) { vec3 e = d - uMouth[i].xyz; b = min(b, dot(e, e)); } return b; }
void main() {
  vec3 d = atlasDir(gl_FragCoord.xy / uSize), p = d; float near = nearest(p);
  for (int i = 0; i < 6; i++) { p = stride(p, uT - uHop * float(i) / 6.0, -uHop / 6.0); near = min(near, nearest(p)); }
  o = vec4(p - d, sqrt(near));
}`;

// ---- a sheet: the ink at a whole hop (uAt), by the whole walk

const SHEET_FS = (n) => HEAD + `
uniform float uSide, uAt;
uniform vec2 uNudge;                     // (where in a texel it is looked, in parts of one)
out vec4 o;` + BALL + WIND + INK(n) + TRACE + SHEET + `
void main() { o = traceFrom(sheetDir((gl_FragCoord.xy + uNudge) / uSide), uAt, 0.0, vec4(0.0), 1.0); }`;

// ---- the picture: the place of the ball under a pixel of the chart

const CHART = `
uniform vec2 uMiddle, uPan;              // (the picture's middle, px from its left and its top; how far the sheet is slid)
uniform float uPx;                       // (px to a unit of the chart)
uniform int uChart;                      // (0: Peirce's square, 1: from straight above, 2: the ball itself)
uniform mat3 uToBall;                    // (from the picture's frame to the cube's)
uniform float uTall;` + PEIRCE_GLSL + `
bool placeOf(vec2 px, out vec3 d) {
  vec2 z = vec2(px.x - uMiddle.x, uTall - px.y - uMiddle.y) / uPx; z.y = -z.y; vec3 p;
  if (uChart == 0) p = peirceToS2(z - uPan);
  else if (uChart == 1) { float r2 = dot(z, z); p = vec3(2.0 * z, 1.0 - r2) / (1.0 + r2); }
  else { float r2 = dot(z, z); if (r2 >= 1.0) return false; p = vec3(z, sqrt(1.0 - r2)); }
  d = normalize(uToBall * p); return true;
}`;

const PICTURE = (n, how) => HEAD + `
uniform float uNow;                      // (the clock, in periods)
uniform int uKinds;                      // (1: the ink that was blown, 2: the ink that will be caught, 3: both)
uniform vec2 uNudge;
out vec4 o;` + BALL + WIND + INK(n) + how + PARTNER + MEET + CHART + `
void main() {
  vec3 d; if (!placeOf(gl_FragCoord.xy + uNudge, d)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 a = (uKinds & 1) != 0 ? blown(d) : vec4(0.0), b = (uKinds & 2) != 0 ? caught(d) : vec4(0.0);
  o = vec4(lit(meet(a, b)), 1.0);
}`;
/** The whole walk at every pixel, and the short one from two sheets: the last one before now, and the last one before the mirrored moment. */
const TRACED_FS = (n) => PICTURE(n, TRACE + PARTNER.replace('partner', 'mate') + `
vec4 blown(vec3 d) { return inkTraced(d, uNow); }
vec4 caught(vec3 d) { return inkTraced(mate(d), -uNow); }`);
const RELAYED_FS = (n) => PICTURE(n, FROM_SHEET + PARTNER.replace('partner', 'mate') + `
uniform sampler2D uSheetA, uSheetB;
uniform vec2 uPart;
vec4 blown(vec3 d) { return inkFrom(uSheetA, d, uNow, uPart.x); }
vec4 caught(vec3 d) { return inkFrom(uSheetB, mate(d), -uNow, uPart.y); }`);

function program(gl, fs) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + text.split('\n').map((l, i) => `${i + 1}  ${l}`).slice(0, 400).join('\n').slice(0, 200));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i), key = name.replace('[0]', ''); u[key] = gl.getUniformLocation(p, name); }
  return { p, u };
}

/**
 * A painter for the lab's scene (scene.js). size: cells a side of a half of the ball; moments, hops: how many of each a period has.
 */
export function createPainter(gl, scene, { size = 256, moments = 60, hops = 48, side = 1024 } = {}) {
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
  const vao = gl.createVertexArray(), frame = gl.createFramebuffer(), n = scene.mouths.length, W = 2 * size, H = size, ROWS = 256;
  const windP = program(gl, WIND_FS), hopP = program(gl, HOP_FS(n)), sheetP = program(gl, SHEET_FS(n)), tracedP = program(gl, TRACED_FS(n)), relayedP = program(gl, RELAYED_FS(n));
  const mouths = new Float32Array(4 * n); scene.mouths.forEach(({ at, ink }, i) => mouths.set([...at, ink], 4 * i));
  const tex = (unit, kind, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); };
  const how = (kind, filter, wrapT = gl.CLAMP_TO_EDGE) => { gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(kind, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (kind === gl.TEXTURE_3D) gl.texParameteri(kind, gl.TEXTURE_WRAP_R, wrapT); };
  // the inks' table: moments along, inks up
  const inks = gl.createTexture(); tex(0, gl.TEXTURE_2D, inks);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, scene.inks.wide, scene.inks.count, 0, gl.RGBA, gl.FLOAT, scene.inks.table); how(gl.TEXTURE_2D, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const rows = gl.createTexture();
  const into = (t, layer, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, layer); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const begin = ({ p }) => { gl.disable(gl.BLEND); gl.bindVertexArray(vao); gl.useProgram(p); };

  /** A flow made ready: its moments and its hops, on the card. book: { L, N, a }, its numbers in radians a second. */
  function ready(book) {
    const wind = gl.createTexture(), hop = gl.createTexture(), { L, N, a } = book, count = a.length / N, M = Math.floor(L / 2);
    const leg = Array.from({ length: ROWS }, (_, r) => legendre(L, Math.cos((Math.PI * (r + 0.5)) / ROWS)));
    tex(1, gl.TEXTURE_3D, wind); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, W, H, moments, 0, gl.RGBA, gl.HALF_FLOAT, null); how(gl.TEXTURE_3D, gl.LINEAR, gl.REPEAT);
    tex(2, gl.TEXTURE_2D_ARRAY, hop); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, W, H, hops, 0, gl.RGBA, gl.HALF_FLOAT, null); how(gl.TEXTURE_2D_ARRAY, gl.LINEAR);
    // (the wind as a part of the period: radians to a period)
    begin(windP); gl.uniform2f(windP.u.uSize, W, H); gl.uniform1i(windP.u.uM, M); gl.uniform1f(windP.u.uScale, scene.period); gl.uniform1i(windP.u.uRows, 0);
    for (let k = 0; k < moments; k++) {
      const at = (k * N) / moments; if (at % 1) throw new Error('the book has not that moment');
      tex(0, gl.TEXTURE_2D, rows); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, M + 1, ROWS, 0, gl.RGBA, gl.FLOAT, rowsOf(L, ROWS, leg, a, at * count)); how(gl.TEXTURE_2D, gl.NEAREST);
      into(wind, k, W, H);
    }
    begin(hopP); tex(1, gl.TEXTURE_3D, wind); gl.uniform1i(hopP.u.uWind, 1); gl.uniform1f(hopP.u.uMoments, moments); gl.uniform2f(hopP.u.uSize, W, H); gl.uniform1f(hopP.u.uHop, 1 / hops); gl.uniform4fv(hopP.u.uMouth, mouths);
    for (let k = 0; k < hops; k++) { gl.uniform1f(hopP.u.uT, k / hops); into(hop, k, W, H); }
    return { wind, hop, sheets: [], tick: 0, free() { gl.deleteTexture(wind); gl.deleteTexture(hop); for (const s of this.sheets) gl.deleteTexture(s.t); } };
  }

  /** Where a program's pixels stand. */
  function aim(u, view, h) { gl.uniform1i(u.uChart, view.chart); gl.uniform2f(u.uMiddle, view.middle[0], view.middle[1]); gl.uniform2f(u.uPan, view.pan[0], view.pan[1]); gl.uniform1f(u.uPx, view.px); gl.uniform1f(u.uTall, h); gl.uniformMatrix3fv(u.uToBall, false, view.toBall); }
  /** What every program of the ink is told, with the flow on the units 1 and 2. */
  function tell(u, flow, { life = 9, fade = scene.fade, parts = 14 } = {}) {
    tex(0, gl.TEXTURE_2D, inks); tex(1, gl.TEXTURE_3D, flow.wind); tex(2, gl.TEXTURE_2D_ARRAY, flow.hop);
    gl.uniform1i(u.uInks, 0); gl.uniform1i(u.uWind, 1); gl.uniform1i(u.uHops, 2); gl.uniform4fv(u.uMouth, mouths); gl.uniform1i(u.uJets, scene.jets);
    gl.uniform1f(u.uMoments, moments); gl.uniform1f(u.uHopN, hops); gl.uniform1f(u.uPeriod, scene.period); gl.uniform1f(u.uFade, fade); gl.uniform1f(u.uLife, life); gl.uniform1i(u.uParts, parts);
  }

  // The sheets of a flow, by their hop; the two that a moment asks for are traced when it does.
  function sheetOf(flow, n, opts) {
    const k = ((n % hops) + hops) % hops; let s = flow.sheets.find((x) => x.k === k);
    if (s) { s.used = ++flow.tick; return s; }
    s = flow.sheets.length < 4 ? { t: gl.createTexture(), k: -1, used: 0 } : flow.sheets.reduce((a, b) => (b.used < a.used ? b : a));
    if (s.k < 0) { flow.sheets.push(s); tex(3, gl.TEXTURE_2D, s.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, side, side, 0, gl.RGBA, gl.HALF_FLOAT, null); how(gl.TEXTURE_2D, gl.LINEAR); }
    s.k = k; s.used = ++flow.tick; begin(sheetP); const { u } = sheetP; tell(u, flow, opts); gl.uniform1f(u.uSide, side); gl.uniform1f(u.uAt, k); gl.uniform2f(u.uNudge, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0); gl.viewport(0, 0, side, side); gl.drawArrays(gl.TRIANGLES, 0, 3);
    return s;
  }

  /** A picture. t: seconds. view: { chart, middle: [x, y] (px), px (to a unit of the chart), pan, toBall (by columns) }. kinds: 1 blown, 2 caught, 3 both. whole: the whole walk at every pixel. clip: [x0, x1]. */
  function draw(flow, { t, view, w, h, target = null, kinds = 3, soft = 0.12, whole = false, nudge = [0, 0], clip = null, ...opts }) {
    const now = t / scene.period, p = whole ? tracedP : relayedP, { u } = p, na = Math.floor(now * hops + 1e-4), nb = Math.floor(-now * hops + 1e-4);
    const A = whole ? null : sheetOf(flow, na, opts), B = whole ? null : sheetOf(flow, nb, opts);
    begin(p); tell(u, flow, opts);
    if (!whole) { tex(3, gl.TEXTURE_2D, A.t); tex(4, gl.TEXTURE_2D, B.t); gl.uniform1i(u.uSheetA, 3); gl.uniform1i(u.uSheetB, 4); gl.uniform2f(u.uPart, Math.max(0, now - na / hops), Math.max(0, -now - nb / hops)); }
    gl.uniform1f(u.uSoft, soft); gl.uniform1f(u.uNow, now); gl.uniform1i(u.uKinds, kinds); gl.uniform2f(u.uNudge, nudge[0], nudge[1]);
    aim(u, view, h);
    // (clip: only the pixels from the one x to the other, for two pictures beside each other in one)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h);
    if (clip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(clip[0], 0, Math.max(0, clip[1] - clip[0]), h); }
    gl.drawArrays(gl.TRIANGLES, 0, 3); if (clip) gl.disable(gl.SCISSOR_TEST);
  }
  let driftP = null;
  /** How far the wind carries what is at each pixel in dt seconds (from t on), into the frame that is bound: DRIFT_FS. */
  function drift(flow, { t, dt, view, w, h, target = null }) {
    driftP ||= program(gl, DRIFT_FS); begin(driftP); const { u } = driftP; tex(1, gl.TEXTURE_3D, flow.wind); gl.uniform1i(u.uWind, 1); gl.uniform1f(u.uMoments, moments); gl.uniform1f(u.uNow, t / scene.period); gl.uniform1f(u.uStep, dt / scene.period); aim(u, view, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { ready, draw, drift };
}

/** For the measures (check/measure.mjs): how far the wind carries what is at a pixel in `dt` seconds, in px across and up, at every pixel of a view; into a target of floats. */
export const DRIFT_FS = HEAD + `
uniform float uNow, uStep;               // (periods)
out vec4 o;` + BALL + WIND + CHART + `
void main() {
  vec3 d, dx, dy; if (!placeOf(gl_FragCoord.xy, d) || !placeOf(gl_FragCoord.xy + vec2(0.5, 0.0), dx) || !placeOf(gl_FragCoord.xy + vec2(0.0, 0.5), dy)) { o = vec4(0.0); return; }
  vec3 a = 2.0 * (dx - d), b = 2.0 * (dy - d), w = stride(d, uNow, uStep) - d;
  float aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), det = aa * bb - ab * ab;
  o = vec4((bb * dot(a, w) - ab * dot(b, w)) / det, (aa * dot(b, w) - ab * dot(a, w)) / det, 0.0, 1.0);
}`;
