// _fluid-card.js — the fluid's own engine (src/fluid-gl.js) in plain Node, on a card that draws nothing and keeps what it is told: of every draw the
// program's text and the values of its uniforms. So a test asks what the card is handed (test/fluid-soft-end.test.js), and may run that text with those
// very values (test/ball-fluid.test.js, with _glsl-card.js); and which picture each draw read and wrote (test/stars-in-a-zoom.test.js: `units`, `into`).
// (A uniform that is written into a text, src/gl-utils.js withFacts, stands among the values as what it is there, and the text is told whole.)
import { createFluidGL } from '../src/fluid-gl.js';
import { factsOf, wholeText } from './_gl-mock.js';

/** What the engine's record says of the pictures of a piece that has no sheets (src/fluid-gl-grids.js) and of a picture that is not softer (src/plan-late.js, SOFTER), for a test that hands one part of the engine a record of its own making. */
export const ONE_SQUARE = Object.freeze({ softer: Object.freeze({ size: 1, ink: 1 }), inkPart: 1, across: 1, down: 1, texSide: (res) => res, usedRows: (res) => res, blitPiece(fbo, res) { this.blit(fbo, res, res); } });

/** A unit has a picture of each kind of its own, and a sampler reads the one of its kind. */
const KINDS = { TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_2D_ARRAY: 0x8c1a }, READS = { sampler2D: KINDS.TEXTURE_2D, samplerCube: KINDS.TEXTURE_CUBE_MAP, sampler2DArray: KINDS.TEXTURE_2D_ARRAY };

/** A WebGL2 that keeps, for every draw, the program and the values its uniforms held; the texture that each unit had, { id, w }, and the one that was drawn into (null: the canvas). */
export function recordingGL({ halfFloats = true } = {}) {
  let id = 1, prog = null, clip = false, lastType = null, unit = 0, target = null;
  const units = [], kinds = [];
  const real = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86,
    FRAMEBUFFER_COMPLETE: 0x8cd5, INVALID_INDEX: 0xffffffff, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515, COLOR_ATTACHMENT0: 0x8ce0, TEXTURE0: 0x84c0,
    MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, SCISSOR_TEST: 0x0c11, NO_ERROR: 0, ...KINDS,
  };
  const draws = [], enums = new Map();
  const base = {
    createProgram: () => ({ id: id++, names: [], src: '', facts: {}, values: {} }),
    createShader: (type) => ({ id: id++, type }),
    shaderSource: (s, src) => { s.src = wholeText(src); s.facts = factsOf(src); s.names = [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)(?:\[\w+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, s) => { p.names.push(...(s.names || [])); p.src += s.src || ''; Object.assign(p.facts, s.facts); },
    linkProgram: (p) => { p.names = [...new Set(p.names)]; },
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getProgramParameter: (p, k) => (k === real.ACTIVE_UNIFORMS ? p.names.length : true),
    getActiveUniform: (p, i) => ({ name: p.names[i], size: 1, type: 0 }),
    getUniformLocation: (p, name) => (p.names.includes(name.replace(/\[0\]$/, '')) ? { p, name: name.replace(/\[0\]$/, '') } : null),
    getUniformBlockIndex: () => 0, getExtension: () => ({}), getError: () => 0,
    // (a card with no half floats: a sheet of that kind, the last one given a size, cannot be drawn into)
    texImage2D: (...a) => { lastType = a[7]; if (units[unit]) units[unit].w = a[3]; }, texImage3D: (...a) => { lastType = a[8]; },
    activeTexture: (u) => { unit = u - real.TEXTURE0; }, bindTexture: (kind, t) => { units[unit] = t; kinds[unit] = { ...kinds[unit], [kind]: t }; },
    bindFramebuffer: (_, f) => { target = f; }, framebufferTexture2D: (_, at, __, t) => { if (target) { target.tex = t; (target.all ??= {})[at] = t; } }, framebufferTextureLayer: (_, at, t) => { if (target) { target.tex = t; (target.all ??= {})[at] = t; } },
    checkFramebufferStatus: () => (!halfFloats && lastType === gl.HALF_FLOAT ? 0 : real.FRAMEBUFFER_COMPLETE),
    getParameter: (k) => (k === real.MAX_DRAW_BUFFERS || k === real.MAX_COLOR_ATTACHMENTS ? 0 : 8192), isContextLost: () => false,
    useProgram: (p) => { prog = p; },
    enable: (k) => { if (k === real.SCISSOR_TEST) clip = true; }, disable: (k) => { if (k === real.SCISSOR_TEST) clip = false; },
    drawArrays: () => { if (prog) draws.push({ src: prog.src, clip, u: { ...prog.facts, ...prog.values }, units: units.slice(), into: target ? target.tex : null, all: target ? Object.values(target.all || {}) : [], kinds: kinds.slice() }); },
    drawArraysInstanced: () => base.drawArrays(),
  };
  for (const name of ['createTexture', 'createFramebuffer', 'createRenderbuffer', 'createBuffer', 'createVertexArray', 'createQuery', 'createSampler', 'fenceSync']) base[name] = () => ({ id: id++ });
  const gl = new Proxy(base, {
    get(t, key) {
      if (key in t) return t[key];
      if (key in real) return real[key];
      const name = String(key);
      if (/^uniform/.test(name)) return (loc, ...v) => { if (loc && loc.p) loc.p.values[loc.name] = name.startsWith('uniformMatrix') ? Array.from(v[1]) : /v$/.test(name) ? Array.from(v[0]) : v.length === 1 ? v[0] : v; };
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) { if (!enums.has(name)) enums.set(name, 0x10000 + enums.size); return enums.get(name); }
      return () => undefined;
    },
    set(t, key, v) { t[key] = v; return true; },
  });
  return { gl, draws };
}

const samplers = new Map();
/**
 * What a browser would refuse of these draws: a sampler of the program, whether the shader comes to it or not, stands on a unit that has a picture that is written ("Feedback loop formed between Framebuffer and
 * active Texture"). The draw is not made then, and nothing is thrown: on Mon 28 Dec 2026 the ink that is going to be caught was black in every browser on a print that stood, and right on every card that asks nothing. Gives the samplers by name.
 */
export function readTheirTarget(draws) {
  const found = new Set();
  for (const { src, u, kinds, all } of draws) {
    if (!all.length) continue;
    if (!samplers.has(src)) samplers.set(src, [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?(sampler\w+)\s+([^;]+);/g)].flatMap((m) => m[2].split(',').map((x) => [x.trim().replace(/\[.*/, ''), READS[m[1]]])));
    for (const [name, kind] of samplers.get(src)) for (const at of [u[name] ?? 0].flat()) { const t = kinds[at] && kinds[at][kind]; if (t && all.includes(t)) found.add(name); }
  }
  return [...found];
}

/**
 * The flat engine on that card, on the screen of a phone, a tablet or a desktop (`gpuClass`: with another card than such a one has; `name`: what the card says it is, by which the engine knows its class; one with pictures of 16,384 texels a side then, as his have).
 * The time is the test's own, and `wait` moves it: the engine takes a tenth of a second without a frame for rest, and a busy
 * machine's pause between two frames here read as one (Sun 13 Dec 2026, at a load of 134).
 */
export function flatEngine(device, getKnob, gpuClass = { phone: 'mobile_mid', tablet: 'tablet_high', desktop: 'desktop_high' }[device], name = null, more = {}) {
  const { gl, draws } = recordingGL(), param = gl.getParameter;
  if (name) gl.getParameter = (k) => (k === gl.RENDERER ? name : k === gl.MAX_TEXTURE_SIZE ? 16384 : param(k));
  let clock = 1000;
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true, writable: true });
  const size = { phone: [443, 771], tablet: [1024, 1366], desktop: [1440, 900] }[device], touch = device !== 'desktop';
  const was = { document: globalThis.document, window: globalThis.window, screen: globalThis.screen };
  const canvas = { width: 0, height: 0, style: {}, className: '', setAttribute() {}, getAttribute: () => null, addEventListener() {}, getContext: (k) => (k === 'webgl2' ? gl : null) };
  canvas.parentElement = { insertBefore() {} };
  globalThis.document = { createElement: () => canvas };
  globalThis.screen = { width: size[0], height: size[1] };
  globalThis.window = { devicePixelRatio: 2, innerWidth: size[0], innerHeight: size[1], matchMedia: () => ({ matches: touch }) };
  const f = createFluidGL({ parentElement: canvas.parentElement, setAttribute() {}, addEventListener() {} }, { getKnob, gpuClass, ...more });
  f.setVisible(true);
  return { f, gl, canvas, draws, size, wait(ms) { clock += ms; }, restore() { delete performance.now; for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } };
}
