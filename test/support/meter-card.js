// meter-card.js: a graphics card in plain Node for the meter's own programs (src/fidelity-gl.js), so that a test can show the meter pictures
// and see what it counts. It knows the programs by their source and makes what they make, to the byte: the bytes that Chrome's card gave
// for 294 transfers of the page's own pictures (Sat 26 Dec 2026) are the same here but for a 255th now and then.
//   const gl = meterCard(); tracker.attachGL(gl, {}); tracker.sampleFrame({ picture }, w, h, opts)
// `picture`: what DOWNSAMPLE_FS makes of the scene, 64 by 64 texels of RGBA8 from the foot up, as smallPicture gives it.
import assert from 'node:assert/strict';
import { REDUCE_FS } from '../../src/fidelity-math.js';

export const SIDE = 64;
const byte = (v) => Math.round(255 * Math.max(0, Math.min(1, v))), at = (x, y) => 4 * (SIDE * Math.max(0, Math.min(SIDE - 1, y)) + Math.max(0, Math.min(SIDE - 1, x)));
// (what is worked out below is this shader: where it is changed the card has to come along)
assert.equal([...REDUCE_FS].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7), 424919233, 'REDUCE_FS is another one: bring test/support/meter-card.js along');

/** A small picture as light, 0 to 1, as light(u, v) says at each place of it, with what the shader adds of its edges. */
export function smallPicture(light) {
  const p = new Uint8Array(4 * SIDE * SIDE), l = new Float64Array(SIDE * SIDE);
  for (let i = 0; i < l.length; i++) l[i] = light(((i % SIDE) + 0.5) / SIDE, (Math.floor(i / SIDE) + 0.5) / SIDE);
  for (let i = 0; i < l.length; i++) {
    const x = i % SIDE, dx = l[x < SIDE - 1 ? i + 1 : i] - l[x ? i - 1 : i], dy = l[Math.min(i + SIDE, x + SIDE * (SIDE - 1))] - l[Math.max(i - SIDE, x)], edge = Math.hypot(dx, dy);
    p[4 * i] = byte(l[i]); p[4 * i + 1] = byte(2 * edge); p[4 * i + 2] = byte(1.35 * edge); p[4 * i + 3] = 128;
  }
  return p;
}
const then = new Float64Array(3);
/** A place between the texels, 0 to 1, into `then`: its light, its edges and its finest edges. */
function read(p, u, v) {
  const x = u * SIDE - 0.5, y = v * SIDE - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = Math.round(256 * (x - x0)) / 256, fy = Math.round(256 * (y - y0)) / 256;
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  for (let k = 0; k < 3; k++) then[k] = ((p[a + k] * (1 - fx) + p[b + k] * fx) * (1 - fy) + (p[c + k] * (1 - fx) + p[d + k] * fx) * fy) / 255;
}
/** What each sixteenth of a picture changed from the one before, where the camera had taken that: 16 texels. */
export function changeOf(now, was, { uShiftUv: [sx, sy], uZoomRatio, uDiscMask: m = [0, 0, 0, 0.5], uAside: [bx, by, wx, wy] = [0, 0, 0, 0], uRotRad = 0, uAspect = 1 }) {
  const c = Math.cos(uRotRad), s = Math.sin(uRotRad), sum = new Float64Array(64), out = new Uint8Array(64), most = (bx || by) && m[0] > 0 && m[1] > 0 ? Math.max(0.88, Math.max(0, 1 - 2.5 / (64 * Math.min(m[0], m[1]))) ** 2) : 0.88;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let k = 1, dx = (x + 0.5) / SIDE - bx - m[3], dy = (y + 0.5) / SIDE - by - 0.5;
    if (m[0] > 0 && m[1] > 0) { const q = (dx / m[0]) ** 2 + (dy / m[1]) ** 2; if (q > most) continue; k = m[2] < 0.75 ? Math.sqrt(1 - q) : 1 - q; }
    if (uRotRad) { const ax = dx * uAspect; dx = (c * ax + s * dy) / uAspect; dy = c * dy - s * ax; }
    const pu = m[3] + (dx - k * sx) / uZoomRatio + wx, pv = 0.5 + (dy - k * sy) / uZoomRatio + wy, i = 4 * (4 * (y >> 4) + (x >> 4)), o = 4 * (SIDE * y + x);
    if (pu < 0.015 || pu > 0.985 || pv < 0.015 || pv > 0.985) continue;
    read(was, pu, pv);
    for (let n = 0; n < 3; n++) sum[i + n] += (now[o + n] / 255 - then[n]) ** 2;
    sum[i + 3]++;
  }
  for (let i = 0; i < 64; i++) if (sum[i | 3]) out[i] = (i & 3) === 3 ? byte(sum[i] / 256) : byte(Math.sqrt(sum[i] / sum[i | 3]));
  return out;
}
/** The half-plane's own row: how the fine contrast of the picture's top and foot changed, gain and loss, in four looks across each. */
function edgesOf(now, was, { uShiftUv: [sx, sy], uZoomRatio, uRotRad = 0, uAspect = 1 }) {
  const c = Math.cos(uRotRad), s = Math.sin(uRotRad), out = new Uint8Array(16);
  for (let i = 0; i < 4; i++) for (let side = 0; side < 2; side++) {
    let a = 0, b = 0, n = 0;
    for (let j = 0; j < 4; j++) for (let x = 16 * i; x < 16 * i + 16; x++) {
      const y = side ? j : SIDE - 1 - j; let dx = ((x + 0.5) / SIDE - 0.5) * uAspect, dy = (y + 0.5) / SIDE - 0.5;
      [dx, dy] = [(c * dx + s * dy) / uAspect, -s * dx + c * dy];
      const u = 0.5 + (dx - sx) / uZoomRatio, v = 0.5 + (dy - sy) / uZoomRatio;
      if (Math.min(u, v, 1 - u, 1 - v) < 0.007) continue;
      read(was, u, v); a += now[at(x, y) + 2] / 255; b += then[2]; n++;
    }
    const score = n < 32 ? 0 : (a - b) / Math.max(1, 0.09 * n, a, b);
    out[4 * i + 2 * side] = byte(score); out[4 * i + 2 * side + 1] = byte(-score);
  }
  return out;
}
/** How each sixteenth of it looks: 16 texels. (Of a picture that stands aside each place counts as its own sixteenth does, which goes along with it) */
function looksOf(p, { uDisc: [rx, ry, cx, cy] = [0, 0, 0, 0], uGrid: [gx, gy] = [0, 0] } = {}) {
  const out = new Uint8Array(64), mid = (v, off) => ((Math.floor((v + 0.5 - off) / 16) + 0.5) * 16 + off) / SIDE;
  const counts = (x, y) => { if (!(rx > 0)) return 1; const t = Math.max(0, Math.min(1, (Math.hypot((mid(x, gx) - cx) / rx, (mid(y, gy) - cy) / ry) - 0.72) / 0.32)); return 1 - t * t * (3 - 2 * t); };
  for (let i = 0; i < 16; i++) {
    const sum = [0, 0, 0, 0]; let all = 0;
    for (let n = 0; n < 256; n++) { const x = 16 * (i & 3) + (n & 15), y = 16 * (i >> 2) + (n >> 4), o = at(x, y), l = p[o] / 255, e = p[o + 1] / 255, f = p[o + 2] / 255, w = counts(x, y); all += w; sum[0] += w * l; sum[1] += w * e; sum[2] += w * f; sum[3] += w * (f < 0.015 || (l > 0.9 && f < 0.025)); }
    out.set(sum.map((v) => byte(v / Math.max(all, 0.001))), 4 * i);
  }
  return out;
}

export function meterCard() {
  let target = null, buffer = null, program = null, unit = 0, view = [0, 0, 0, 0];
  const textures = [], set = (place, value) => { if (place) place.of.told[place.name] = value; }, row = (t, y) => 4 * t.w * y;
  const nothing = () => {}, thing = () => ({});
  return {
    TEXTURE0: 0, TEXTURE1: 1, PIXEL_PACK_BUFFER: 3, SYNC_GPU_COMMANDS_COMPLETE: 4, CONDITION_SATISFIED: 5, ALREADY_SIGNALED: 6, TIMEOUT_EXPIRED: 7,
    isContextLost: () => false, getExtension: () => null, getParameter: () => null, createVertexArray: thing, bindVertexArray: nothing, deleteVertexArray: nothing,
    createShader: thing, shaderSource: (s, text) => { s.text = text; }, compileShader: nothing, getShaderParameter: () => true, deleteShader: nothing,
    createProgram: () => ({ told: {} }), attachShader: (p, { text }) => { p.makes = /uPrev;/.test(text) ? 'change' : /uDyeScale;/.test(text) ? 'look' : /uTexel;/.test(text) ? 'small' : p.makes; },
    linkProgram: nothing, getProgramParameter: () => true, deleteProgram: nothing, useProgram: (p) => { program = p; }, getUniformLocation: (of, name) => ({ of, name }),
    uniform1i: set, uniform1f: set, uniform2f: (l, ...v) => set(l, v), uniform4f: (l, ...v) => set(l, v),
    createTexture: thing, deleteTexture: nothing, activeTexture: (n) => { unit = n; }, bindTexture: (_, t) => { textures[unit] = t; }, texParameteri: nothing,
    texImage2D: (_t, _l, _i, w, h) => Object.assign(textures[unit], { w, h, px: new Uint8Array(4 * w * h) }),
    createFramebuffer: thing, deleteFramebuffer: nothing, bindFramebuffer: (_, f) => { target = f; }, framebufferTexture2D: (_t, _a, _k, texture) => { target.texture = texture; },
    createBuffer: thing, deleteBuffer: nothing, bindBuffer: (_, b) => { buffer = b; }, bufferData: (_, n) => { buffer.px = new Uint8Array(n); },
    fenceSync: thing, deleteSync: nothing, clientWaitSync() { return this.CONDITION_SATISFIED; }, getBufferSubData: (_, from, out) => out.set(buffer.px.subarray(from, from + out.length)),
    enable: nothing, disable: nothing, flush: nothing, viewport: (...v) => { view = v; },
    drawArrays() {
      const [first, second] = textures, to = target?.texture;
      // (a program that is told another row than the one it draws into takes its sixteenths from outside the picture)
      if (program.makes === 'change' || program.makes === 'look') assert.equal(program.told.uRow ?? 0, view[1], `${program.makes}: the row it is told, and the one it draws into`);
      if (program.makes === 'small') to.px.set(first.picture);
      else if (program.makes === 'change') { to.px.set(changeOf(first.px, second.px, program.told), row(to, view[1])); if (view[3] > 4) to.px.set(edgesOf(first.px, second.px, program.told), row(to, view[1] + 4)); }
      else if (program.makes === 'look') to.px.set(looksOf(first.px, program.told), row(to, view[1]));
    },
    readPixels: (x, y, w, h, _f, _t, offset) => { const from = target.texture; for (let j = 0; j < h; j++) buffer.px.set(from.px.subarray(row(from, y + j) + 4 * x, row(from, y + j) + 4 * (x + w)), offset + 4 * w * j); },
  };
}
