// pane-2d.js — the page's pane as a browser with no graphics card has it, and as every visit has it until the card has made its programs: the pictures that the 2D canvas paints, in plain Node. Nothing is drawn: what is filled and stroked is kept, with its ink, its width and its places.
//
//   pane(t, W, H)          { D, got, end }: the pane (disc.js), W by H px, and what its last picture has: got.fills, got.strokes = [{ row (places), ink, alpha, width, dash, n (when it was laid, among all of both) }…]; and got.made, the same of the canvases that a painter has made for itself
//   surface(sig, far)      { m, sc, n, feats, orders, unit, frames }: a surface with its scene, as the page hands it to a painter
//   draw(P, S, chart, more, zoom)  a picture of it in the chart, at rest: `more` of what the painters are told
//   strands(S, G, W, H, { sel, cones, zoom })  { lines, marks }: what the card's strands are handed for the same picture, G the chart's geometry: the lines, each a row of LINE_FLOATS numbers (its half width the fourth, its ink the ninth to the twelfth); and of the points `cones` the marks,
//                          each two rows of CONE_FLOATS (its place, its radius, the width of the line round it, its ink, the line's, its order, its turn): the line round it, and itself
import { CONE_FLOATS, LINE_FLOATS } from '../../src/chain-gl-insts.js';
import { renderSceneContent } from '../../src/chain-gl-layers.js';
import { createDisc } from '../../src/disc.js';
import { framesOf } from '../../src/commas.js';
import { I3 } from '../../src/hyp.js';
import { markUnits } from '../../src/marks.js';
import { featuresOf, makeModel, parseSignature } from '../../src/model.js';
import { scene } from '../../src/pattern.js';
import { mirrorCorners, ordersWith, sceneByFeature } from '../../src/scene-by-feature.js';
import { sceneSphere } from '../../src/sphere.js';
import { fakeCanvas, swapGlobals } from '../_dom.js';

const noop = () => {}, ONE = [1, 0, 0, 1, 0, 0], times = ([a, b, c, d, e, f], [p, q, r, s, u, v]) => [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * u + c * v + e, b * u + d * v + f];
/** A path, as rows of places on the canvas. `by`: the canvas's transform as they are told. */
export class Path {
  constructor(p) { this.rows = p ? p.rows.slice() : []; this.row = null; this.by = ONE; }
  put(x, y) { const [a, b, c, d, e, f] = this.by; return [a * x + c * y + e, b * x + d * y + f]; }
  moveTo(x, y) { this.rows.push((this.row = [this.put(x, y)])); this.at = [x, y]; }
  lineTo(x, y) { if (this.row) this.row.push(this.put(x, y)); else this.moveTo(x, y); this.at = [x, y]; }
  quadraticCurveTo(a, b, x, y) { const [x0, y0] = this.at; for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; this.row.push(this.put(u * u * x0 + 2 * u * t * a + t * t * x, u * u * y0 + 2 * u * t * b + t * t * y)); } this.at = [x, y]; }
  arc(x, y, r, a, b, back = false) { const turn = 2 * Math.PI, by = back ? a - b : b - a, w = (by >= turn ? turn : ((by % turn) + turn) % turn) * (back ? -1 : 1); for (let i = 0; i <= 24; i++) this.lineTo(x + r * Math.cos(a + (w * i) / 24), y + r * Math.sin(a + (w * i) / 24)); }
  ellipse(x, y, rx, ry, turn, a, b) { const [c, s] = [Math.cos(turn), Math.sin(turn)]; for (let i = 0; i <= 24; i++) { const w = a + ((b - a) * i) / 24, u = rx * Math.cos(w), v = ry * Math.sin(w); this.lineTo(x + c * u - s * v, y + s * u + c * v); } }
  closePath() { if (this.row) this.row.closed = true; }
  rect() {} addPath(p) { this.rows.push(...p.rows); }
}
/** An ink that goes from one color to another: `stops`, these. */
const fade = () => ({ stops: [], addColorStop(at, ink) { this.stops.push(ink); } });
function recorder() {
  const fills = [], strokes = [], st = { globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '', dash: [], by: ONE }, stack = []; let path = new Path(), n = 0;
  const lay = (into, ink) => (p) => { for (const row of (p instanceof Path ? p : path).rows) into.push({ row, ink: st[ink], alpha: st.globalAlpha, width: st.lineWidth, dash: st.dash, n: n++ }); };
  const own = {
    beginPath() { path = new Path(); path.by = st.by; }, save() { stack.push({ ...st }); }, restore() { Object.assign(st, stack.pop()); path.by = st.by; }, transform(...m) { st.by = times(st.by, m); path.by = st.by; }, setTransform() { st.by = ONE; path.by = ONE; }, setLineDash(dash) { st.dash = dash; },
    fill: lay(fills, 'fillStyle'), stroke: lay(strokes, 'strokeStyle'), clearRect() { fills.length = strokes.length = 0; }, measureText: (s) => ({ width: 7 * s.length }), createRadialGradient: () => fade(), createLinearGradient: () => fade(), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h).fill(120) }),
  };
  for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'quadraticCurveTo', 'rect']) own[k] = (...a) => path[k](...a);
  return { fills, strokes, ctx: new Proxy(own, { get: (o, k) => (k in o ? o[k] : k in st ? st[k] : noop), set: (o, k, v) => { st[k] = v; return true; } }) };
}
export function pane(t, W, H) {
  const got = Object.assign(recorder(), { made: [] }), rect = () => ({ left: 0, top: 0, width: W, height: H }), of = (ctx) => fakeCanvas({ ctx2d: () => ctx, width: W, height: H, getBoundingClientRect: rect, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop });
  const page = swapGlobals({ document: { createElement: () => { const own = recorder(); got.made.push(own); return of(own.ctx); } }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }), innerWidth: W, innerHeight: H }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, Path2D: Path });
  t.after(() => page.restore());
  const D = createDisc(of(got.ctx)); D.setChainGLEnabled?.(false);
  return { D, got, W, H, end: () => page.restore() };
}
export function surface(sig, far = 5) {
  const m = makeModel(parseSignature(sig)), feats = featuresOf(m), corners = mirrorCorners(m), n = feats.length + corners.length, frames = framesOf(m, feats.map(() => 0));
  const sc = m.kind === 'S' ? sceneSphere({ ...m.st, view: I3 }) : m.kind === 'E' ? scene(m, far, { cache: false }) : sceneByFeature(scene(m, far, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), frames);
  return { m, sc, n, feats, orders: ordersWith(feats, corners), unit: m.kind === 'S' ? null : markUnits(sc.cones, n, m.kind === 'H'), frames: frames.concat(corners.map(() => I3)) };
}
/** A ball that is turned a little every way, so that no point of a surface lies in the middle or on the edge. */
export const VIEW = ((a, b) => { const [c, s, d, e] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]; return [d, 0, e, s * e, c, -s * d, -c * e, s, c * d]; })(0.7, 0.4);
export const DARK = { theme: 'dark', dark: true, ink: '#e8e8ee', ground: '#000000' };
export function draw({ D, got }, { m, sc, n, orders, unit, frames }, chart, more = {}, zoom = 1) {
  const o = { kind: m.kind, model: m, scene: sc, colors: Array(n).fill('#8899aa'), names: Array(n).fill(null), collar: [], commas: { polys: [], frames, size: [] }, orders, markUnit: unit, print: 'chain', fluid: false, marks: true, rest: true, chart, ...DARK };
  D.kind = m.kind; D.setZoom(zoom);
  if (m.kind === 'S') D.draw({ ...o, sphereChart: chart, sphereCanonScene: sc, sphereView: VIEW, scene: sceneSphere({ ...m.st, view: VIEW }), commas: null, peircePan: [0, 0], ...more });
  else if (m.kind === 'E') { const sub = m.euclid && m.st.frieze ? 'frieze' : m.euclid && m.st.rosette ? 'rosette' : 'wallpaper'; D.setEuclidSubtype(sub); D.setChart(chart); D.draw({ ...o, euclidChart: chart, euclidSubtype: sub, ...more }); }
  else { D.setChart(chart, 0); D.draw({ ...o, ...more }); }
  return got;
}
const NOBODY = { cones: new Set(), cuts: new Set() };
export function strands({ m, sc, n, orders, unit, frames }, G, W, H, { sel = NOBODY, cones = [], zoom = 1 } = {}) {
  const held = {}, got = { line: [], cone: [] }, floats = { line: LINE_FLOATS, cone: CONE_FLOATS }; let bound = null, prog = '';
  const own = {
    ARRAY_BUFFER: 1, bindBuffer: (_, b) => { bound = b; }, bufferSubData: (_, off, d) => { held[bound] = Float32Array.from(d); }, useProgram: (p) => { prog = p; },
    drawArraysInstanced: (mode, first, verts, count) => { if (got[prog]) for (let i = 0; i < count; i++) got[prog].push(Array.from(held[prog].subarray(i * floats[prog], (i + 1) * floats[prog]))); },
  };
  const gl = new Proxy(own, { get: (o, k) => (k in o ? o[k] : noop) }), program = (name) => ({ prog: name, u: {} }), room = (key, floats) => function ensure(k) { if (this[key].length < k * floats) { const b = new Float32Array(2 * k * floats); b.set(this[key]); this[key] = b; } };
  renderSceneContent({ gl, _frame: {}, _rimByF: [], _sceneRes: {}, lineP: program('line'), coneP: program('cone'), groundP: program('ground'), flatP: program('flat'), lineVbo: 'line', coneVbo: 'cone', flatVbo: 'flat', flatBuf: new Float32Array(0), lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0, 0], _pB: [0, 0, 0], _p3: [0, 0, 0], setChartUniforms: noop, sheets: { ground: () => null }, ensureLineCap: room('lineBuf', LINE_FLOATS), ensureConeCap: room('coneBuf', CONE_FLOATS), ensureFlatCap: room('flatBuf', 1) },
    { W, H, targetW: W, targetH: H, fboDpr: 1, G, isEuclid: m.kind === 'E', sharpLinear: false, ...DARK, edge: '#0c1211', ribbon: 0.075, collar: [], byF: [], colors: Array(n).fill('#ffffff'), selC: sel.cones, selK: sel.cuts, n, cones, mark: null, mirrorInk: null, orders, frames, markUnit: unit, lines: sc.lines, segs: sc.segs, glides: sc.glides, scene: sc, model: m, view: m.st.view, zoom, magnify: m.kind === 'E' && !m.st.frieze && !m.st.rosette, scaleE: G.scaleE || 1, drawLines: true, drawCones: cones.length > 0 });
  return { lines: got.line, marks: got.cone };
}
