// plane-arrows.test.js — the arrowheads of the glides and the shifts on the flat plane, as the card's strands lay them over a print and over a fluid: each that the painter lists is seen, wherever in the picture it stands.
// Until Mon 28 Dec 2026 the program that draws them was told of the plane as of a disc one unit wide, over every print: of the 120 heads and more that 22× has in a window of 1000 by 760 Chrome showed the four in the middle, and
// those that stood on the disc's edge were cut off. Twice as large as they are since then, bits of a wing stood by themselves beside the lines (22× at 3 times), where nobody had seen them before.
// And on Riemann's sphere the canvas, which draws the first picture of a visit, laid those of the far half over the near one: about the plane's infinity there are as many as there are lines, and twice as large they were a solid wedge in the middle of 22×.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl, listener } from './_glsl-lines.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { CONE_FLOATS } from '../src/chain-gl-insts.js';
import { CONE_FS } from '../src/chain-gl-shaders.js';
import { framesOf } from '../src/commas.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { euclidArrowSpec, euclidCurveArrowPlacements, markArrowOpts, markMost } from '../src/marks.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { ordersWith } from '../src/scene-by-feature.js';

const W = 1000, H = 760, noop = () => {};

/** The arrowheads that the strands' painter is handed for the surface in the plane, each with how strong its middle is drawn: [{ x, y, ink, full }], by the very text of the program that draws them, told what the painter tells it. */
function heads(sig, zoom, fluidMarks) {
  const m = makeModel(parseSignature(sig)), feats = featuresOf(m), n = feats.length, sc = scene(m, 12, { cache: false }), out = [], scaleE = 100 * zoom, G = { ...euclidChartGeom('plane', W, H, { scaleE, zoom }), scaleE, cx: W / 2, cy: H / 2, W, H };
  // (its uniforms go by their own names, and so what is told of them is what the program gets)
  const { gl: heard, told } = listener(CONE_FS), names = new Proxy({}, { get: (_, k) => k }); let bound = null, prog = null, held = null, chart = null;
  const gl = new Proxy({}, { get: (_, k) => (k === 'ARRAY_BUFFER' ? 1 : k === 'bindBuffer' ? (_t, b) => { bound = b; } : k === 'bufferSubData' ? (_t, _off, d) => { if (bound === 'cone') held = Float32Array.from(d); } : k === 'useProgram' ? (p) => { prog = p; }
    : k === 'drawArraysInstanced' ? (_mode, _first, _verts, count) => {
      if (prog !== 'cone') return;
      Object.assign(told, chart, { uDeepAxis: [0, 0, 0], uFadeZ: [0, 0] }); const pixel = glsl(CONE_FS, told);
      for (let i = 0; i < count; i++) {
        const d = held.subarray(i * CONE_FLOATS, (i + 1) * CONE_FLOATS); if (d[12] !== -1) continue;
        Object.assign(told, { vLocalPx: [0, 0], vCssPos: [d[0], d[1]], vRad: d[2], vStrokeW: d[3], vFill: [...d.slice(4, 8)], vStroke: [...d.slice(8, 12)], vShape: [...d.slice(12, 14)] });
        out.push({ x: d[0], y: d[1], ink: pixel('main')?.o[3] ?? 0, full: d[7] });
      }
    } : heard[k] ?? noop) });
  const room = (key) => function ensure(k) { if (this[key].length < 28 * k) { const b = new Float32Array(56 * k); b.set(this[key]); this[key] = b; } };
  renderSceneContent({
    gl, _frame: {}, _rimByF: [], _sceneRes: {}, lineP: { prog: 'line', u: {} }, coneP: { prog: 'cone', u: names }, groundP: { prog: 'ground', u: {} }, lineVbo: 'line', coneVbo: 'cone', lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0, 0], _pB: [0, 0, 0], _p3: [0, 0, 0],
    // (chain-gl.js, setChartUniforms: 3 is the flat plane)
    setChartUniforms: (_u, g, flat) => { chart = { uChart: flat ? 3 : g.chartId, uCenter: [g.cx, g.cy], uRpx: g.Rpx, uSize: [W, H], uDpr: 1, uUhp: [0, 1, 1, 0] }; }, sheets: { ground: () => null }, ensureLineCap: room('lineBuf'), ensureConeCap: room('coneBuf'),
  }, { W, H, targetW: W, targetH: H, fboDpr: 1, G, isEuclid: true, sharpLinear: false, ground: '#000000', edge: '#0c1211', ink: '#e8e8ee', dark: true, ribbon: 0.075, collar: [], byF: [], colors: Array(n).fill('#ffffff'), selC: new Set(), selK: new Set(), n, cones: sc.cones, orders: ordersWith(feats, []),
    frames: framesOf(m, feats.map(() => 0)), lines: sc.lines, segs: sc.segs, glides: sc.glides, scene: sc, model: m, view: m.st.view, zoom, scaleE }, fluidMarks);
  return out.filter((a) => a.x > 0 && a.y > 0 && a.x < W && a.y < H);
}

test('every arrowhead of a glide or a shift on the plane is seen, over a print and over a fluid, at every place of the picture', () => {
  let n = 0;
  for (const sig of ['22x', '22*', '4*2', 'xx', '*x', 'o']) for (const zoom of [1, 3]) for (const fluid of [false, true]) {
    const all = heads(sig, zoom, fluid), gone = all.filter((a) => !(a.ink > 0.95 * a.full)), said = `${sig} at ${zoom} times, over a ${fluid ? 'fluid' : 'print'}`; n += all.length;
    assert.ok(all.length >= 4, `${said}: ${all.length} heads`);
    assert.equal(gone.length, 0, `${said}: ${gone.length} of the ${all.length} heads are not drawn, so the one at ${gone[0]?.x.toFixed(0)}, ${gone[0]?.y.toFixed(0)}`);
  }
  assert.ok(n > 900, `${n} heads`);
});

test('on Riemann\'s sphere an arrowhead stands on its own line, on the half of the ball that is turned to the eye, however the ball is turned', () => {
  let n = 0;
  for (const sig of ['22x', '22*', 'xx', 'o']) for (const tilt of [0, 0.5, 1.2, 2.2, 3.1]) {
    const [c, s] = [Math.cos(tilt), Math.sin(tilt)], R = [1, 0, 0, 0, c, -s, 0, s, c], m = makeModel(parseSignature(sig)), sc = scene(m, 12, { cache: false }), G = euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', riemannView: R });
    const spec = euclidArrowSpec(G.scaleE, 85), opts = markArrowOpts('E', G, G.scaleE, markMost(W, H)), span = 24 * G.stereoR, off = []; let own = 0;
    for (const l of [...(sc.glides || []), ...(sc.lines || []).filter((x) => x.trans)]) for (const a of euclidCurveArrowPlacements(G, W, H, m.st.view, l, -span, span, spec, opts)) {
      // (the place of the plane that the near half of the ball shows there)
      const x = (a.x - G.cx) / G.Rpx, y = (G.cy - a.y) / G.Rpx, z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), q = [0, 1, 2].map((i) => R[i] * x + R[3 + i] * y + R[6 + i] * z), by = G.stereoR / (1 + q[2]), long = Math.hypot(...l.t);
      const beside = Math.abs((by * q[0] - l.p[0]) * l.t[1] - (by * q[1] - l.p[1]) * l.t[0]) / long, px = (G.Rpx / G.stereoR) * (1 + q[2]);
      own++; if (!(beside * px < 1)) off.push(a);
    }
    n += own;
    assert.equal(off.length, 0, `${sig}, the ball turned by ${tilt}: ${off.length} of ${own} arrowheads stand off their lines, so the one at ${off[0]?.x.toFixed(0)}, ${off[0]?.y.toFixed(0)}, ${off[0]?.size.toFixed(1)} px`);
  }
  assert.ok(n > 300, `${n} heads`);
});
