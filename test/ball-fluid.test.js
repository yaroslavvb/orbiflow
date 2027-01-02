// The fluid on Riemann's sphere over a flat surface, as its engine draws it: every program's own text, run with a card's 24 bits and with the very numbers that the engine handed it (test/_fluid-card.js), against whole numbers with
// 190 places (test/_ball-truth.js). So both are held to the truth, the words and who tells them: at rest, in the four programs of the sheet that a turning ball is read from, in the one pass, with the finer window, and in the flow under
// the shock filter, from 1 to ten thousand million times. Until Sun 27 Dec 2026 they were half a pixel off at ten thousand times and lost from ten million on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { flatEngine } from './_fluid-card.js';
import { placeBig, spotBig, offBy, standing, angleFor } from './_ball-truth.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel, parseSignature } from '../src/model.js';
import { axisTurn, mul3 } from '../src/gl-math.js';
import { euclidChartGeom, FLAT_BALL } from '../src/euclid-chart.js';
import { nearOf, placeAt, screenAt, turnWay } from '../src/ball-near.js';
import { resetFlags, setFlags } from '../src/flags.js';
import { DISPLAY_E_FS } from '../src/fluid-shaders-display-e.js';
import { CHART_PROGRAMS } from '../src/fluid-shaders-chart-shut.js';
import { SHOCK_VEL_E_FS } from '../src/fluid-shock-shaders.js';

const DPR = 2, W = 1440, H = 900, ZOOMS = [1, 8, 100, 1e4, 1e6, 1e8, 1e10], far = (Z) => (Z > 1e8 ? 0.02 : 0.006), grey = [0.5, 0.5, 0.5, 1];
const model = makeModel(parseSignature('442')), dom = buildFluidDomain(model), Vi = [...picToDomMatrix(model, dom).Vi].slice(0, 6), AREA = Math.abs(dom.e1[0] * dom.e2[1] - dom.e1[1] * dom.e2[0]) / Math.abs(Vi[0] * Vi[4] - Vi[1] * Vi[3]), stereoR = 2.1 / Math.SQRT1_2;
/** A picture whose cells are so many px wide at its middle; null where none are at that zoom. */
const viewOf = (Z, px, side = 1) => { const d = angleFor(AREA, stereoR, Z, px, 0.47 * H); return d === null ? null : standing({ W, H, Z, d, side, stereoR }); };
/** Pixels of what is painted (by the numbers u that its program was told), and where in the picture they are: a frame of a fast hand is painted smaller. */
const pixels = ({ uInvPxScale: [kx, ky] }, n = 5, m = 4) => Array.from({ length: n * m }, (_, k) => { const i = Math.round((((k % n) + 0.7) / n) * W / kx) + 0.5, j = Math.round((((k / n | 0) + 0.6) / m) * H / ky) + 0.5; return { x: i * kx, y: j * ky, frag: [i, H / ky - j] }; });
const inside = ({ x, y }) => x >= 1 && y >= 1 && x <= W - 1 && y <= H - 1;

/** The program `name` as it was drawn last in `draws`, ready to run with what it was told; `reads`: what its samplers do. Beside it dbg, what stands after the words `after`. */
const TEXTS = { shown: DISPLAY_E_FS, flow: SHOCK_VEL_E_FS, ...Object.fromEntries(Object.entries(CHART_PROGRAMS).map(([k, p]) => [k, p[1]])) }, READY = new Map();
const WHERE = { shown: ['vec2 uvl = frieze == 0 ? fract(uvRaw) : vec2(fract(uvRaw.x), clamp(uvRaw.y, 0.001, 0.999));', 'vec4(uvl, xmPos)'], flow: ['uv = uFrieze != 0 ? vec2(fract(uv.x), clamp(uv.y, 0.001, 0.999)) : fract(uv);', 'vec4(uv, 0.0, 0.0)'] };
WHERE.bake = WHERE.shut = [WHERE.shown[0], 'vec4(uvl, xmPos)'];
function program(draws, name, reads) {
  const text = TEXTS[name], drawn = draws.filter((d) => d.src.endsWith(text)).at(-1); if (!drawn) return null;
  if (!READY.has(name)) { const w = WHERE[name]; assert.ok(!w || text.includes(w[0]), name); READY.set(name, shader(w ? text.replace(w[0], `${w[0]} dbg = ${w[1]};`).replace('out vec4 o;', 'out vec4 o;\nout vec4 dbg;') : text)); }
  const sh = READY.get(name), u = { ...drawn.u }; for (const k of ['uSheetStep', 'uSpanStride']) if (u[k]) u[k] = [0, 3, 6].map((i) => u[k].slice(i, i + 3));
  for (const k of ['uDye', 'uLinMip', 'uChildDye', 'uSheet', 'uSpan', 'uVelocity']) u[k] = reads[k] || (() => [0, 0, 0, 0]);
  // (every pixel takes its moments at the same places here)
  sh.set({ uSymM: [], uSymT: [], ...u, uNoJit: 1, uHasLinMip: 0 });
  return { sh, u };
}
/** The engine with the piece on it; draw(v, how it came here) gives what the card was handed for that picture. */
function engine(flags = {}) {
  const e = flatEngine('desktop'); resetFlags(); setFlags(flags); e.f.setDomain(dom, { preserve: false, burst: false });
  return { ...e, end() { resetFlags(); e.restore(); }, draw(v, before = null, more = {}) {
    const args = { W, H, dpr: DPR, chart: 'riemann', subtype: 'wallpaper', zoom: v.zoom, cellScale: v.cellScale, scaleE: 100, cx: v.cx, cy: v.cy, Rpx: v.Rpx, riemannView: v.riemannView, picToDom: { kind: 'E', Vi }, dark: true, ...(before ? { before: { kind: 'E', Vi, riemannView: v.riemannView, ...before }, open: 2, exposed: 1, taps: 8, shutter: 2 } : null), ...more };
    e.f.render(args); e.draws.length = 0; assert.equal(e.f.render(args), true); return e.draws;
  } };
}
/** The step before `v` for a hand that turned the ball by so many px and zoomed by `log` about a place: what the engine is told of it, and where a spot of a step ago stands now (null: beside the ball then, or behind it now). */
const ABOUT = [1000.25, 320.5];
function stepOf(v, { px = 0, log = 0 }) {
  const turn = [0.55 * px, 0.8 * px, 0.2 * px].map((c) => c / v.Rpx), a = Math.hypot(...turn), k = turn.map((c) => (a ? c / a : 0));
  const grown = ({ x, y }, t) => { const g = Math.expm1(log * t); return { x: x + g * (x - ABOUT[0]), y: y + g * (y - ABOUT[1]) }; }, on = ({ x, y }) => (x - v.cx) ** 2 + (y - v.cy) ** 2 < v.Rpx ** 2;
  const rises = ({ x, y }, t) => { const p = [(x - v.cx) / v.Rpx, (v.cy - y) / v.Rpx], z = Math.sqrt(1 - p[0] ** 2 - p[1] ** 2), M = turnWay(turn, t, 1); return z + M[2] * p[0] + M[5] * p[1] + M[8] * z; };
  return { before: { riemannView: a ? mul3(axisTurn(...k, -a), v.riemannView) : v.riemannView, zoomLogDelta: log, zoomOffsetX: v.cx - ABOUT[0], zoomOffsetY: v.cy - ABOUT[1] }, stood: (p, t) => { const q = log ? grown(p, t) : p; return !on(q) || rises(q, t) < 0.01 ? null : a ? spotBig(v, q.x, q.y, t < 0 ? turn.map((c) => -c) : turn, Math.abs(t)) : q; } };
}
/** The most, device px, that `got` places are off where they are to be. */
const worst = (list) => list.reduce((m, o) => Math.max(m, o), 0);
const uvOff = (v, p, uv) => { const o = p && offBy(v, Vi, dom, p.x, p.y, uv); return o && o.cell > 6 ? o.px * DPR : null; };

test('at rest: every pixel shows the place that is there, by the picture itself and by the finer window, which lies where the engine put it on the plane', () => {
  const e = engine(); let windows = 0;
  try {
    for (const Z of ZOOMS) for (const [px, side] of [[60, 1], [60, -1], [900, 1], [2400, 1], [400, -1]]) {
      const v = viewOf(Z, px, side); if (!v) continue;
      const seen = [], p = program(e.draw(v), 'shown', { uChildDye: (uv) => { seen.push(uv); return grey; } }), off = [], fine = [], [ox, oy, inv, on] = p.u.uChildRect;
      const N = nearOf(v), pose = [p.u.uVi0, p.u.uVi1], less = [Vi[0] * N.w0[0] + Vi[1] * N.w0[1] + Vi[2] - pose[0][2], Vi[3] * N.w0[0] + Vi[4] * N.w0[1] + Vi[5] - pose[1][2]];
      for (const q of pixels(p.u)) {
        seen.length = 0; const r = p.sh.run({ gl_FragCoord: [...q.frag, 0, 1] }), o = r && uvOff(v, q, r.dbg.slice(0, 2)); if (o === null || !r) continue; off.push(o);
        // (the window's read: the place of the plane it takes, as the engine's own window lies there, beside the place that the pixel shows)
        if (on > 0.001 && seen.length) { const w = placeAt(N, q.x, q.y).w, at = [Vi[0] * w[0] + Vi[1] * w[1] + pose[0][2] + less[0], Vi[3] * w[0] + Vi[4] * w[1] + pose[1][2] + less[1]], cUv = r.dbg.slice(2, 4), got = [cUv[0] + less[0], cUv[1] + less[1]]; fine.push(Math.hypot(got[0] - at[0], got[1] - at[1]) * placeAt(N, q.x, q.y).px * DPR / Math.hypot(Vi[0], Vi[3])); windows++; }
      }
      assert.ok(off.length > 5 && worst(off) < far(Z), `cells of ${px} px at ${Z}: ${worst(off)} device px off over ${off.length} pixels`);
      assert.ok(worst(fine) < 0.05, `and the finer window ${worst(fine)}, laid at ${ox}, ${oy}, ${1 / inv} wide`);
    }
    assert.ok(windows > 40, `the finer window was seen at ${windows} pixels`);
  } finally { e.end(); }
});

test('a turning ball, and a zoom: the sheet holds the picture, and its readers take every moment where that spot stands now, in one pass and in two', () => {
  const e = engine(), was = { one: 0, two: 0 };
  try {
    for (const Z of ZOOMS) for (const how of [{ px: 9 }, { px: 24 }, { px: 130 }, { log: 0.03 }, { log: -0.11 }, { log: 0.11 }, { px: 2, log: 0.01 }, { px: 9, log: 0.03 }, { px: 24, log: -0.11 }, { px: 30, log: 0.11 }, { px: 130, log: 0.06 }]) {
      const v = viewOf(Z, Z === 1 ? 60 : 400, 1), { before, stood } = stepOf(v, how), draws = e.draw(v, before), label = `${JSON.stringify(how)} at ${Z}`, seen = [], painted = [];
      const place = (u, uv) => ({ x: u.uBall0[0] + (uv[0] - u.uSheetMap[0]) / u.uSheetMap[2], y: u.uBall0[1] - (uv[1] - u.uSheetMap[1]) / u.uSheetMap[3] });
      const bake = program(draws, 'bake', {}); assert.ok(bake, `${label}: from the sheet`);
      const off = [];
      for (const q of pixels(bake.u)) { const r = bake.sh.run({ gl_FragCoord: [q.frag[0] + bake.u.uSheetOff[0], q.frag[1] + bake.u.uSheetOff[1], 0, 1] }), o = r && uvOff(v, q, r.dbg.slice(0, 2)); if (r && o !== null) off.push(o); }
      assert.ok(off.length > 5 && worst(off) < far(Z), `${label}: the sheet itself ${worst(off)} device px off over ${off.length}`);
      /** How far off the moments of a reader are; t: the part of the step that its i-th read is taken after. */
      const apart = (name, sampler, t, from = [0, 0]) => {
        const p = program(draws, name, { [sampler]: (uv) => { seen.push(uv); return grey; }, uDye: () => { painted.push(1); return grey; }, uChildDye: () => grey }); if (!p) return null; const d = [];
        for (const q of pixels(p.u)) {
          seen.length = painted.length = 0; if (!placeBig(v, q.x, q.y) || !p.sh.run({ gl_FragCoord: [q.frag[0] + from[0], q.frag[1] + from[1], 0, 1] }) || painted.length) continue;
          seen.forEach((uv, i) => { const at = stood(q, t(p.u, i)), got = place(p.u, uv); if (at && inside(at)) d.push(DPR * Math.hypot(got.x - at.x, got.y - at.y)); });
        }
        return d;
      };
      const strides = program(draws, 'sum', {})?.u.uSpanSteps[0];
      const read = apart('read', 'uSheet', (u, i) => (u.uOpen * (i + 0.5)) / u.uTaps), sum = apart('sum', 'uSpan', (u, i) => (i + 1) / strides), span = sum && apart('span', 'uSheet', (u, i) => (i - u.uSpanN + 1) / (u.uSpanN * strides), bake.u.uSheetOff);
      assert.ok((read || sum) && (!sum || span), `${label}: a reader, or both passes`);
      if (read) was.one++; else was.two++;
      for (const [d, name] of [[read, 'the reader'], [sum, 'the second pass'], [span, 'the first pass']]) if (d) assert.ok(d.length > 20 && worst(d) < 1.6 * far(Z), `${label}, ${name}: ${worst(d)} device px off over ${d.length} moments`);
    }
    assert.ok(was.one > 6 && was.two > 6, `${was.one} read in one pass, ${was.two} in two`);
  } finally { e.end(); }
});

// (the inverted plane is such a ball, 128 times as large as the page's zoom says and over a plane as many times smaller: euclid-chart.js, FLAT_BALL. Its middle is the plane's infinity itself, where a place has no numbers)
test('the inverted plane: at rest, and slid and zoomed by a hand, every pixel has the place that is there, by the sheet and by the one pass, and infinity in the middle of the picture is no hole', () => {
  let looked = 0;
  for (const sheet of [true, false]) {
    const e = engine({ 'fluid.riemannSheet': sheet });
    try {
      for (const zoom of [0.5, 1, 3, 40]) {
        const G = euclidChartGeom('inverted', W, H, { subtype: 'wallpaper', zoom, cellScale: Math.SQRT1_2 }), w = standing({ W, H, Z: zoom * FLAT_BALL, d: 0, tilt: 0, about: 0, spin: 0, stereoR: G.stereoR }), v = { ...w, zoom, cellScale: G.cellScale };
        assert.ok(Math.abs(v.Rpx / G.Rpx - 1) < 1e-12 && Math.hypot(v.cx - G.cx, v.cy - G.cy) < 1e-6 && v.riemannView[8] < -1 + 1e-12, `the picture of the page at ${zoom}`);
        for (const how of [null, { px: 9 }, { px: 130 }, { log: 0.03 }, { px: 30, log: -0.06 }]) {
          const step = how && stepOf(v, how), draws = e.draw(v, how && step.before, { chart: 'inverted' }), label = `${JSON.stringify(how)} at ${zoom}, ${sheet ? 'by the sheet' : 'in one pass'}`, off = [], reads = [];
          const name = !how ? 'shown' : ['bake', 'shut'].find((n) => draws.some((d) => d.src.endsWith(TEXTS[n]))), p = program(draws, name, { uDye: (uv) => { reads.push(uv); return grey; } }), from = name === 'bake' ? p.u.uSheetOff : [0, 0];
          for (const q of pixels(p.u)) {
            reads.length = 0; const out = p.sh.run({ gl_FragCoord: [q.frag[0] + from[0], q.frag[1] + from[1], 0, 1] }); assert.ok(out, `${label}: a picture`);
            if (name === 'shut') reads.forEach((uv, i) => { const at = step.stood(q, (p.u.uOpen * (i + 0.5)) / p.u.uTaps), o = at && inside(at) ? uvOff(v, at, uv) : null; if (o !== null) off.push(o); });
            else { const o = uvOff(v, q, out.dbg.slice(0, 2)); if (o !== null) off.push(o); }
          }
          assert.ok(off.length > 5 && worst(off) < 0.03, `${label}: ${worst(off)} device px off over ${off.length}`); looked += off.length;
          // (at the point itself the programs have the anchor's own place, over which the finer window may lie: a number, and no more is asked)
          for (const [dx, dy] of [[0, 0], [0.25, 0.25], [1, 0], [-3, 2]]) {
            const [kx, ky] = p.u.uInvPxScale, { o } = p.sh.run({ gl_FragCoord: [(W / 2 + dx) / kx + from[0], (H / 2 + dy) / ky + from[1], 0, 1] });
            assert.ok(o.every(Number.isFinite) && (dx === 0 || (o[3] > (name === 'bake' ? 0.45 : 0.99) && o[0] > 0.05)), `${label}: ${dx}, ${dy} px from infinity ${o}`);
          }
        }
      }
    } finally { e.end(); }
  }
  assert.ok(looked > 500, `${looked} places`);
});

test('the one pass, where there is no sheet: a turn, a zoom, both at once, and Play that turns the plane about a place of the picture', () => {
  const e = engine({ 'fluid.riemannSheet': false });
  try {
    for (const Z of ZOOMS) for (const how of [{ px: 24 }, { log: 0.11 }, { px: 30, log: -0.06 }, { round: 0.02 }]) {
      const v = viewOf(Z, Z === 1 ? 60 : 400, 1), N = nearOf(v), P = placeAt(N, 640.5, 300.25), at0 = [N.w0[0] + P.w[0], N.w0[1] + P.w[1]], a = how.round || 0, c = -2 * Math.sin(a / 2) ** 2, s = Math.sin(a), step = stepOf(v, how), label = `${JSON.stringify(how)} at ${Z}`;
      // (the plane's pose a step ago: what is at w now stood at P + e^(ia) (w - P))
      const add = [-(c * at0[0] - s * at0[1]), -(c * at0[1] + s * at0[0])], was = a ? [Vi[0] * (1 + c) + Vi[1] * s, -Vi[0] * s + Vi[1] * (1 + c), Vi[0] * add[0] + Vi[1] * add[1] + Vi[2], Vi[3] * (1 + c) + Vi[4] * s, -Vi[3] * s + Vi[4] * (1 + c), Vi[3] * add[0] + Vi[4] * add[1] + Vi[5]] : Vi;
      const reads = [], p = program(e.draw(v, { ...step.before, Vi: was, ...(a ? { travel: 0.1 } : null) }), 'shut', { uDye: (uv) => { reads.push(uv); return grey; } }), off = []; assert.ok(p, `${label}: in the one pass`);
      for (const q of pixels(p.u)) {
        reads.length = 0; if (!placeBig(v, q.x, q.y) || !p.sh.run({ gl_FragCoord: [...q.frag, 0, 1] })) continue;
        reads.forEach((uv, i) => {
          const t = (p.u.uOpen * (i + 0.5)) / p.u.uTaps; let at = step.stood(q, t);
          // (along the chord of the plane's turn, as it always went: mix of the two poses)
          if (a) { const w = placeAt(N, q.x, q.y).w, d = [w[0] - P.w[0], w[1] - P.w[1]]; const o = screenAt(N, [w[0] + t * (c * d[0] - s * d[1]), w[1] + t * (c * d[1] + s * d[0])]); at = { x: o.x, y: o.y }; }
          const o = at && inside(at) ? uvOff(v, at, uv) : null; if (o !== null) off.push(o);
        });
      }
      assert.ok(off.length > 40 && worst(off) < 1.6 * far(Z), `${label}: ${worst(off)} device px off over ${off.length} moments`);
    }
  } finally { e.end(); }
});

test('the flow that the shock filter goes by is read at the place that the pixel shows', () => {
  const e = engine();
  try {
    let n = 0;
    for (const Z of ZOOMS.slice(1)) { const v = viewOf(Z, 8000); if (!v) continue; const p = program(e.draw(v, null, { paused: true }), 'flow', { uVelocity: () => [1, 0, 0, 0] }); if (!p) continue; const off = []; for (const q of pixels(p.u)) { const r = p.sh.run({ gl_FragCoord: [...q.frag, 0, 1] }), o = r?.dbg && uvOff(v, q, r.dbg.slice(0, 2)); if (o) off.push(o); } assert.ok(off.length > 8 && worst(off) < 2 * far(Z), `${worst(off)} device px off at ${Z}`); n++; }
    assert.ok(n > 3, `${n} zooms with the filter`);
  } finally { e.end(); }
});
