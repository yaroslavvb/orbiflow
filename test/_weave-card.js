// _weave-card.js — the woven prints as the card has them (src/chain-gl-weaves.js), in plain Node: what the painter sends, and what the bands' own shaders (chain-gl-shaders.js, WEAVE_VS and WEAVE_FS) make of it, run by
// _glsl-card.js. For the deep camera's test (deep-ink.test.js) and the radial views' (weave-radial.test.js).
//
//   const { passes, polys } = sent(groups, G, { isWoven, dpr })    G: the chart; groups: the bands by their colours, as page-weave.js has them.  passes: each pass of the bands' program, { u: what its uniforms were told, bands: eight
//                                                                  numbers for each };  polys: the Kagome's cells, { ink, at: x, y and the ink's share, corner after corner }
//   stripOf(u, band, G)    where a band's strip lies on the screen, corner after corner
//   under(strip, x, y)     does it lie over the place?
//   inkAt(u, band, x, y)   the ink that the band has at a place, by the pixel's own text, were it under the strip
//   beside(line, p)        how far the point p of the plane lies from the line { n }
//   listener()             a context that draws nothing and keeps what each uniform was told, by its name
import { bindDeepUniforms } from '../src/hyp-deep-zoom.js';
import { RADIAL_ID } from '../src/chart-ids.js';
import { bindRadialUniform } from '../src/radial-chart.js';
import { drawWeaveLayer } from '../src/chain-gl-weaves.js';
import { createKagomeCells } from '../src/kagome-geom.js';
import { WEAVE_FS, WEAVE_VS } from '../src/chain-gl-shaders.js';
import { shader } from './_glsl-card.js';

export function listener() {
  const u = {};
  return { u, gl: new Proxy({}, { get: (_t, k) => (/^uniform\d/.test(String(k)) ? (n, ...v) => { u[n] = v.length === 1 ? v[0] : v; } : /^[A-Z\d_]+$/.test(String(k)) ? String(k) : () => {}) }), names: new Proxy({}, { get: (_t, k) => k }) };
}
/** What the chain's painter tells a program of the chart. */
export const chartUniforms = (gl) => (p, G) => { gl.uniform1i(p.uChart, G.chartId); gl.uniform4f(p.uUhp, G.y0, G.S, G.cosA, G.sinA); bindDeepUniforms(gl, p, G); bindRadialUniform(gl, p, G); };
/** A corner's place on the screen, CSS px. */
export const cssOf = ([x, y], G) => [((x + 1) * G.W) / 2, ((1 - y) * G.H) / 2];

export function sent(groups, G, { isWoven = false, dpr = 1 } = {}) {
  const passes = [], polys = [], { u, gl: said, names } = listener();
  let buf = new Float32Array(8), vtx = new Float32Array(9), held = [];
  const gl = new Proxy(said, { get: (t, k) => (k === 'bufferSubData' ? (_w, _o, v) => { held = Float32Array.from(v); } : k === 'drawArraysInstanced' ? (_m, _f, _n, many) => passes.push({ u: { ...u }, bands: Array.from({ length: many }, (_, i) => held.slice(8 * i, 8 * i + 8)) }) : k === 'drawArrays' ? (_m, first, n) => polys.push({ ink: u.uColor.slice(0, 3).join(), at: held.slice(3 * first, 3 * (first + n)) }) : t[k]) });
  const ctx = {
    gl, weaveP: { prog: 1, u: names }, kagomePolyP: { prog: 2, u: names }, get weaveBuf() { return buf; }, ensureWeaveCap: (n) => { if (buf.length < 8 * n) buf = new Float32Array(8 * n); }, get kagomeVtxBuf() { return vtx; }, ensureKagomeCap: (n) => { if (vtx.length < n) vtx = new Float32Array(n); },
    kagEnx: new Float64Array(400), kagEny: new Float64Array(400), kagCellPool: new Map(), kagCells: createKagomeCells(), setChartUniforms: chartUniforms(gl),
  };
  drawWeaveLayer(ctx, { weave: groups, woven: isWoven, gap: 0.5, isEuclid: false, G, W: G.W, H: G.H, scaleE: 1, sharpLinear: false, edgeRgb: [0, 0, 0], gCol: [0.5, 0.5, 0.5], hiCol: [1, 1, 1, 1], chartRpx: G.Rpx, fboDpr: dpr, sceneR: 0, isUhp: G.chart === 'uhp', isBand: G.chart === 'band', isKlein: G.chart === 'klein', isDisc: G.chart === 'disc', isRadial: G.chartId === RADIAL_ID });
  return { passes, polys };
}

const vs = shader(WEAVE_VS), fs = shader(WEAVE_FS);
const CORNERS = Array.from({ length: 34 }, (_, i) => [-1 + (i >> 1) / 8, i & 1 ? 1 : -1]);
export const stripOf = (u, b, G) => { vs.set(u); vs.set({ aBand: [...b.subarray(0, 4)], aSpan: [...b.subarray(4, 8)] }); return CORNERS.map((aStrip) => cssOf(vs.run({ aStrip }).gl_Position, G)); };
export const inkAt = (u, b, x, y) => { fs.set(u); return fs.run({ vUv: [(x - u.uCenter[0]) / u.uRpx, (u.uCenter[1] - y) / u.uRpx], vCssPos: [x, y], vN: [...b.subarray(0, 3)], vSh: Math.sinh(b[3] * u.uHalfMul + u.uHalfAdd), uColor: [1, 1, 1, 1] })?.o[3] ?? 0; };
export const inTriangle = (a, b, c, x, y) => { const s = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]), A = s(a, b), B = s(b, c), C = s(c, a); return (A >= 0 && B >= 0 && C >= 0) || (A <= 0 && B <= 0 && C <= 0); };
export const under = (S, x, y) => { for (let i = 0; i + 2 < S.length; i++) if (inTriangle(S[i], S[i + 1], S[i + 2], x, y)) return true; return false; };
export const beside = (l, p) => Math.asinh(Math.abs((l.s ??= 1 / Math.sqrt(l.n[0] ** 2 + l.n[1] ** 2 - l.n[2] ** 2)) * (p[0] * l.n[0] + p[1] * l.n[1] - p[2] * l.n[2])));
