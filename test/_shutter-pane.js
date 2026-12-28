// _shutter-pane.js — the pane's shutter for the hyperbolic plane, run whole in plain Node: chain-gl.js over a card that works out each of its passes by the shaders' own words (_glsl-card.js), and a pattern that a formula
// tells. So a picture in the midst of a motion is held against the mean of the pattern along the way that it came (chain-gl-kept.test.js, chain-gl-deep.test.js).
import { createChainGL } from '../src/chain-gl.js';
import { srgbChanToLin } from '../src/gl-math.js';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { createMockGl } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

export const STEP = 1 / 60;

/**
 * The pane's shutter over a card that keeps what each draw was told: `passes`, the draws since they were emptied; `made()`, how many pictures were made; `light(x, y)`, what stands at a
 * place of the window, css px, worked out by the shaders' own words when it is asked for. `draw(light, ...)`: a frame of its own, whose sharp picture has the light that a function of [u, v] tells.
 */
export function paneOf(W, H) {
  const realNow = Object.getOwnPropertyDescriptor(performance, 'now'), passes = [], bound = [];
  let prog = null, u = {}, unit = 0, into = null, size = [1, 1], shown = null, made = 0, clock = 1000;
  const keep = (n) => (loc, ...v) => { if (loc) u[loc.name] = n === 1 ? v[0] : v; }, list = (loc, v) => { if (loc) u[loc.name] = Array.from(v); }, black = () => [0, 0, 0, 1];
  /** What a draw leaves, as a function of [u, v]: from the pictures as they are now. */
  const pictureOf = (text) => {
    const told = { ...u }, [w, h] = size;
    for (const [, name] of text.matchAll(/uniform sampler2D (\w+);/g)) told[name] = bound[told[name] || 0]?.light || black;
    for (const [, name] of text.matchAll(/uniform vec4 (\w+)\[/g)) told[name] = Array.from({ length: (told[name] || []).length / 4 }, (_, i) => told[name].slice(4 * i, 4 * i + 4));
    let sh = null;
    return Object.assign((at) => { if (!sh) { sh = shader(text); sh.set(told); } return sh.run({ gl_FragCoord: [at[0] * w, at[1] * h, 0, 1] })?.o || [0, 0, 0, 0]; }, { size });
  };
  const { gl } = createMockGl({
    shaders: null, ext: 'parallel', without: ['getUniformBlockIndex', 'uniformBlockBinding', 'checkFramebufferStatus'],
    own: (base) => {
      const { shaderSource, attachShader } = base;
      return {
        SRGB8_ALPHA8: 0x8c43, ARRAY_BUFFER: 0x8892, TRIANGLE_STRIP: 0x0005, deleteBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, vertexAttribDivisor() {}, pixelStorei() {}, scissor() {}, drawArraysInstanced() {},
        shaderSource: (s, text) => { s.text = text; shaderSource(s, text); }, attachShader: (p, s) => { (p.shaders ||= []).push(s); attachShader(p, s); }, useProgram: (p) => { prog = p; u = {}; },
        createTexture: () => ({ id: ++made }), activeTexture: (n) => { unit = n - base.TEXTURE0; }, bindTexture: (_, tex) => { bound[unit] = tex; },
        createFramebuffer: () => ({}), bindFramebuffer: (_, f) => { into = f; }, framebufferTexture2D: (_, at, kind, tex) => { if (into) into.tex = tex; }, viewport: (x, y, w, h) => { size = [w, h]; },
        drawArrays: () => {
          passes.push({ u: { ...u } });
          const text = (prog?.shaders || []).map((s) => s.text).find((t) => /out vec4 o;/.test(t)), picture = text ? pictureOf(text) : null;
          if (!into) shown = picture; else if (into.tex) into.tex.light = picture;
        },
        uniform1i: keep(1), uniform1f: keep(1), uniform2f: keep(2), uniform3f: keep(3), uniform4f: keep(4), uniform1fv: list, uniform4fv: list, checkFramebufferStatus: () => base.FRAMEBUFFER_COMPLETE,
      };
    },
  });
  const canvas = fakeCanvas({ gl, width: 2 * W, height: 2 * H, className: 'chain-gl' }), over = fakeCanvas({ width: 2 * W, height: 2 * H, parentElement: canvas.parentElement, without: ['style', 'remove'] });
  const page = swapGlobals({
    Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} arc() {} rect() {} closePath() {} addPath() {} },
    document: { createElement: () => canvas }, window: { devicePixelRatio: 2, matchMedia: () => ({ matches: false }) },
  });
  performance.now = () => clock;
  const chain = createChainGL(over), { sharpTex } = chain.getBlurTarget(2 * W, 2 * H, 0, 2, 0);
  return {
    chain, passes, made: () => made, wait: (ms) => { clock += ms; }, light: (x, y) => srgbChanToLin(shown([x / W, 1 - y / H])[0]),
    draw(light, more) {
      clock += 1000 * STEP;
      passes.length = 0;
      sharpTex.light = Object.assign((at) => { const l = light(at); return [l, l, l, 1]; }, { size: [2 * W, 2 * H] });
      return chain.applyBlurToFbo(sharpTex, null, 2 * W, 2 * H, { W, H, dpr: 2, kind: 'H', ...more, motion: { open: 2 * STEP, step: STEP, frameT: STEP, tent: true, taps: 12, ...more.motion } });
    },
    restore() { if (realNow) Object.defineProperty(performance, 'now', realNow); else delete performance.now; page.restore(); },
  };
}

/** A pattern of triangles, dark and light by turns, with the angles of a half, a quarter and a sixth of pi: the light at a point of the plane. */
export const triangles = (() => {
  const mirrors = [[1, 0, 0], [0, 1, 0], [-Math.SQRT1_2, -Math.sqrt(0.75), -0.5]];
  return (point) => {
    let p = point, light = true, n;
    while ((n = mirrors.find((m) => m[0] * p[0] + m[1] * p[1] - m[2] * p[2] < -1e-9))) { const d = 2 * (n[0] * p[0] + n[1] * p[1] - n[2] * p[2]); p = p.map((x, i) => x - d * n[i]); light = !light; }
    return light ? 0.7 : 0.1;
  };
})();
