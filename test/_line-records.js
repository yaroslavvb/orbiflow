// _line-records.js — the group's lines as the graphics card is handed them (drawLinesLayer, src/chain-gl-lines.js),
// taken down by a card that only keeps them, beside the dashes the painter of a picture at rest lays for the same scene.
// For test/disc-dashes.test.js, and for the browser's check that has the card draw them.

import { drawLinesLayer } from '../src/chain-gl-lines.js';
import { LINE_FLOATS } from '../src/chain-gl-insts.js';
import { CHARTS, chartGeom, isRadialChart } from '../src/chart.js';
import { euclidChartGeom } from '../src/euclid-chart.js';
import { featuresOf, makeModel, pan } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { sceneByFeature } from '../src/scene-by-feature.js';
import {
  hypBasePx, hypDashSpec, hypLinePhase, getHypLineAnchors, traceHypDashedLine, euclidDashSpec, euclidLineCoord, clipSegmentRect, lineRoom, markMost,
} from '../src/marks.js';
import { swapGlobals } from './_dom.js';

const noop = () => {};
/** The cuffs of a scene as the page hands them on, each with its feature's number. */
const cuffsOf = (sc, m, feats = featuresOf(m)) => sceneByFeature(sc, m, feats, new Map(feats.map((x) => [x.key, x])), feats.map(() => null)).funnels;

/** A card that keeps the lines it is handed. */
function keepingCard() {
  const none = { prog: null, u: {} };
  const gl = new Proxy({}, { get: () => noop });
  const ctx = {
    gl, lineP: none, coneP: none, lineBuf: new Float32Array(0), coneBuf: new Float32Array(0), _pA: [0, 0], _pB: [0, 0], _p3: [0, 0], setChartUniforms: noop, count: 0,
    ensureLineCap(n) { this.count = n; if (this.lineBuf.length < n * LINE_FLOATS) { const b = new Float32Array(2 * n * LINE_FLOATS); b.set(this.lineBuf); this.lineBuf = b; } },
    ensureConeCap(n) { if (this.coneBuf.length < 14 * n) this.coneBuf = new Float32Array(28 * n); },
  };
  return ctx;
}

/**
 * The lines of a surface in a chart, one record of LINE_FLOATS numbers each, with the chart's geometry `G` and the dashes the
 * other painter would lay (`rest`: for each dashed line its [start, end] in px). `by`: how far the pattern is panned first. `cull`: what is out of the picture is left out, as on the page; `out`: how far the scene goes. `over`: the marks
 * over a print with a canvas of its own, the cuffs of the funnels among them.
 */
export function lineRecords(sig, chart, { W = 1000, H = 700, zoom = 1, by = [0.13, -0.07], model = null, cull = false, out = 3.2, over = false } = {}) {
  const m = model || makeModel(sig), flat = m.kind === 'E';
  if (by && !model) pan(m, [0, 0], by);
  const page = swapGlobals({ window: { devicePixelRatio: 1 } });
  try {
    const sc = scene(m, flat ? 6 : out);
    const G = flat ? euclidChartGeom(chart, W, H, { subtype: 'wallpaper', zoom, scaleE: 100 * zoom }) || { cx: W / 2, cy: H / 2 } : chartGeom(chart, W, H, 0, zoom);
    const scaleE = 100 * zoom, ctx = keepingCard();
    const frame = {
      drawLines: true, W, H, G, zoom, scaleE, model: m, scene: sc, view: m.st.view, isEuclid: flat, isEuclidRing: false, isFluidMarks: false, fluidMarks: over,
      isDisc: chart === 'disc', isUhp: chart === 'uhp', isKlein: chart === 'klein', isBand: chart === 'band', isRadial: isRadialChart(chart) || chart === 'geodesic', chartScale: flat ? scaleE : G.Rpx, dark: false, sharpLinear: false, gRgb: [1, 1, 1],
      gCol: [1, 1, 1, 1], hiCol: [1, 0, 0, 1], inkLin: [0, 0, 0], mirrorInk: null, lines: sc.lines, segs: sc.segs, glides: sc.glides, funnels: over ? cuffsOf(sc, m) : null, colors: new Proxy([], { get: () => '#ff0000' }), selK: null, selC: new Set(),
      useCull: cull, marksOff: !over, most: markMost(W, H), lineRoom: flat ? 0 : lineRoom(m), pen: 1, laid: 1, fboDpr: 1, sceneR: out, chartRpx: G.Rpx,
    };
    drawLinesLayer(ctx, frame);
    const records = Array.from({ length: ctx.count }, (_, i) => Array.from(ctx.lineBuf.subarray(i * LINE_FLOATS, (i + 1) * LINE_FLOATS)));
    return { G, model: m, scene: sc, scaleE, records, rest: flat ? restDashesFlat(m, sc, G, scaleE, zoom, W, H) : restDashesHyp(m, sc, G, frame, W, H) };
  } finally { page.restore(); }
}

const pairsPath = (out) => ({ moveTo(x, y) { out.push([[x, y]]); }, lineTo(x, y) { out[out.length - 1].push([x, y]); } });

function restDashesHyp(m, sc, G, flags, W, H) {
  const anchors = getHypLineAnchors(sc, m), base = hypBasePx(G), out = [];
  for (const l of sc.lines) {
    if (!(l.cross || l.arc)) continue;
    const anc = anchors && anchors.get(l), spec = hypDashSpec(base, anc ? anc.stepL : 0, !!l.arc, markMost(W, H)), dashes = [];
    traceHypDashedLine(pairsPath(dashes), pairsPath([]), G, { ...flags, W, H, cx: G.cx, cy: G.cy, Rpx: G.Rpx }, l.n, spec, anc ? hypLinePhase(l.n, anc.q, spec.periodH).s0 : 0);
    out.push({ n: l.n, spec, dashes });
  }
  return out;
}

// (as paintPlaneLines of src/disc-paint-2d.js lays them)
function restDashesFlat(m, sc, G, scaleE, zoom, W, H) {
  const spec = euclidDashSpec(scaleE / zoom, false, markMost(W, H)), view = m.st.view, big = Math.hypot(W, H) / scaleE + 2, out = [];
  for (const l of [...(sc.lines || []).filter((q) => q.cross), ...(sc.glides || [])]) {
    if (!l.p || !l.t) continue;
    const seg = clipSegmentRect(G.cx + scaleE * (l.p[0] - l.t[0] * big), G.cy - scaleE * (l.p[1] - l.t[1] * big), G.cx + scaleE * (l.p[0] + l.t[0] * big), G.cy - scaleE * (l.p[1] + l.t[1] * big), 0, 0, W, H);
    if (!seg) continue;
    const s = (p) => euclidLineCoord(view, l, (p[0] - G.cx) / scaleE, (G.cy - p[1]) / scaleE), a = s(seg[0]), b = s(seg[1]), dashes = [];
    const at = (u) => [0, 1].map((i) => seg[0][i] + ((u - a) / (b - a)) * (seg[1][i] - seg[0][i]));
    for (let k = Math.ceil(Math.min(a, b) / spec.periodE); k < Math.max(a, b) / spec.periodE; k++) dashes.push([at(k * spec.periodE - 0.5 * spec.dashE), at(k * spec.periodE + 0.5 * spec.dashE)]);
    out.push({ l, spec: { periodH: spec.periodE, dashH: spec.dashE }, dashes });
  }
  return out;
}

export { CHARTS };
