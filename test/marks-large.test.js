// marks-large.test.js — how large the group's marks and lines are in a picture, by what each painter is seen to lay, at each of his screens and in the window of his note of Mon 28 Dec 2026, 12:18, of 222: "the generators are nearly
// invisible. Generators should be more prominent, so make them, make them at least two times larger"; and after a day with them, Tue 29 Dec 2026, 11:07, on the laptop's own screen: "the double the size for generator was too much; maybe do the extra 50% rather than double". So they are
// half as large again as until the first note on his phone, his iPad and his laptop, and in the large window of that note still twice. The painters: the 2D canvas's, for the plane, the hyperbolic plane, the ball and Riemann's sphere; the card's strands (chain-gl-layers.js),
// the folding painter's atlas, what the flat charts' shader is told (domain-cell.js, packMarks), and the size that a ball's faces are painted for (sphere-gl.js).
//
// What a mark was until that note stands here in numbers of its own, and nothing that these tests ask of the page is newer than the note: on the page before it each of the ten fails but one, that no two marks lie over one another, which the larger ones had to keep. (How the 2D canvas narrows a line:
// test/line-steps.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDisc } from '../src/disc.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { CONE_FLOATS, LINE_FLOATS } from '../src/chain-gl-insts.js';
import { chartGeom, chartGeomAt, projectInto, unproject } from '../src/chart.js';
import { euclidChartGeom, projectEuclidInto } from '../src/euclid-chart.js';
import { framesOf } from '../src/commas.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { flatMarksOf } from '../src/flat-marks.js';
import { discCell, packMarks } from '../src/domain-cell.js';
import { computeHypBakeZoom } from '../src/domain-bake.js';
import { LINE_FS } from '../src/chain-gl-shaders.js';
import { CARDS } from '../src/cards-data.js';
import { I3 } from '../src/hyp.js';
import { cornerRadius, getHypLineAnchors, hypArrowSpec, hypBasePx, hypLineArrowPlacements, hypLinePhase, markRefScale, markShape, markUnits, marked, screenScaleAt } from '../src/marks.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { mirrorCorners, ordersWith, sceneByFeature } from '../src/scene-by-feature.js';
import { sceneSphere } from '../src/sphere.js';
import { apply3 } from '../src/gl-math.js';
import { SPHERE_CHARTS, onKnot, projectSphereInto, sphereChartGeom, sphereScaleAt, unprojectSphere } from '../src/sphere-chart.js';
import { ballInk, sheetInk } from '../src/sphere-gl.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { fakeCanvas, swapGlobals } from './_dom.js';
import { glsl } from './_glsl-lines.js';
import { chartUniforms, listener } from './_weave-card.js';

const noop = () => {}, TAU = 2 * Math.PI;
/** His screens, the window of the note, and the picture in it. */
const SCREENS = [...new Map([...DEVICES.map(({ viewport: v }) => [v.width, v.height]), [2560, 1440], [2020, 1387]].map((s) => [s.join(), s])).values()];
/** … and three of them, where a picture of each surface would take long. */
const FEW = [[443, 771], [1705, 1082], [2020, 1387]];

/** How large a mark was until the note, its radius in px, and whether it was there in its whole ink: 0.08 of the surface's unit, or a quarter of the way to its cell's wall, and 5 px at the most; `near`: how far the next point is, in that unit. */
function was(k, kRef, near = Infinity, n = 0) {
  const unit = Math.max(0.025, Math.min(0.08, 0.25 * (near / 2))), r = Math.min(5, unit * kRef) * Math.min(1, k / kRef);
  // (a ring with a number was no smaller than 7.8 px, so that one reads it: the ones that were larger)
  return { r, whole: r >= (n >= 10 ? 7.8 / 1.85 : 1.05) };
}

/** A path, as rows of places: `closed` where it is, and `n`, how many corners a mark of straight sides has; 2 a lens, 0 a dot. */
class Path {
  constructor(p) { this.rows = p ? p.rows.slice() : []; this.row = null; }
  moveTo(x, y) { this.rows.push((this.row = Object.assign([[x, y]], { bent: 0 }))); }
  lineTo(x, y) { if (this.row) this.row.push([x, y]); else this.moveTo(x, y); }
  closePath() { if (this.row) this.row.closed = true; }
  quadraticCurveTo(a, b, x, y) { const [x0, y0] = this.row.at(-1); this.row.bent++; for (let i = 1; i <= 12; i++) { const t = i / 12, u = 1 - t; this.row.push([u * u * x0 + 2 * u * t * a + t * t * x, u * u * y0 + 2 * u * t * b + t * t * y]); } }
  arc(x, y, r, a, b) { const n = 32, d = b - a; for (let i = 0; i <= n; i++) this.lineTo(x + r * Math.cos(a + (d * i) / n), y + r * Math.sin(a + (d * i) / n)); if (Math.abs(d) > 6.28) this.row.closed = this.row.round = true; }
  rect() {} addPath(p) { this.rows.push(...p.rows); }
}
/** What the pane's canvas is told: the shapes it fills and the lines it strokes, each with its ink. */
function recorder() {
  const fills = [], strokes = [], st = { globalAlpha: 1, lineWidth: 1, fillStyle: '', strokeStyle: '', by: null }; let path = new Path(), stack = [];
  const own = {
    beginPath() { path = new Path(); }, save() { stack.push({ ...st }); }, restore() { Object.assign(st, stack.pop()); },
    fill(p) { for (const row of (p instanceof Path ? p : path).rows) fills.push({ row, ink: st.fillStyle, alpha: st.globalAlpha }); }, stroke(p) { for (const row of (p instanceof Path ? p : path).rows) strokes.push({ row, ink: st.strokeStyle, alpha: st.globalAlpha, width: st.lineWidth }); },
    clearRect() { fills.length = strokes.length = 0; }, measureText: (t) => ({ width: 7 * t.length }), createRadialGradient: () => ({ addColorStop: noop }), createLinearGradient: () => ({ addColorStop: noop }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'quadraticCurveTo', 'rect']) own[k] = (...a) => path[k](...a);
  // (a ring on the ball is laid down there: transform, then a circle about nothing)
  own.transform = (a, b, c, d, x, y) => { st.by = [a, b, c, d, x, y]; };
  own.arc = (x, y, r, from, to) => { const now = path.rows.length; path.arc(x, y, r, from, to); if (st.by) { const [a, b, c, d, e, f] = st.by; for (const row of path.rows.slice(now)) row.forEach((q) => { const [u, v] = q; q[0] = e + a * u + c * v; q[1] = f + b * u + d * v; }); } };
  return { fills, strokes, ctx: new Proxy(own, { get: (t, k) => (k in t ? t[k] : k in st ? st[k] : noop), set: (t, k, v) => { st[k] = v; return true; } }) };
}
const area = (row) => Math.abs(row.reduce((s, [x, y], i) => { const [u, v] = row[(i + 1) % row.length]; return s + x * v - u * y; }, 0)) / 2;
/** How large the shape of the order n is at a radius of 1. */
const unitArea = (() => { const kept = new Map(); return (n) => { if (!kept.has(n)) { const p = new Path(); if (marked(n)) markShape(p, n, 0, 0, 1, 0); else p.arc(0, 0, 1, 0, TAU); kept.set(n, area(p.rows[0])); } return kept.get(n); }; })();

/** The page's pane with no graphics card, W by H: draw(options) → what its canvas has on it. */
function pane(t, W, H) {
  const got = recorder(), rect = () => ({ left: 0, top: 0, width: W, height: H }), of = (ctx) => fakeCanvas({ ctx2d: () => ctx, width: W, height: H, getBoundingClientRect: rect, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop });
  const page = swapGlobals({ document: { createElement: () => of(recorder().ctx) }, window: { devicePixelRatio: 1, addEventListener: noop, matchMedia: () => ({ matches: false }), innerWidth: W, innerHeight: H }, requestAnimationFrame: () => 1, cancelAnimationFrame: noop, Path2D: Path });
  t.after(() => page.restore());
  const D = createDisc(of(got.ctx)); D.setChainGLEnabled?.(false);
  return { D, got, end: () => page.restore() };
}
/** A surface with its scene, as the page hands it to a painter. */
function surface(sig, far = 5) {
  const m = makeModel(parseSignature(sig)), feats = featuresOf(m), corners = m.kind === 'H' ? mirrorCorners(m) : [], n = feats.length + corners.length, frames = framesOf(m, feats.map(() => 0));
  // (a ball as it is before it is turned: its own test turns it)
  const sc = m.kind === 'S' ? sceneSphere({ ...m.st, view: I3 }) : m.kind === 'E' ? scene(m, far, { cache: false }) : sceneByFeature(scene(m, far, { cache: false }), m, feats, new Map(feats.map((x) => [x.key, x])), frames);
  return { m, sc, n, feats, orders: ordersWith(feats, corners), unit: m.kind === 'S' ? null : markUnits(sc.cones, n, m.kind === 'H'), frames: frames.concat(corners.map(() => I3)) };
}
/** The colour of every point here. */
const PLAIN = '#8899aa';
const DARK = { theme: 'dark', dark: true, ink: '#e8e8ee', ground: '#000000' };
const asked = ({ m, sc, n, orders, unit, frames }, more = {}) => ({ kind: m.kind, model: m, scene: sc, colors: Array(n).fill(PLAIN), names: Array(n).fill(null), collar: [], commas: { polys: [], frames, size: [] }, orders, markUnit: unit, print: 'jets', fluid: true, marks: true, rest: true, ...DARK, ...more });

/** How far each point of the surface is from the next one, in the surface's unit: its room by what the scene has of it. */
function nears(cones, way) {
  const near = new Map(), all = cones.filter((c) => !c.port || c.corner);
  for (const a of all) { if (near.has(a.f)) continue; let d = Infinity; for (const b of all) if (b !== a) { const l = way(a.p, b.p); if (l > 1e-6 && l < d) d = l; } near.set(a.f, d); }
  return near;
}
const WAYS = { H: (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1])), E: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), S: (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) };
/** The points of the surface that lie in the picture, no nearer than a mark's length to its side: [{ x, y, k, n, near, press }], k: how many px the unit has there; press: how much of a mark's area the ball leaves it. */
function points(S, W, H, project) {
  const near = nears(S.sc.cones, WAYS[S.m.kind]), out = [];
  for (const c of S.sc.cones) {
    if ((c.port && !c.corner) || !c.p) continue;
    const at = project(c.p); if (!at || !(at.x > 30 && at.y > 30 && at.x < W - 30 && at.y < H - 30)) continue;
    out.push({ ...at, n: S.orders ? S.orders[c.f] : c.order, near: near.get(c.f) });
  }
  return out;
}
/** Of what a canvas filled in the marks' ink, the shape that lies about (x, y), and its radius by its area; of a point of the order 10 and more by the ring round its number, 1.85 times as large as its mark (it may be in the point's own colour). */
function laid({ fills, strokes }, { x, y, n, press = 1 }) {
  let best = null;
  if (n >= 10) {
    for (const { row, ink } of strokes) { if (!row.round || (ink !== DARK.ink && ink !== PLAIN)) continue; const xs = row.map((q) => q[0]), ys = row.map((q) => q[1]), a = Math.max(...xs) - Math.min(...xs), b = Math.max(...ys) - Math.min(...ys); if (Math.hypot((Math.max(...xs) + Math.min(...xs)) / 2 - x, (Math.max(...ys) + Math.min(...ys)) / 2 - y) < 3 && a + b > 0) best = Math.max(best || 0, Math.sqrt(area(row) / (unitArea(0) * press))); }
    return best && { r: best / 1.85, alpha: 1 };
  }
  for (const f of fills) { if (!f.row.closed || f.ink !== DARK.ink) continue; const c = f.mid || (f.mid = [0, 1].map((i) => f.row.reduce((s, q) => s + q[i], 0) / f.row.length)), d = Math.hypot(c[0] - x, c[1] - y); if (d < 3 && (!best || area(f.row) > area(best.row))) best = f; }
  if (!best) return { gap: Math.min(...fills.filter((f) => f.mid).map((f) => Math.hypot(f.mid[0] - x, f.mid[1] - y))) };
  return best && { r: Math.sqrt(area(best.row) / (unitArea(best.row.length > 20 && !best.row.bent && n !== 2 ? 0 : n) * press)), alpha: best.alpha };
}
/** Each mark that was there in its whole ink until the note is there, and at least half as large again; how much larger, the least and the most of all. */
function larger(list, said, least = 1.475) {
  let few = Infinity, most = 0, n = 0;
  for (const p of list) { if (!p.was.whole) continue; n++; const by = p.r / p.was.r; assert.ok(by >= least, `${said}: the mark at ${p.x.toFixed(0)}, ${p.y.toFixed(0)} is ${(p.r || 0).toFixed(2)} px, where it was ${p.was.r.toFixed(2)}${p.r ? '' : ` (the nearest one lies ${p.gap?.toFixed(1)} px off)`}`); few = Math.min(few, by); most = Math.max(most, by); }
  return { few, most, n };
}

const PLANES = ['*642', '*237', '237', '23∞', '*23∞', '22*22', '2,3,13', '*2223', '3333'], FLAT = ['2222', '*632', '442', '*442', '22*', '3*3', '632'], BALLS = ['222', '*532', '332', '*22', '432', '2,2,30', '*2,2,7'];
const isFew = (W, H) => FEW.some(([w, h]) => w === W && h === H);
/** The marks of a hyperbolic surface that a picture has, each as the painter laid it and as it was. */
function listH(S, D, got, W, H, chart, zoom = 1, more = {}) {
  D.kind = 'H'; D.setChart(chart, 0); D.setZoom(zoom); D.draw(asked(S, { chart, ...more }));
  const G = D.hypGeom(), kRef = markRefScale('H', G), o = [0, 0, 0];
  return points(S, W, H, (p) => { projectInto(G, p, o); return { x: o[0], y: o[1], k: o[2] }; }).map((p) => ({ ...p, ...laid(got, p), was: was(p.k, kRef, p.near, p.n) }));
}

test('on the 2D canvas every mark of the hyperbolic plane is half as large again as it was, and twice in the window of the note, at each of his screens and in every chart', (t) => {
  let n = 0;
  for (const [W, H] of SCREENS) {
    const { D, got, end } = pane(t, W, H);
    for (const sig of isFew(W, H) ? PLANES : ['*642', '237']) { const S = surface(sig); for (const chart of ['disc', 'klein', 'uhp', 'band', 'log']) {
      const said = `${sig}, ${chart}, ${W} by ${H}`, { few, most, n: seen } = larger(listH(S, D, got, W, H, chart), said); n += seen;
      if (Math.min(W, H) > 1300 && seen) assert.ok(few > 1.95 && most < 2.4, `${said}: ${few.toFixed(2)} to ${most.toFixed(2)} times as large`);
    } }
    end();
  }
  assert.ok(n > 3000, `${n} marks`);
});

test('and toward the rim it goes on shrinking with all that is round it, as his note of Thu 17 Dec 2026 has it', (t) => {
  const [W, H] = [443, 771], { D, got } = pane(t, W, H); let n = 0;
  for (const chart of ['disc', 'klein', 'uhp', 'band']) {
    const S = surface('*642'), list = listH(S, D, got, W, H, chart).filter((p) => p.r > 2.4), kRef = markRefScale('H', D.hypGeom()); let least = 1;
    for (const of of [2, 4, 6]) { const own = list.filter((p) => p.n === of), full = Math.max(...own.map((p) => p.r / Math.min(1, p.k / kRef))); for (const p of own) { n++; assert.ok(Math.abs(p.r / (full * Math.min(1, p.k / kRef)) - 1) < 0.02, `${chart}, order ${of}: ${p.r.toFixed(2)} px where the unit has ${p.k.toFixed(0)}, ${full.toFixed(2)} in the middle`); } least = Math.min(least, ...own.map((p) => p.r / full)); }
    assert.ok(least < 0.6, `${chart}: the smallest is ${least.toFixed(2)} of the largest`);
  }
  assert.ok(n > 100, `${n} marks`);
});

test('on the flat plane, on its projective disc and on Riemann\'s sphere, and on a strip and a rosette, each is half as large again as it was', (t) => {
  let n = 0;
  for (const [W, H] of SCREENS) {
    const { D, got, end } = pane(t, W, H);
    for (const [sig, sub, charts] of [...(isFew(W, H) ? FLAT : ['442']).map((x) => [x, 'wallpaper', ['plane', 'proj', 'riemann']]), ['22i', 'frieze', ['plane', 'ring']], ['5.', 'rosette', ['plane', 'riemann']], ['12.', 'rosette', ['plane']]]) for (const chart of charts) {
      const S = surface(sig, 9); D.kind = 'E'; D.setEuclidSubtype(sub); D.setChart(chart); D.setZoom(1); D.draw(asked(S, { chart, euclidChart: chart, euclidSubtype: sub }));
      const G = D.euclidGeom(), kRef = markRefScale('E', G, D.scaleE), o = [0, 0, 0], flat = chart === 'plane';
      // (on the sphere what is told is how it is laid down there: by its area, less for being turned from the eye)
      const at = (p) => {
        if (flat) return { x: G.cx + D.scaleE * p[0], y: G.cy - D.scaleE * p[1], k: D.scaleE };
        projectEuclidInto(G, p, o); if (chart !== 'riemann') return Math.hypot(o[0] - G.cx, o[1] - G.cy) < 0.93 * G.Rpx || chart === 'ring' ? { x: o[0], y: o[1], k: o[2] } : null;
        const a = p[0] / G.stereoR, b = p[1] / G.stereoR, q = a * a + b * b, R = G.riemannView, z = (R[6] * 2 * a + R[7] * 2 * b + R[8] * (1 - q)) / (1 + q); return z > 0.3 ? { x: o[0], y: o[1], k: (2 * G.Rpx) / G.stereoR / (1 + q), press: z } : null;
      };
      // (until the note a mark on the sphere was drawn round and a little smaller toward the edge, by a fifth at the most: held against its whole size it has to be half as large again all the same)
      const seen = larger(points(S, W, H, at).map((p) => ({ ...p, ...laid(got, p), was: was(p.k, kRef, p.near, p.n) })), `${sig}, ${chart}, ${W} by ${H}`, 1.455); n += seen.n; assert.ok(seen.n > 0 || sub !== 'wallpaper', `${sig}, ${chart}, ${W} by ${H}: no marks`);
    }
    end();
  }
  assert.ok(n > 1000, `${n} marks`);
});

/** A ball that is turned a little every way, so that no point of a surface lies in the middle or on the edge. */
const VIEW = ((a, b) => { const [c, s, d, e] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)]; return [d, 0, e, s * e, c, -s * d, -c * e, s, c * d]; })(0.7, 0.4);
test('on the globe, and in every other chart of the ball, each is half as large again as it was, but where the next one is too near for that', (t) => {
  let n = 0, held = 0;
  for (const [W, H] of SCREENS) {
    const { D, got, end } = pane(t, W, H);
    for (const sig of isFew(W, H) ? BALLS : ['222', '*532']) { const S = surface(sig), view = VIEW, turned = sceneSphere({ ...S.m.st, view }); for (const chart of SPHERE_CHARTS) {
      D.kind = 'S'; D.setZoom(1); D.draw(asked(S, { sphereChart: chart, sphereCanonScene: S.sc, sphereView: view, scene: turned, commas: null, peircePan: [0, 0], fluid: false, print: 'chain' }));
      const G = chart === 'globe' ? null : D.sphereGeom(), R = D.Rpx(), o = [0, 0, 0], kRef = G ? markRefScale('S', G) : R, near = nears(S.sc.cones, WAYS.S), list = [];
      for (const c of S.sc.cones) {
        const p = apply3(view, c.p); let at;
        if (!G) { if (p[2] < 0.25) continue; at = { x: D.cx() + R * p[0], y: D.cy() - R * p[1], k: R, press: p[2] }; }
        else { projectSphereInto(G, p, o); at = { x: o[0], y: o[1], k: sphereScaleAt(G, p) }; if (chart === 'lambert' || (chart === 'projdisc' && p[2] < 0.1) || (chart === 'stereo' && p[2] < G.zCut + 0.02)) continue; }
        if (!(at.x > 30 && at.y > 30 && at.x < W - 30 && at.y < H - 30)) continue;
        // (of 0.72 of the ball's own unit, as it is on the page)
        const old = Math.min(5, 0.08 * 0.72 * kRef) * Math.min(1, at.k / kRef), got1 = laid(got, { ...at, n: S.orders[c.f] }), room = 0.33 * near.get(c.f) * at.k;
        if (old * 1.5 > room) { held++; continue; }
        list.push({ ...at, ...got1, was: { r: old, whole: old >= (S.orders[c.f] >= 10 ? 7.8 / 1.85 : 1.05) } });
      }
      const seen = larger(list, `${sig}, ${chart}, ${W} by ${H}`); n += seen.n;
    } }
    end();
  }
  assert.ok(n > 1200 && held < 0.15 * n, `${n} marks, and ${held} that have less room`);
});

/** The lines and the marks that the card's strands are handed for a surface in a chart: { dots: [{ x, y, r, rim, fill }], lines }. */
function byStrands({ m, sc, n, orders, unit, frames }, G, W, H, more = {}) {
  const held = {}, lines = [], dots = []; let bound = null;
  const gl = new Proxy({}, { get: (t, k) => (k === 'ARRAY_BUFFER' ? 1 : k === 'bindBuffer' ? (_, b) => { bound = b; } : k === 'bufferSubData' ? (_, off, d) => { held[bound] = Float32Array.from(d); } : k === 'useProgram' ? (p) => { t.prog = p; } : k === 'drawArraysInstanced' ? (mode, first, verts, count) => {
    for (let i = 0; i < count; i++) { if (t.prog === 'line') lines.push(Array.from(held.line.subarray(i * LINE_FLOATS, (i + 1) * LINE_FLOATS))); else if (t.prog === 'cone') dots.push(Array.from(held.cone.subarray(i * CONE_FLOATS, (i + 1) * CONE_FLOATS))); } } : noop), set: (t, k, v) => { t[k] = v; return true; } });
  const prog = (name) => ({ prog: name, u: {} }), room = (key, floats) => function ensure(k) { if (this[key].length < k * floats) { const b = new Float32Array(2 * k * floats); b.set(this[key]); this[key] = b; } };
  renderSceneContent({ gl, _frame: {}, _rimByF: [], _sceneRes: {}, lineP: prog('line'), coneP: prog('cone'), groundP: prog('ground'), lineVbo: 'line', coneVbo: 'cone', lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0, 0], _pB: [0, 0, 0], _p3: [0, 0, 0], setChartUniforms: noop, sheets: { ground: () => null }, ensureLineCap: room('lineBuf', LINE_FLOATS), ensureConeCap: room('coneBuf', CONE_FLOATS) },
    { W, H, targetW: W, targetH: H, fboDpr: 1, G, isEuclid: m.kind === 'E', sharpLinear: false, edge: '#0c1211', ribbon: 0.075, collar: [], byF: [], colors: Array(n).fill('#ffffff'), selC: new Set(), selK: new Set(), n, cones: sc.cones, mark: null, mirrorInk: null, funnels: sc.funnels, orders, frames, markUnit: unit, lines: sc.lines, segs: sc.segs, glides: sc.glides, scene: sc, model: m, view: m.st.view, zoom: 1, scaleE: G.scaleE || 1, sceneR: 0, drawCones: true, drawLines: true, useCull: false, isDisc: G.chart === 'disc', isUhp: G.chart === 'uhp', isKlein: G.chart === 'klein', isBand: G.chart === 'band', chartScale: G.Rpx, chartRpx: G.Rpx, Rpx: G.Rpx, ...DARK, ...more }, true);
  return { lines, dots };
}

test('the card\'s strands have each mark as large as the 2D canvas has it, and as strong, with as wide a line round it: none changes as a hand comes down', (t) => {
  let n = 0;
  for (const [W, H] of SCREENS) {
    const { D, got, end } = pane(t, W, H);
    for (const [sig, chart] of [['*642', 'disc'], ['237', 'klein'], ['*23∞', 'uhp'], ['22*22', 'band'], ['*632', 'plane'], ['442', 'plane']]) {
      const S = surface(sig, chart === 'plane' ? 12 : 5), flat = S.m.kind === 'E'; let list;
      if (flat) { D.kind = 'E'; D.setEuclidSubtype('wallpaper'); D.setChart('plane'); D.setZoom(1); D.draw(asked(S, { chart, euclidChart: 'plane', euclidSubtype: 'wallpaper' })); const k = D.scaleE; list = points(S, W, H, (p) => ({ x: D.cx() + k * p[0], y: D.cy() - k * p[1], k })).map((p) => ({ ...p, ...laid(got, p), was: was(k, k, p.near) })); } else list = listH(S, D, got, W, H, chart);
      const G = flat ? { ...D.euclidGeom(), scaleE: D.scaleE } : D.hypGeom(), { dots } = byStrands(S, G, W, H);
      const card = (p, isRim) => dots.filter((d) => Math.hypot(d[0] - p.x, d[1] - p.y) < 0.02 && (isRim ? d[3] > 0 : d[7] > 0)).sort((a, b) => b[2] - a[2])[0];
      for (const p of list) {
        if (!p.was.whole || !p.r) continue; const fill = card(p, false), rim = card(p, true), said = `${sig}, ${chart}, ${W} by ${H}, at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}`; n++;
        assert.ok(fill && Math.abs(fill[2] / p.r - 1) < 0.02, `${said}: ${fill ? fill[2].toFixed(2) : 'no'} px on the card, ${p.r.toFixed(2)} on the canvas`); assert.ok(fill[2] >= 1.49 * p.was.r, said);
        assert.ok(Math.abs(fill[7] - 0.85) < 0.01 && Math.abs(p.alpha - 0.85) < 0.01, `${said}: its ink is ${fill[7].toFixed(2)} and ${p.alpha.toFixed(2)}`);
        const line = got.strokes.find((l) => l.ink === 'rgba(12,18,17,0.72)' && Math.hypot(...[0, 1].map((i) => l.row.reduce((s, q) => s + q[i], 0) / l.row.length - [p.x, p.y][i])) < 3); assert.ok(rim && line && Math.abs(rim[3] - line.width) < 0.14, `${said}: the line round it is ${rim?.[3].toFixed(2)} and ${line?.width} px wide`);
      }
    }
    end();
  }
  assert.ok(n > 800, `${n} marks`);
});

test('the folding painter\'s atlas, the flat charts\' shader and the faces of a ball are made for the same sizes', () => {
  for (const [W, H] of SCREENS) {
    const most = Math.max(7.5, 0.0075 * Math.min(W, H)), said = `${W} by ${H}`;
    // (the atlas is a picture of one piece, as large as the piece is in the middle of the page's own, and a mark grows and shrinks with its copy: so in the middle of the atlas's disc one is as large as the page's largest)
    const m = makeModel(parseSignature('*642')), dom = buildFluidDomain(m), G = chartGeom('disc', W, H), S = surface('*642'), cell = discCell({ kind: 'H', model: m, W, H, dpr: 2, chart: 'disc', marks: true, collar: [], zoom: 1, Rpx: G.Rpx, markUnit: S.unit, orders: S.orders, ...DARK }, dom, 2048, true, computeHypBakeZoom(dom));
    const { dots } = byStrands({ ...S, sc: { ...cell.scene, cones: cell.cones, lines: [], segs: [], glides: [] }, orders: cell.orders, frames: cell.frames, unit: cell.markUnit, n: cell.n }, chartGeomAt('disc', cell.W, cell.H, 0, cell.cx, cell.cy, cell.Rpx, 1, null), cell.W, cell.H, { ...cell, drawLines: false, scene: { ...cell.scene } });
    const full = Math.max(...dots.map((d) => d[2] / (1 - ((d[0] - cell.cx) ** 2 + (d[1] - cell.cy) ** 2) / cell.Rpx ** 2))); assert.ok(dots.length > 3 && Math.abs(full / most - 1) < 0.02, `${said}: the largest mark in the atlas is ${full.toFixed(2)} px, for ${most}`);
    for (const chart of ['riemann', 'proj']) {
      const f = makeModel('*632'), Ge = euclidChartGeom(chart, W, H, { zoom: 1, cellScale: 0.6 }), k = markRefScale('E', Ge, Ge.scaleE);
      for (const over of [false, true]) { const told = packMarks(flatMarksOf(f, buildFluidDomain(f)), Ge, { cssScale: 78, over, dark: true, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }); for (let i = 0; i < told.points; i++) assert.ok(told.pt[4 * i + 3] * k >= 1.49 * Math.min(5, 0.08 * k), `${said}, ${chart}: a mark of ${(told.pt[4 * i + 3] * k).toFixed(2)} px`); assert.ok(told.pen[1] >= 1.49 * (over ? 1.1 : 1.3), `${said}, ${chart}: a line of ${told.pen[1]} px`); }
    }
    for (const chart of SPHERE_CHARTS) { const Gs = sphereChartGeom(chart, W, H, [0, 0], 1), sheet = sheetInk(Gs, I3, 2 / 1024), ink = sheet || ballInk(Gs, true), p = [0.36, 0.48, 0.8], r = ink.mark({ p }).ang * ink.px(p), kRef = chart === 'globe' ? Gs.Rpx : markRefScale('S', Gs), old = (k) => Math.min(5, 0.08 * 0.72 * kRef) * Math.min(1, k / kRef);
      // (one size for all of them where a mark goes all over the picture as the ball turns: the mean of what they are at rest, by its logarithm, at 81 places of the window)
      const at = sheet ? [old(sphereScaleAt(Gs, p))] : Array.from({ length: 81 }, (_, i) => unprojectSphere(Gs, (((i % 9) + 0.5) * W) / 9, ((Math.floor(i / 9) + 0.5) * H) / 9)).filter((q) => q && !(chart === 'peirce' && onKnot('peirce', q.p, 0.25))).map((q) => Math.max(0.5, old(sphereScaleAt(Gs, q.p)))), wanted = 1.475 * Math.exp(at.reduce((sum, v) => sum + Math.log(v), 0) / at.length);
      assert.ok(r >= wanted, `${said}, ${chart}: a mark of ${r.toFixed(2)} px on the ball's faces, for ${wanted.toFixed(2)}`); }
  }
});

/** Is that shape a convex one, as every mark is? (An arrowhead has a notch.) */
const convex = (P) => { let side = 0; for (let i = 0; i < P.length; i++) { const [a, b, c] = [P[i], P[(i + 1) % P.length], P[(i + 2) % P.length]], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-6) continue; if (side && Math.sign(z) !== side) return false; side = Math.sign(z); } return true; };
/** Do the two convex shapes lie over one another by more than `by` px? */
function over(A, B, by = 0.3) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [ax, ay] = P[i], [bx, by_] = P[(i + 1) % P.length], l = Math.hypot(bx - ax, by_ - ay); if (l < 1e-6) continue;
    const nx = (by_ - ay) / l, ny = (ax - bx) / l, span = (Q) => { let lo = Infinity, hi = -Infinity; for (const [x, y] of Q) { const d = x * nx + y * ny; if (d < lo) lo = d; if (d > hi) hi = d; } return [lo, hi]; }, [a0, a1] = span(A), [b0, b1] = span(B);
    if (Math.min(a1, b1) - Math.max(a0, b0) <= by) return false;
  }
  return true;
}
test('no two marks of a picture lie over one another, on any surface of the gallery, on his phone and in the window of the note', (t) => {
  const said = []; let pictures = 0, marks = 0;
  for (const [W, H] of [[443, 771], [2020, 1387]]) {
    const { D, got, end } = pane(t, W, H);
    for (const sig of new Set([...Object.values(CARDS).map((c) => c.ascii || c.sig), ...PLANES, ...FLAT, ...BALLS, '2,2,100', '*2,2,30', '2,3,40'])) {
      const S = surface(sig, 4.4), { kind } = S.m; if (kind === 'B' || !S.sc.cones?.length) continue;
      if (kind === 'S') { D.kind = 'S'; D.setZoom(1); D.draw(asked(S, { sphereChart: 'globe', sphereCanonScene: S.sc, sphereView: VIEW, scene: sceneSphere({ ...S.m.st, view: VIEW }), commas: null, fluid: false, print: 'chain' })); }
      else if (kind === 'E') { const { euclid, st } = S.m, sub = euclid && st.frieze ? 'frieze' : euclid && st.rosette ? 'rosette' : 'wallpaper'; D.kind = 'E'; D.setEuclidSubtype(sub); D.setChart('plane'); D.setZoom(1); D.draw(asked(S, { chart: 'plane', euclidChart: 'plane', euclidSubtype: sub })); }
      else { D.kind = 'H'; D.setChart('disc', 0); D.setZoom(1); D.draw(asked(S, { chart: 'disc' })); }
      pictures++; const own = got.fills.filter((f) => f.row.closed && f.ink === DARK.ink && convex(f.row)).map(({ row }) => { const xs = row.map((q) => q[0]), ys = row.map((q) => q[1]); return { row, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, r: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.75 }; }).filter((m) => m.r > 1.5).sort((a, b) => a.x - b.x); marks += own.length;
      let worst = null; for (let i = 0; i < own.length && !worst; i++) for (let j = i + 1; j < own.length && own[j].x - own[i].x < 60; j++) { const a = own[i], b = own[j], d = Math.hypot(a.x - b.x, a.y - b.y); if (d < 0.05 || d > a.r + b.r) continue; if (over(a.row, b.row)) { worst = `${sig} at ${W}: marks ${d.toFixed(1)} px apart, at ${a.x.toFixed(0)}, ${a.y.toFixed(0)}`; break; } }
      if (worst) said.push(worst);
    }
    end();
  }
  assert.deepEqual(said, [], `in ${pictures} pictures`); assert.ok(pictures > 100 && marks > 5000, `${pictures} pictures, ${marks} marks`);
});

/** How much of the ring between two parts of the disc's radius lies under the lines of an ink, by places strewn over it. */
function under(strokes, ink, { cx, cy, Rpx }, from, to) {
  const cells = new Map(), key = (i, j) => 4096 * i + j;
  for (const l of strokes) if (l.ink === ink) for (let i = 1; i < l.row.length; i++) {
    const [x, y] = l.row[i - 1], [u, v] = l.row[i], it = [x, y, u, v, l.width / 2], d = Math.hypot(u - x, v - y), n = Math.ceil(d / 6) + 1, r = Math.min(Math.hypot(x - cx, y - cy), Math.hypot(u - cx, v - cy)) / Rpx; if (r < from - 0.1 && d < 0.05 * Rpx) continue;
    for (let k = 0; k <= n; k++) { const at = key(Math.floor((x + ((u - x) * k) / n) / 8), Math.floor((y + ((v - y) * k) / n) / 8)); const all = cells.get(at); if (!all) cells.set(at, [it]); else if (all.at(-1) !== it) all.push(it); }
  }
  let hit = 0; const N = 1500;
  for (let i = 0; i < N; i++) {
    const a = 2.399963 * i, r = Rpx * Math.sqrt(from * from + (to * to - from * from) * ((i * 0.618034) % 1)), x = cx + r * Math.cos(a), y = cy + r * Math.sin(a), I = Math.floor(x / 8), J = Math.floor(y / 8); let on = false;
    for (let p = -1; p <= 1 && !on; p++) for (let q = -1; q <= 1 && !on; q++) for (const [ax, ay, bx, by, half] of cells.get(key(I + p, J + q)) || []) { const ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / Math.max(1e-9, ux * ux + uy * uy))); if (Math.hypot(x - ax - t * ux, y - ay - t * uy) < half) { on = true; break; } }
    if (on) hit++;
  }
  return hit / N;
}
// (as wide everywhere they had the more of the rim the denser a surface is and the smaller the picture: of ∗237 in the outer part measured here, 38 in a hundred in that window, and 84 on his phone. Half as wide again there would have been nothing else)
test('the lines are half as wide again as they were where a copy has the room for it, and toward the rim no more than a quarter of the plane is under them, on whichever screen', (t) => {
  const MIRROR = { fluid: 'rgba(210,222,232,0.44)', print: 'rgba(150,160,168,0.62)' };
  for (const [W, H] of FEW) {
    const { D, got, end } = pane(t, W, H);
    for (const sig of ['*642', '*237']) for (const fluid of [true, false]) {
      const S = surface(sig, 6.6); D.kind = 'H'; D.setChart('disc', 0); D.setZoom(1); D.draw(asked(S, { chart: 'disc', fluid, print: fluid ? 'jets' : 'chain' }));
      const G = D.hypGeom(), ink = MIRROR[fluid ? 'fluid' : 'print'], wide = Math.max(...got.strokes.filter((l) => l.ink === ink).map((l) => l.width)), old = fluid ? 1.1 : 1.3, rim = under(got.strokes, ink, G, 0.93, 0.97), said = `${sig}${fluid ? ', over a fluid' : ''}, ${W} by ${H}`;
      assert.ok(wide >= 1.49 * old && wide < 2.4 * old, `${said}: ${wide.toFixed(2)} px wide, where it was ${old}`);
      assert.ok(rim > 0.08 && rim < 0.3, `${said}: ${rim.toFixed(2)} of the plane by the rim is under them`);
    }
    end();
  }
});

// (at 6 px nobody could tell that two arrows lay on one another there, one each way; at 9 and at 12 each pair is a star)
test('the waist of a surface that is all funnel is run both ways, and the arrows of the one way stand halfway between those of the other', () => {
  const [W, H] = [1705, 1082]; let n = 0;
  for (const sig of ['ff', 'f*', 'f×', '22f']) for (const chart of ['disc', 'band', 'klein']) {
    const { m, sc } = surface(sig), G = chartGeom(chart, W, H), flags = { W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx, isKlein: chart === 'klein', isBand: chart === 'band' }, anchors = getHypLineAnchors(sc, m);
    // (asked of those in the middle of the picture: farther out the next one may be out of it)
    const all = sc.funnels.flatMap((l) => { const from = anchors.get(l), { periodH } = hypArrowSpec(hypBasePx(G), from.stepL, 85); return hypLineArrowPlacements(G, flags, l.n, l.orient, { periodH }, hypLinePhase(l.n, from.q, periodH).s0, { size: 9.3 }).map((a) => ({ ...a, periodH, p: unproject(G, a.x, a.y)?.p })); }).filter((a) => a.p);
    assert.ok(all.some((a) => a.ux > 0) && all.some((a) => a.ux < 0), `${sig}, ${chart}: arrows go both ways`);
    for (const a of all) { if (a.p[2] > 2.5) continue; const far = Math.min(...all.filter((b) => a.ux * b.ux < 0).map((b) => WAYS.H(a.p, b.p))); n++; assert.ok(Math.abs(far / a.periodH - 0.5) < 0.02, `${sig}, ${chart}: an arrow stands ${(far / a.periodH).toFixed(2)} of the way between two others from one that goes the other way`); }
  }
  assert.ok(n > 60, `${n} arrows`);
  // (and in the folding painter's atlas, whose cell told the strands no model until Mon 28 Dec 2026: without one they count a line's arrows from the atlas's edge, for either way alike)
  for (const sig of ['f*', '22f']) {
    const S = surface(sig), dom = buildFluidDomain(S.m), G = chartGeom('disc', W, H), cell = discCell({ kind: 'H', model: S.m, W, H, dpr: 2, chart: 'disc', marks: true, collar: [], zoom: 1, Rpx: G.Rpx, markUnit: S.unit, orders: S.orders, ...DARK }, dom, 2048, true, computeHypBakeZoom(dom));
    const { dots } = byStrands({ ...S, sc: { ...cell.scene, cones: [], lines: [], segs: [], glides: [] }, orders: cell.orders, frames: cell.frames, unit: cell.markUnit, n: cell.n }, chartGeomAt('disc', cell.W, cell.H, 0, cell.cx, cell.cy, cell.Rpx, 1, null), cell.W, cell.H, { ...cell, model: cell.model, scene: cell.scene, cones: [], lines: [] }), arrows = dots.filter((d) => d[12] < 0 && d[2] > 5).map((d) => ({ x: d[0], y: d[1], ux: Math.cos(d[13]), uy: Math.sin(d[13]), r: d[2] }));
    assert.ok(arrows.length > 3, `${sig}: ${arrows.length} arrows in the atlas`);
    for (const a of arrows) for (const b of arrows) if (a.ux * b.ux + a.uy * b.uy < -0.9) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 0.8 * a.r, `${sig}: in the atlas an arrow of ${a.r.toFixed(1)} px stands ${Math.hypot(a.x - b.x, a.y - b.y).toFixed(1)} px from one that goes the other way`);
  }
});

test('and the card measures how large a copy is at a pixel as the page does, in every chart, by which its lines grow narrower too', () => {
  let n = 0;
  for (const chart of ['disc', 'klein', 'uhp', 'band', 'equi', 'log', 'area', 'soft']) for (const zoom of [1, 3]) {
    const [W, H] = [1376, 894], G = chartGeom(chart, W, H, 0, zoom), { u, gl, names } = listener(); chartUniforms(gl)(names, G);
    const told = { ...u, uCenter: [G.cx, G.cy], uRpx: G.Rpx, uDpr: 1, uSize: [W, H], vCssPos: [0, 0], vUv: [0, 0] }, card = glsl(LINE_FS, told);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) {
      const x = ((i + 0.5) * W) / 12, y = ((j + 0.5) * H) / 8, k = screenScaleAt('H', G, x, y); if (!(k > 2)) continue; Object.assign(told, { vCssPos: [x, y], vUv: [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx] }); const it = card('unitHere'); n++;
      assert.ok(Math.abs(it / k - 1) < 0.01, `${chart} at ${zoom} times, at ${x.toFixed(0)}, ${y.toFixed(0)}: ${it.toFixed(1)} px to the unit on the card, ${k.toFixed(1)} on the page`);
    }
  }
  assert.ok(n > 700, `${n} places`);
});
