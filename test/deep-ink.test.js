// deep-ink.test.js — what the prints lay on a hyperbolic surface past 16 times, where a camera of its own (src/hyp-deep-zoom.js) takes the place of the chart: the picture goes on. The programs of the card are run
// here by their own text (test/_glsl-card.js), told what the painter tells them, once with the chart's own numbers and once with the camera's over the same window: what the one lays the other lays.
// (The camera itself, and where it stands, is tried by hyp-deep-zoom.test.js and deep-zoom-way.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARTS, chartGeom, projectInto, scaleAt, sightOf, unproject } from '../src/chart.js';
import { bindDeepUniforms, deepProjectInto, deepUnproject, deepViewport, enterDeepFromChart, stepDeepZoom, writeDeepNormal } from '../src/hyp-deep-zoom.js';
import { I3, apply, dist, inv, mul, rot, tx } from '../src/hyp.js';
import { makeModel, refreshView, settle, shift } from '../src/model.js';
import { idealInWindow, keptInWindow, scene, setUhpViewport, windowOf, windowOfKept } from '../src/pattern.js';
import { tilesNear } from '../src/tile-walk.js';
import { createIncrementalTiler } from '../src/tiler.js';
import { WEAVE } from '../src/flat-weave.js';
import { bandOf, linesOf, weave } from '../src/weave.js';
import { bindChartProgram, writeInstMat3 } from '../src/chain-gl-insts.js';
import { drawWeaveLayer } from '../src/chain-gl-weaves.js';
import { createKagomeCells } from '../src/kagome-geom.js';
import { renderSceneContent } from '../src/chain-gl-layers.js';
import { drawRibbonsLayer } from '../src/chain-gl-ribbons.js';
import * as CHAIN from '../src/chain-gl-shaders.js';
import * as SHEETS from '../src/chain-gl-sheets.js';
import { DOMAIN_H_FS } from '../src/domain-gl-shaders.js';
import { FS_H as WAVES_FS } from '../src/waves-gl.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { carrier } from '../src/chart-carrier.js';
import { createDrawInk } from '../src/draw-ink.js';
import { shader } from './_glsl-card.js';

const rnd = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const [W, H] = [900, 640];
/** The windows looked through: in the round charts about the middle, half way out, and with the rim in them; the other two have their own. (Places in the rim's radii.) */
const PLACES = { disc: [[0, 0], [0.5, 0.25], [0.75, -0.4], [0.97, 0.1]], klein: [[0, 0], [0.5, 0.25], [0.75, -0.4], [0.97, 0.1]], uhp: [[0, 0]], band: [[0, 0]] };

/** A window at z times: the chart's own geometry (`plain`) and the one with the camera over the same place (`deep`), and `into`, which takes a point of the first one's frame into the second's. */
function windowAt(chart, [x, y] = [0, 0], z = 16.5, [w, h] = [W, H]) {
  const { Rpx } = chartGeom(chart, w, h, 0.3, z), round = chart === 'disc' || chart === 'klein', plain = chartGeom(chart, w, h, 0.3, z, w, round ? -x * Rpx : 0, round ? y * Rpx : 0), { deep, T_enter } = enterDeepFromChart(plain, w, h, Math.log(z));
  return { plain, deep: chartGeom(chart, w, h, 0.3, z, w, 0, 0, deep), into: inv(T_enter), out: T_enter, at: `${chart} at ${z} times about ${x}, ${y} (camera ${deep.mode})`, mode: deep.mode };
}
/** A context that draws nothing and keeps what each uniform was told, by its name. */
function listener() {
  const u = {};
  return { u, gl: new Proxy({}, { get: (_t, k) => (/^uniform\d/.test(String(k)) ? (n, ...v) => { u[n] = v.length === 1 ? v[0] : v; } : /^[A-Z\d_]+$/.test(String(k)) ? String(k) : () => {}) }), names: new Proxy({}, { get: (_t, k) => k }) };
}
const chartUniforms = (gl) => (p, G) => { gl.uniform1i(p.uChart, G.chartId); gl.uniform4f(p.uUhp, G.y0, G.S, G.cosA, G.sinA); bindDeepUniforms(gl, p, G); };
/** What the chain's painter tells a program of a picture with the geometry G. */
function told(G) {
  const { u, gl, names } = listener();
  bindChartProgram({ gl, setChartUniforms: chartUniforms(gl) }, { W: G.W, H: G.H, G, fboDpr: 1, sceneR: 0, chartRpx: G.Rpx, isEuclid: false, px: null }, { prog: 1, u: names });
  return u;
}
const cssOf = ([x, y], G) => [((x + 1) * G.W) / 2, ((1 - y) * G.H) / 2];
/** The place of a copy as the painter writes it, by the names of its three columns. */
const placed = (T, G) => { const b = new Float32Array(9); writeInstMat3(b, 0, T, G.chart === 'uhp' ? G : null); return { aT0: [...b.subarray(0, 3)], aT1: [...b.subarray(3, 6)], aT2: [...b.subarray(6, 9)] }; };
/** Three places of the window, one after the other along a line of any way, as points of the plane. */
function threeIn(G, R) {
  for (;;) {
    const x = G.W * (0.1 + 0.8 * R()), y = G.H * (0.1 + 0.8 * R()), a = 2 * Math.PI * R(), all = [-1, 0, 1].map((k) => unproject(G, x + 40 * k * Math.cos(a), y + 40 * k * Math.sin(a) + 3 * k * k)).map((q) => q?.p);
    if (all.every((p) => p && scaleAt(G, p) > 6)) return all;
  }
}

/** A strand's width by the plane's measure, some px at the place p and less than the most that a pen may have. */
const wide = (G, p, R) => (2 + 8 * R()) / scaleAt(G, p);

// ---- 1. what a program lays with the camera is what it lays with the chart
/** Each program of the painters that goes by the chart, and what of its answer is held to: numbers in px, or shares of an ink. A new one is put here, or among those that are left out. */
const PROGRAMS = {
  RIBBON: (R, { plain }) => {
    const [aPrev, aCurr, aNext] = threeIn(plain, R), look = { uRib2: wide(plain, aCurr, R), uWmax: 11, uThin: Math.floor(4 * R()), uPass: [1.1, 0.34], uCenterPt: [0, 0, 1] };
    const meta = [[-1, 0, 0], [1, 0, 0], [1, 1, 1], [-1, -1, -1]].map((aMeta) => ({ aPrev, aCurr, aNext, aMeta, ...look }));
    return (sh, G, T) => meta.map((m) => { const o = sh.vs.run({ ...placed(T, G), ...m }); return [...cssOf(o.gl_Position, G), o.vHalfW, o.vVis, sh.fs.run({ vAcrossPx: 0, vCapPx: 0, vHalfW: o.vHalfW, vVis: o.vVis, vCssPos: o.vCssPos, uColor: [1, 1, 1, 1] })?.o[3] ?? 0]; });
  },
  DOT: (R, { plain }) => { const [, uPt] = threeIn(plain, R), uRib2 = wide(plain, uPt, R); return (sh, G, T) => { const o = sh.vs.run({ ...placed(T, G), uPt, aCorner: [1, 1], uRib2, uWmax: 11, uThin: 1, uPass: [0, 0] }); return [[...cssOf(o.gl_Position, G), o.vHalfW, o.vVis]]; }; },
  SHEET_LINE: (R, { plain }) => {
    const [, p, q] = threeIn(plain, R), d = dist(p, q), aWay = q.map((v, i) => (v - Math.cosh(d) * p[i]) / Math.sinh(d)), uLook = [[wide(plain, p, R), 11, Math.floor(4 * R()), 0]];
    return (sh, G, T) => [0, 2].map((side) => { const o = sh.vs.run({ ...placed(T, G), aPos: p, aWay, aTag: [side, 0, 0, 0], uLook, uInk: [[1, 1, 1]] }); return [...cssOf(o.gl_Position, G), o.vHalfW, o.vVis]; });
  },
  SHEET_FILL: (R, { plain }) => { const [, aPos] = threeIn(plain, R); return (sh, G, T) => { const o = sh.vs.run({ ...placed(T, G), aPos, aWay: [0, 0, 0], aTag: [0, 0, 0, 0], uInk: [[1, 1, 1]] }); return [[...cssOf(o.gl_Position, G), sh.fs.run({ vInk: [1, 1, 1], vCssPos: o.vCssPos, vAlpha: 1 })?.o[3] ?? 0]]; }; },
  COMMA: (R, { plain }) => { const [, aPos, aOut] = threeIn(plain, R); return (sh, G, T) => { const o = sh.vs.run({ ...placed(T, G), aPos, aOut, aMeta: [1, 1] }); return [[...cssOf(o.gl_Position, G), sh.fs.run({ vAlpha: 1, vCssPos: o.vCssPos, uColor: [1, 1, 1, 1] })?.o[3] ?? 0]]; }; },
  // (a pixel of the window, inside the rim and out of it; `uOpaqueRim`: the ground that the shutter reads goes a few px beyond)
  GROUND: (R) => { const x = W * R(), y = H * R(), uOpaqueRim = R() < 0.5 ? 1 : 0; return (sh, G) => [[sh.fs.run({ gl_FragCoord: [x, G.H - y, 0, 1], uInvPxScale: [1, 1], uGround: [0.2, 0.4, 0.6], uOpaqueRim })?.o[3] ?? 0]]; },
  WEAVE: (R, { plain, into }) => {
    // (a band that goes by a place of the window, 0.055 wide to either side of its line, and the ink that it has there: the pixel's own share, for the strip is tried below)
    const [, p, q] = threeIn(plain, R), n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[1] * q[0] - p[0] * q[1]], l = Math.hypot(n[0], n[1]) ** 2 - n[2] ** 2, unit = n.map((v) => v / Math.sqrt(l)), far = 0.055 * (0.9 + 0.2 * R()), at = [0, 1, 2].map((i) => q[i] * Math.cosh(far) + unit[i] * Math.sinh(far));
    return (sh, G, T) => {
      const deepOf = (n) => { const b = [0, 0, 0]; writeDeepNormal(b, 0, G.deep, ...n); return b; }, m = G.deep ? deepOf(apply(into, unit)) : G.chart === 'uhp' ? [G.cosA * unit[0] - G.sinA * unit[1], G.sinA * unit[0] + G.cosA * unit[1], unit[2]] : G.chart === 'band' ? [-unit[1], unit[0], unit[2]] : unit, vCssPos = projectInto(G, apply(T, at), [0, 0, 0]).slice(0, 2);
      const vUv = G.chart === 'uhp' ? [(vCssPos[0] - G.cx) / G.S, (G.y0 - vCssPos[1]) / G.S] : [(vCssPos[0] - G.cx) / G.Rpx, (G.cy - vCssPos[1]) / G.Rpx];
      return [[sh.fs.run({ vUv, vCssPos, vN: m, vSh: Math.sinh(0.055), uColor: [1, 1, 1, 1] })?.o[3] ?? 0]];
    };
  },
  // (the Ripples' print of moving rings: a crest that runs through a place of the window, its ink there and some px to either side of it)
  WAVES: (R, { plain, out }) => {
    const [, p, q] = threeIn(plain, R), at = projectInto(plain, p, [0, 0, 0]), aside = [-3, -1.5, 0, 1.5, 3].map((t) => { const a = Math.atan2(at[1] - plain.cy, at[0] - plain.cx); return [at[0] + t * Math.cos(a), at[1] + t * Math.sin(a)]; }), s = q.map((v, i) => p[i] + 3 * (v - p[i])), l = Math.sqrt(s[2] ** 2 - s[0] ** 2 - s[1] ** 2), drop = s.map((v) => v / l);
    return (sh, G) => aside.map(([x, y]) => [sh.fs.run({
      gl_FragCoord: [x, G.H - y, 0, 1], uInvPxScale: [1, 1], uPicToDom: [0, 1, 2].map((c) => [0, 1, 2].map((r) => (G.deep ? out : I3)[3 * r + c])), uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 1e9,
      uCount: 1, uSrcA: [[...drop, dist(drop, p)]], uSrcB: [[-1, 1e9, 1, 0]], uSrcC: [[1, 0, 0, 0]], uSrcD: [[0, 1, 0, 0]], uRing: [dist(drop, p), 1, 1, 0.7], uLook: [6, 0, 1, 0], uDark: 1, uInk: [[1, 1, 1]],
    })?.o[0] ?? 0]);
  },
  CONE: (R) => { const vCssPos = [W * R(), H * R()]; return (sh) => [[sh.fs.run({ vCssPos, vLocalPx: [0, 0], vRad: 4, vStrokeW: 0, vFill: [1, 1, 1, 1], vStroke: [0, 0, 0, 0], vShape: [0, 0], uClipRim: 1 })?.o[3] ?? 0]]; },
};
/** Those that this does not hold: made for a picture baked at one size, which no camera sees; the plane's own; the shutters, which are not opened past 16 times; and what is tried elsewhere. */
const ELSEWHERE = /^(BAND_FIELD|BAND_FIELD_DOT|LINE_FIELD|FLAT|FLOW_\w+|KAGOME_POLY|LINE|FUNNEL|FUNNEL_CUFF|CUSP_FILL)$/;

test('past 16 times each program of the painters lays what it lays before: a strand, a line, a figure, the ground and a woven band stand where the chart has them, as wide and as strong, in all four charts', () => {
  const texts = { ...CHAIN, ...SHEETS, WAVES_FS }, names = [...new Set(Object.keys(texts).filter((k) => typeof texts[k] === 'string' && /void main/.test(texts[k])).map((k) => k.replace(/_[VF]S$/, '')))];
  assert.deepEqual(names.filter((n) => !PROGRAMS[n] && !ELSEWHERE.test(n)), [], 'programs that nobody has tried past 16 times');
  const R = rnd(41), modes = new Set(), wrong = new Map();
  let looks = 0;
  for (const [name, make] of Object.entries(PROGRAMS)) {
    const sh = { vs: texts[`${name}_VS`] && shader(texts[`${name}_VS`]), fs: texts[`${name}_FS`] && shader(texts[`${name}_FS`]) };
    for (const chart of CHARTS) for (const place of PLACES[chart]) {
      const win = windowAt(chart, place), { plain, deep, into, at } = win, tell = (G) => { for (const s of [sh.vs, sh.fs]) s?.set(told(G)); };
      modes.add(win.mode);
      const looksAt = Array.from({ length: 12 }, () => make(R, win));
      tell(plain); const was = looksAt.map((look) => look(sh, plain, I3));
      tell(deep); const is = looksAt.map((look) => look(sh, deep, into));
      was.forEach((rows, i) => rows.forEach((row, j) => row.forEach((v, k) => {
        looks++;
        // (places by px, widths and inks by their size)
        if (!(Math.abs(is[i][j][k] - v) < (k < 2 && row.length > 1 ? 0.3 : 0.06 + 0.01 * v)) && !wrong.has(`${name} ${chart}`)) wrong.set(`${name} ${chart}`, `${name}, ${at}: ${is[i][j].map((q) => q.toFixed(2))} with the camera, and ${row.map((q) => q.toFixed(2))} with the chart`);
      })));
    }
  }
  assert.deepEqual([...wrong.values()], []);
  assert.deepEqual([...modes].sort(), [1, 3, 4]);
  assert.ok(looks > 3000, `${looks} numbers`);
});

test('past 16 times the folding painter has its bands as wide as before, whichever way they run: in Klein\'s chart too, where a unit is longer along one way than along the other, and far inside, where it no longer is', () => {
  const sh = shader(DOMAIN_H_FS), R = rnd(17), rows = [];
  // (far inside the camera has one scale for every way, in Klein's chart as in the others: there the band is held to where that camera has its edge. border: what a band has round it, by the first look, of its own half width)
  let border;
  for (const [chart, place, z] of CHARTS.flatMap((c) => [...PLACES[c].map((at) => [c, at, 16.5]), [c, PLACES[c].length > 1 ? [0.4, 0.15] : [0, 0], 400]])) {
    const { plain, deep, into, out, at, mode } = windowAt(chart, place, z);
    assert.equal(mode === 2, z > 99, at);
    let edges = 0;
    for (let i = 0; i < 14; i++) {
      // (a band whose edge runs through a place of the window. The piece of the surface is the whole plane here, with no wall to fold by, laid about that place: `home` takes the picture to it)
      const [, p, q] = threeIn(plain, R), d = dist(p, q), way = q.map((v, k) => (v - Math.cosh(d) * p[k]) / Math.sinh(d)), n = [p[1] * way[2] - p[2] * way[1], p[2] * way[0] - p[0] * way[2], p[1] * way[0] - p[0] * way[1]], half = (0.04 * 16.5) / z, foot = [0, 1, 2].map((k) => p[k] * Math.cosh(half) - n[k] * Math.sinh(half));
      const m = [0, 1, 2].map((k) => n[k] * Math.cosh(half) - p[k] * Math.sinh(half)), F = [way[0], m[0], foot[0], way[1], m[1], foot[1], way[2], m[2], foot[2]], home = inv(F), zoom = 4;
      // (so the band's line is the frame's own x: the field's distance from it is asinh |y|)
      const place2 = ([u, v]) => { const z = [(u - 0.5) / (0.5 * zoom), (v - 0.5) / (0.5 * zoom)], s = 1 / Math.max(1e-6, 1 - z[0] ** 2 - z[1] ** 2); return Math.asinh(Math.abs(2 * z[1] * s)); };
      const shine = (G, picToDom, x, y, most) => {
        sh.set({
          uChart: G.chartId, uUhp: [G.y0, G.S, G.cosA, G.sinA], uCenter: [G.cx, G.cy], uRpx: G.deep ? 1 : G.Rpx, uDpr: 1, uSize: [G.W, G.H], uInvPxScale: [1, 1], uPicToDom: [0, 1, 2].map((c) => [0, 1, 2].map((r) => picToDom[3 * r + c])), uWallCount: 0, uMaxFoldSteps: 0, uInradiusCosh: 1e9,
          uBakeSize: 4096, uBakeZoom: zoom, uBakeTex: () => [0, 0, 0, 0], uField: (uv) => [place2(uv), 9, 9, 9], uBands: 1, uBand: [[half, most, 0.5]], uBandInk: [[1, 1, 1], [1, 1, 1]], uBandLeast: half, uBandLaw: [1, 1, 1, 400], uDeepAxis: [0, 1, 0, 0], uDeepRim: [0, 0, 0, 0],
        });
        const { u, gl, names } = listener(); if (G.deep) { bindDeepUniforms(gl, names, G); sh.set(u); }
        return (dx) => sh.run({ gl_FragCoord: [x + dx[0], G.H - y - dx[1], 0, 1] })?.o[0] ?? 0;
      };
      // (how far out from the line the ink goes, along the way across the band on the screen: { l, to the edge, end, from there on }. thin: of its own half width so much, for it may be no wider than so many px: that is where it shows by how
      // many the page takes a unit to have here)
      const thin = i % 2 ? 0.6 : 1, goes = (G, picToDom, T) => {
        const [[x, y], [fx, fy]] = [p, foot].map((v) => projectInto(G, apply(T, v), [0, 0, 0])), l = Math.hypot(x - fx, y - fy), ink = shine(G, picToDom, x, y, thin < 1 ? 2 * thin * l : 1e4);
        let lo = -0.9 * l, hi = 0.9 * l; for (let k = 0; k < 12; k++) { const t = (lo + hi) / 2; if (ink([((x - fx) * t) / l, ((y - fy) * t) / l]) > 0.5) lo = t; else hi = t; }
        return { l, end: lo };
      };
      const is = goes(deep, mul(home, out), into), was = mode === 2 ? { ...is, end: ((1 + border) * thin - 1) * is.l } : goes(plain, home, I3);
      border ??= was.end / was.l;
      edges++; if (Math.abs(was.end - is.end) > 0.02 * is.l + 0.4) rows.push(`${at}: the band ends ${(is.l + is.end).toFixed(1)} px from its line, and ${(was.l + was.end).toFixed(1)} ${mode === 2 ? 'by the camera' : 'before'}`);
    }
    assert.equal(edges, 14, at);
  }
  assert.deepEqual(rows, []);
});

// ---- 2. a woven band's strip
const kept = new Map();
/** A surface with its weave, and how it opens. */
const woven = (sig) => { if (!kept.has(sig)) { const m = makeModel(sig); kept.set(sig, { m, Wv: weave(m, null, WEAVE), home: m.st.view.slice() }); } return kept.get(sig); };
/** The surface as the camera has it, after `steps` of a zoom ([the logarithm, x, y]) from the window `at`: { G, lines, the bands within 6.6 of the camera's own middle }. */
function lookedAt(sig, chart, place, [w, h], steps = [], z = 16.5) {
  const { m, Wv, home } = woven(sig), first = windowAt(chart, place, z, [w, h]), { RpxBase, SBase } = first.plain;
  let deep = first.deep.deep, M = first.into;
  for (const [d, x, y] of steps) { const s = stepDeepZoom(deep, w, h, d, x === null ? w / 2 + deep.nx * deep.h0Px : x * w, y === null ? h / 2 + deep.ny * deep.h0Px : y * h, RpxBase, SBase); deep = s.deep; M = mul(inv(s.S_picToOld), M); }
  m.st.view = mul(M, home); refreshView(m);
  const lines = linesOf(m, Wv, scene(m, 6.6, { cache: false, skipSegs: true }).tiles, 6.6).map((l) => ({ n: l.n, k: l.k, half: bandOf(Wv, l.k).half })).filter((l) => l.half > 0);
  return { deep, lines, G: chartGeom(chart, w, h, 0.3, Math.exp(Math.min(690, deep.logZ)), w, 0, 0, deep), at: `${sig}, ${chart}, ${w} by ${h}, at ${Math.exp(deep.logZ).toPrecision(3)} times (camera ${deep.mode}, the rim ${deep.h0Px.toFixed(0)} px off)` };
}
/** What the painter sends the card for these groups: each pass of the bands' program with its uniforms and its bands' numbers, and the polygons of the Kagome's cells, by their colour. */
function sent(groups, G, { isWoven = false, dpr = 1 } = {}) {
  const passes = [], polys = [], { u, gl: said, names } = listener();
  let buf = new Float32Array(8), vtx = new Float32Array(9), held = [];
  const gl = new Proxy(said, { get: (t, k) => (k === 'bufferSubData' ? (_w, _o, v) => { held = Float32Array.from(v); } : k === 'drawArraysInstanced' ? (_m, _f, _n, many) => passes.push({ u: { ...u }, bands: Array.from({ length: many }, (_, i) => held.slice(8 * i, 8 * i + 8)) }) : k === 'drawArrays' ? (_m, first, n) => polys.push({ ink: u.uColor.slice(0, 3).join(), at: held.slice(3 * first, 3 * (first + n)) }) : t[k]) });
  const ctx = {
    gl, weaveP: { prog: 1, u: names }, kagomePolyP: { prog: 2, u: names }, get weaveBuf() { return buf; }, ensureWeaveCap: (n) => { if (buf.length < 8 * n) buf = new Float32Array(8 * n); }, get kagomeVtxBuf() { return vtx; }, ensureKagomeCap: (n) => { if (vtx.length < n) vtx = new Float32Array(n); },
    kagEnx: new Float64Array(400), kagEny: new Float64Array(400), kagCellPool: new Map(), kagCells: createKagomeCells(), setChartUniforms: chartUniforms(gl),
  };
  drawWeaveLayer(ctx, { weave: groups, woven: isWoven, gap: 0.5, isEuclid: false, G, W: G.W, H: G.H, scaleE: 1, sharpLinear: false, edgeRgb: [0, 0, 0], gCol: [0.5, 0.5, 0.5], hiCol: [1, 1, 1, 1], chartRpx: G.Rpx, fboDpr: dpr, sceneR: 0, isUhp: G.chart === 'uhp', isBand: G.chart === 'band', isKlein: G.chart === 'klein', isDisc: G.chart === 'disc' });
  return { passes, polys };
}
const weaveVS = shader(CHAIN.WEAVE_VS), weaveFS = shader(CHAIN.WEAVE_FS);
const CORNERS = Array.from({ length: 34 }, (_, i) => [-1 + (i >> 1) / 8, i & 1 ? 1 : -1]);
/** Where the band's strip lies on the screen, by the shader's own text. */
const stripOf = (u, b, G) => { weaveVS.set(u); weaveVS.set({ aBand: [...b.subarray(0, 4)], aSpan: [...b.subarray(4, 8)] }); return CORNERS.map((aStrip) => cssOf(weaveVS.run({ aStrip }).gl_Position, G)); };
/** The band's ink at a place of the screen, by the pixel's own text, were it under the strip. */
const inkAt = (u, b, x, y) => { weaveFS.set(u); return weaveFS.run({ vUv: [0, 0], vCssPos: [x, y], vN: [...b.subarray(0, 3)], vSh: Math.sinh(b[3] * u.uHalfMul + u.uHalfAdd), uColor: [1, 1, 1, 1] })?.o[3] ?? 0; };
/** A band's own normal, of what the painter wrote (hyp-deep-zoom.js, writeDeepNormal). */
const normalOf = ([x, y, z], { mode }) => (mode === 2 ? [x, y, z] : [x, (z - y) / 2, (z + y) / 2]);
const inTriangle = (a, b, c, x, y) => { const s = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]), A = s(a, b), B = s(b, c), C = s(c, a); return (A >= 0 && B >= 0 && C >= 0) || (A <= 0 && B <= 0 && C <= 0); };
const under = (S, x, y) => { for (let i = 0; i + 2 < S.length; i++) if (inTriangle(S[i], S[i + 1], S[i + 2], x, y)) return true; return false; };
/** How far the point p of the plane is from the line of a band. */
const beside = (l, p) => Math.asinh(Math.abs((l.s ??= 1 / Math.sqrt(l.n[0] ** 2 + l.n[1] ** 2 - l.n[2] ** 2)) * (p[0] * l.n[0] + p[1] * l.n[1] - p[2] * l.n[2])));

// (The strip's points were as long as the plane's are only in the chart's own projection, which lets a common factor go: the camera's does not, and laid them elsewhere. And its sixteen pieces went over the whole
// line, of which such a window shows a stretch. On 238 in the disc no band was left. Until Fri 25 Dec 2026)
test('past 16 times every place of the window that lies on a woven band is under its strip: in all four charts, near the middle and far out, with the rim in the window, and as far in as one goes', () => {
  const R = rnd(8), sizes = DEVICES.map((d) => [d.viewport.width, d.viewport.height]), stats = {};
  for (const chart of CHARTS) for (let i = 0; i < 20; i++) {
    const size = sizes[i % sizes.length], round = chart === 'disc' || chart === 'klein', byRim = round && i % 3 === 2, r = byRim ? 1 - ((R() - 0.3) * 0.8 * size[1]) / chartGeom(chart, ...size, 0, 16.5).Rpx : 0.85 * Math.sqrt(R()), a = 2 * Math.PI * R();
    const sig = ['238', '3333', '237', '23i', '22222', '*642', 'oo'][i % 7], place = round ? [r * Math.cos(a), r * Math.sin(a)] : [0, 0], some = (n, deep) => Array.from({ length: n }, () => [size[0] * R(), size[1] * R()]).map(([x, y]) => ({ x, y, p: deepUnproject(deep, ...size, x, y)?.p })).filter(({ p }) => p);
    // (by the rim the zoom goes on about its nearest place, and elsewhere about one on a band: the others leave the window)
    const first = lookedAt(sig, chart, place, size), spot = some(400, first.deep).find(({ p }) => first.lines.some((l) => beside(l, p) < 0.9 * l.half)) ?? { x: 0.4 * size[0], y: 0.6 * size[1] };
    const { G, deep, lines, at } = lookedAt(sig, chart, place, size, new Array([0, 0, 1, 4, 14][i % 5]).fill(byRim ? [0.6, null, null] : [0.6, spot.x / size[0], spot.y / size[1]]));
    const { passes: [rim, band] } = sent([{ color: '#0072B2', lines }], G);
    const t = (stats[`${chart} ${deep.mode}`] ||= { on: 0, n: 0 });
    for (const { x, y, p } of some(80, deep)) {
      // (each band over the place is among those that were sent, and what the pixel's words ink with one lies under its strip. The last digit of an edge is let go)
      const on = lines.filter((l) => beside(l, p) < 0.98 * l.half).length, inked = (pass) => (pass ? pass.bands.filter((b) => beside({ n: normalOf(b, deep) }, p) < 2 * b[3] && inkAt(pass.u, b, x, y) > 0.5) : []), inks = inked(band);
      t.n++; if (on) t.on++;
      assert.ok(inks.length >= on, `${at}: ${on} bands go over ${x.toFixed(0)}, ${y.toFixed(0)}, and ${inks.length} of those sent`);
      for (const [pass, bands] of [[band, inks], [rim, inked(rim)]]) for (const b of bands) assert.ok(under(stripOf(pass.u, b, G), x, y), `${at}: no strip over ${x.toFixed(0)}, ${y.toFixed(0)}, which lies on a band`);
    }
  }
  for (const [k, { on, n }] of Object.entries(stats)) assert.ok(on > 25, `${k}: ${on} places on bands of ${n}`);
  assert.deepEqual(Object.keys(stats).sort(), ['band 2', 'band 4', 'disc 1', 'disc 2', 'klein 2', 'klein 3', 'uhp 1', 'uhp 2']);
});

// (Of a surface's bands some thousands lie within the walk past 16 times, and two or three in the window. A strip over a band's whole line is as wide as its sixteen chords lie off the curve)
test('past 16 times the card is sent the bands that the window shows, and hardly another, and each is laid over little more than itself', () => {
  const R = rnd(6);
  let laid = 0, inked = 0;
  for (const [sig, chart, place] of [['222222', 'disc', [0.3, 0.2]], ['3333', 'klein', [0.2, 0.4]], ['2223', 'uhp'], ['22222', 'band']]) {
    const { G, deep, lines, at } = lookedAt(sig, chart, place, [1376, 894]), { passes } = sent([{ color: '#0072B2', lines }], G), seen = new Set();
    for (let x = 0; x <= 36; x++) for (let y = 0; y <= 24; y++) { const p = deepUnproject(deep, 1376, 894, (1376 * x) / 36, (894 * y) / 24)?.p; if (p) lines.forEach((l, i) => { if (beside(l, p) < 1.34 * l.half) seen.add(i); }); }
    assert.ok(lines.length > 500 && passes.every(({ bands }) => bands.length <= seen.size + 6), `${at}: ${lines.length} listed, ${seen.size} seen, ${passes[0]?.bands.length ?? 0} sent`);
    for (const { u, bands } of passes) for (const b of bands) { const strip = stripOf(u, b, G); for (let i = 0; i < 200; i++) { const x = 1376 * R(), y = 894 * R(); if (!under(strip, x, y)) continue; laid++; if (inkAt(u, b, x, y) > 0) inked++; } }
  }
  assert.ok(inked > 500 && laid < 1.2 * inked, `${laid} places under the strips, and ink at ${inked} of them`);
});

// (The bands are listed as far from the camera's middle as one of their width can be seen, and by the rim that was short of the window: about the middle of the disc its own middle lies nearly 5 away)
test('past 16 times the page lists a band as far as the window goes, narrow as the band may be', () => {
  const modes = new Set();
  for (const { viewport: { width: w, height: h } } of DEVICES) for (const chart of CHARTS) for (const place of PLACES[chart]) for (const z of [16.5, 40, 73, 200]) {
    const { deep: G, at, mode } = windowAt(chart, place, z, [w, h]), ends = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => unproject(G, x, y)?.p);
    if (ends.some((p) => !p)) continue;
    const far = Math.max(...ends.map((p) => dist(p, [0, 0, 1])));
    modes.add(mode); assert.ok(sightOf(G, 0.01) > far, `${at}, ${w} by ${h}: bands are listed ${sightOf(G, 0.01).toFixed(2)} from its middle, and the window goes on to ${far.toFixed(2)}`);
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
});

// (The camera by the rim has a window in the middle of the disc high over its own half-plane, and what a pixel reckoned there of a band had no digit left for the last px or two)
test('a band\'s edge is a clean line at every depth, by Klein\'s rim too: the pixel\'s own words have it within a fifth of a pixel of where it is, and as soft as a pixel is wide', () => {
  const R = rnd(4);
  let edges = 0;
  for (const [chart, z, place] of [['disc', 16.5, [0.4, 0]], ['disc', 45, [0.2, 0.1]], ['disc', 60, [0, 0]], ['disc', 60, [0.3, -0.2]], ['uhp', 30], ['band', 30], ['klein', 45, [0.3, 0]], ['klein', 16.5, [0.97, 0.03]], ['disc', 900, [0.1, 0]]]) {
    const { G, deep, lines, at } = lookedAt('3333', chart, place, [1705, 1082], [], z), size = [1705, 1082], q = [0, 0, 0];
    // (the window is slid along until an edge of a band runs through its middle)
    const at0 = deepUnproject(deep, ...size, ...size.map((v) => v / 2)).p, near = lines.slice().sort((a, b) => Math.abs(beside(a, at0) - a.half) - Math.abs(beside(b, at0) - b.half))[0], s = 1 / Math.sqrt(near.n[0] ** 2 + near.n[1] ** 2 - near.n[2] ** 2), n = near.n.map((v) => v * s);
    const side = Math.sign(at0[0] * n[0] + at0[1] * n[1] - at0[2] * n[2]), off = side * (beside(near, at0) - near.half), t = [0, 1, 2].map((i) => n[i] - (at0[0] * n[0] + at0[1] * n[1] - at0[2] * n[2]) * -at0[i]), l = Math.sqrt(t[0] ** 2 + t[1] ** 2 - t[2] ** 2);
    const edge0 = [0, 1, 2].map((i) => at0[i] * Math.cosh(-off) + (t[i] / l) * Math.sinh(-off)), D = mul(slideTo(at0), inv(slideTo(edge0))), moved = apply(D, n), { passes } = sent([{ color: '#0072B2', lines: [{ n: moved, half: near.half }] }], G), band = passes[1], b = band.bands[0], h = Math.hypot(moved[0], moved[1]);
    const p0 = [(moved[2] * moved[0]) / h, (moved[2] * moved[1]) / h, h], v = [moved[1] / h, -moved[0] / h, 0], foot = Math.asinh(v[0] * at0[0] + v[1] * at0[1]), place2 = (u, far) => [0, 1, 2].map((i) => (p0[i] * Math.cosh(u) + v[i] * Math.sinh(u)) * Math.cosh(far) + moved[i] * Math.sinh(far));
    for (let i = 0; i < 60; i++) {
      const u = foot + ((R() - 0.5) * 900) / scaleAt(G, at0), px = 1 / scaleAt(G, at0), [x, y] = deepProjectInto(deep, ...size, place2(u, side * near.half), q), [x1, y1] = deepProjectInto(deep, ...size, place2(u, side * (near.half + 20 * px)), [0, 0, 0]), [x2, y2] = deepProjectInto(deep, ...size, place2(u + px, side * near.half), [0, 0, 0]);
      if (!(x > 20 && x < 1685 && y > 20 && y < 1062)) continue;
      // (straight across the edge as the picture has it: in Klein's chart that is not the way straight across it in the plane)
      const nx = y - y2, ny = x2 - x, len = Math.hypot(nx, ny) * Math.sign(nx * (x1 - x) + ny * (y1 - y)), ink = (d) => inkAt(band.u, b, x + (d * nx) / len, y + (d * ny) / len);
      edges++;
      // (half the ink on the edge itself, a quarter more and a quarter less a quarter of a pixel to either side, all of it a pixel in and none a pixel out)
      for (const [d, want, by] of [[-0.75, 1, 0.01], [-0.25, 0.75, 0.2], [0, 0.5, 0.2], [0.25, 0.25, 0.2], [0.75, 0, 0.01]]) assert.ok(Math.abs(ink(d) - want) < by, `${at}: ${ink(d).toFixed(2)} of the ink ${d} px out from the edge, and not ${want}`);
    }
  }
  assert.ok(edges > 300, `${edges} places of an edge`);
});
/** The slide that takes the middle to p, without a turn. */
function slideTo(p) { const d = 1 + p[2]; return [1 + (p[0] * p[0]) / d, (p[0] * p[1]) / d, p[0], (p[0] * p[1]) / d, 1 + (p[1] * p[1]) / d, p[1], p[0], p[1], p[2]]; }

// ---- 3. the Kagome's crossings
// (They were laid by the plain disc's formula, thousands of px from where the camera has them, and one of them could cover the whole picture. Until Fri 25 Dec 2026)
test('past 16 times the Kagome\'s crossings are laid where the bands cross, in all four charts, and none of them is lost', () => {
  for (const chart of CHARTS) for (const place of PLACES[chart].slice(0, 3)) {
    const { plain, deep, into, at } = windowAt(chart, place), R = rnd(23), lineBy = () => { const [, p, q] = threeIn(plain, R), n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[1] * q[0] - p[0] * q[1]]; return n; };
    const some = Array.from({ length: 4 }, lineBy), groups = (T) => ['#0072B2', '#D55E00'].map((color, i) => ({ color, over: i ? [] : [1], on: false, lines: some.slice(2 * i, 2 * i + 2).map((n) => ({ n: apply(T, n), half: 0.03 })) }));
    // (each polygon by its middle and its size)
    const cells = (G, T) => sent(groups(T), G, { isWoven: true }).polys.map(({ ink, at: v }) => { const xs = v.filter((_, i) => i % 3 === 0), ys = v.filter((_, i) => i % 3 === 1); return { ink, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] }; });
    const was = cells(plain, I3), is = cells(deep, into);
    assert.ok(was.length >= 3, `${at}: ${was.length} layers of cells`);
    assert.deepEqual(is.map((c) => c.ink), was.map((c) => c.ink), at);
    was.forEach(({ box }, i) => box.forEach((v, k) => assert.ok(Math.abs(is[i].box[k] - v) < 1.5, `${at}: the cells lie in ${is[i].box.map(Math.round)}, and before in ${box.map(Math.round)}`)));
  }
});

// ---- 4. what lies beyond a cuff, and at a cusp's tip
/** What the painter has the card draw, one record for each draw: { name, u, its uniforms, corners, many, and at, sixteen numbers for each square }. `ask`: the painter's own function, handed its context. */
function drawsOf(G, ask) {
  const draws = [], { u, gl: said, names } = listener();
  let buf = new Float32Array(16), held = buf, prog = null;
  const gl = new Proxy(said, { get: (t, k) => (k === 'useProgram' ? (p) => { prog = p; } : k === 'bufferSubData' ? (_w, _o, v) => { held = Float32Array.from(v); } : k === 'drawArraysInstanced' ? (_m, _f, corners, many) => draws.push({ name: prog, u: { ...u }, corners, many, at: Array.from({ length: many }, (_, i) => held.slice(16 * i, 16 * i + 16)) }) : t[k]) });
  const program = (name) => ({ prog: name, u: names }), none = {}, hold = (n) => { if (buf.length < 16 * n) buf = new Float32Array(16 * n); };
  ask({
    gl, groundP: program('GROUND'), funnelP: program('FUNNEL'), funnelCuffP: program('FUNNEL_CUFF'), cuspFillP: program('CUSP_FILL'), commaP: program('COMMA'), ribbonP: program('RIBBON'), get funnelBuf() { return buf; }, ensureFunnelCap: hold, get cuspBuf() { return buf; }, ensureCuspCap: hold, ensureInstCap: () => {}, instBuf: new Float32Array(900),
    sheets: { ground: () => null, draw: () => false }, setChartUniforms: chartUniforms(gl), getFillPolyEntry: () => ({ slot: { vertCount: 3 }, maxExtent: 1, coshMaxR: 1, sinhMaxR: 0, maxScaleMul: 1, expNegMaxR: 1 }), bindCommaInstAttrib: () => {}, _frame: {}, _sceneRes: none, _rimByF: [], _p3: [0, 0, 0],
    getPolyEntry: (poly) => poly.entry, loInstBuf: new Float32Array(900), midInstBuf: new Float32Array(900), tinyInstBuf: new Float32Array(900), strandWmaxPad: () => 8, ribbonWmax: () => 8, bindInstAttrib: () => {}, _strandCounts: {},
  });
  return draws;
}
const squaresOf = (G, ask) => drawsOf(G, ask).filter(({ name }) => SQUARES[name]);
const SQUARES = Object.fromEntries(['FUNNEL', 'FUNNEL_CUFF', 'CUSP_FILL'].map((name) => [name, null]));
for (const name of Object.keys(SQUARES)) SQUARES[name] = { vs: shader(CHAIN[name === 'FUNNEL_CUFF' ? 'FUNNEL_VS' : `${name}_VS`]), fs: shader(CHAIN[`${name}_FS`]) };
/** The light that they come to at a place of the screen, one over another. */
function lightOf(draws, G, x, y) {
  let c = [0, 0, 0, 0];
  for (const { name, u, at } of draws) for (const v of at) {
    const { vs, fs } = SQUARES[name], inst = { aNorm: [...v.subarray(0, 4)], aCol: [...v.subarray(4, 8)], aMeta: [...v.subarray(8, 12)], aTint: [...v.subarray(12, 16)] };
    vs.set(u); const [a, b] = [[-1, -1], [1, 1]].map((aCorner) => vs.run({ ...inst, aCorner })), [[x0, y0], [x1, y1]] = [a, b].map((o) => cssOf(o.gl_Position, G));
    if (!(x > Math.min(x0, x1) && x < Math.max(x0, x1) && y > Math.min(y0, y1) && y < Math.max(y0, y1))) continue;
    const f = (x - x0) / (x1 - x0), g = (y - y0) / (y1 - y0), o = fs.run({ ...u, ...a, vUv: [a.vUv[0] + (b.vUv[0] - a.vUv[0]) * f, a.vUv[1] + (b.vUv[1] - a.vUv[1]) * g], vCssPos: [x, y] })?.o;
    if (o) c = o.map((q, i) => q + c[i] * (1 - o[3]));
  }
  return c;
}

/** A picture's own numbers, as the page hands them to the painter. */
const PICTURE = { W, H, targetW: W, targetH: H, fboDpr: 1, isEuclid: false, dark: true, ground: '#000000', edge: '#000000', ink: '#ffffff', colors: ['#ff0000', '#00ff00'], selC: new Set([1]), n: 1, sharpLinear: false, sceneR: 0, drawLines: false, drawGround: false };

// (Past 16 times nothing was drawn of them in the disc and in Klein's chart, and on the band the tint lay on both sides of the cuff. Until Fri 25 Dec 2026)
test('past 16 times a funnel keeps its tint, its cuff and the lines beyond that, and a pebble the disc that closes it at a cusp: in all four charts, by the rim and far inside', () => {
  const R = rnd(12), stats = {};
  for (const [chart, z, places] of [...CHARTS.map((c) => [c, 16.5, PLACES[c]]), ['disc', 90, [[0, 0], [0.3, 0.2]]]]) for (const place of places) for (const kind of ['funnel', 'cusp']) {
    const { plain, deep, into, at, mode } = windowAt(chart, place, z), some = Array.from({ length: 2 }, () => threeIn(plain, R));
    // (cuffs that go through the window, the pattern to one side or the other, and the horocycles of points of the rim)
    const cuffs = some.map(([, p, q]) => { const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[1] * q[0] - p[0] * q[1]], l = Math.sqrt(n[0] ** 2 + n[1] ** 2 - n[2] ** 2) * (R() < 0.5 ? -1 : 1); return n.map((v) => v / l); });
    const horns = some.map(([p]) => { const a = 2 * Math.PI * R(), X = [Math.cos(a), Math.sin(a), 1], s = X[2] * p[2] - X[0] * p[0] - X[1] * p[1]; return X.map((v) => v / s); });
    const look = (G, T) => squaresOf(G, (ctx) => {
      const frame = { ...PICTURE, G };
      if (kind === 'funnel') renderSceneContent(ctx, { ...frame, funnels: cuffs.map((n, f) => ({ n: apply(T, n), f })) });
      else drawRibbonsLayer(ctx, { ...frame, chartRpx: G.Rpx, gRgb: [0, 0, 0], edgeRgb: [0, 0, 0], isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', isDisc: chart === 'disc' && !G.deep, useCull: true, sceneIdeal: horns.map((X) => ({ f: 0, X: apply(T, X) })), byF: [[{ T: I3, p: [0, 0, 1] }]], collar: [Object.assign([Object.assign([[0, 0, 1], [0, 0, 1], [0, 0, 1]], { look: 'fill', cuspE: 1 })], { strands: true })] });
    });
    const was = look(plain, I3), is = look(deep, into), t = (stats[`${chart} ${mode} ${kind}`] ||= { lit: 0, dark: 0 });
    assert.ok(was.length === (kind === 'funnel' ? 2 : 1) && is.length === was.length, `${at}: ${was.map((d) => d.name)} and ${is.map((d) => d.name)}`);
    for (let i = 0; i < 120; i++) {
      // (some of them on the very cuffs, and some within the last 4 px before the rim, or on the pixels that it runs through: a line of ink ran along it when a distance was told there by the px of a unit)
      const onCuff = ([, p, q]) => { const u = R(), m = [0, 1, 2].map((k) => p[k] * (1 - u) + q[k] * u), l = Math.sqrt(m[2] ** 2 - m[0] ** 2 - m[1] ** 2); return projectInto(plain, m.map((v) => v / l), [0, 0, 0]); };
      const byRim = () => { const a = Math.atan2(H * R() - plain.cy, W * R() - plain.cx), r = plain.Rpx + 0.45 - 4 * R(); return [plain.cx + r * Math.cos(a), plain.cy + r * Math.sin(a)]; };
      const rim = i % 3 === 1 && /disc|klein/.test(chart), [x, y] = i % 3 === 0 ? onCuff(some[i % 2]) : rim ? byRim() : [W * R(), H * R()], p = unproject(plain, x, y)?.p, [x1, y1] = p ? projectInto(deep, apply(into, p), [0, 0, 0]) : rim ? [x, y] : [-1, -1];
      if (!(Math.min(x, y, x1, y1) > 0 && Math.max(x, x1) < W && Math.max(y, y1) < H)) continue;
      const a = lightOf(was, plain, x, y), b = lightOf(is, deep, x1, y1);
      t[a[3] > 0.02 ? 'lit' : 'dark']++;
      a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < 0.12, `${kind}, ${at}, at ${x.toFixed(1)}, ${y.toFixed(1)}: ${b.map((q) => q.toFixed(2))} with the camera, and ${a.map((q) => q.toFixed(2))} with the chart`));
    }
  }
  for (const [k, { lit, dark }] of Object.entries(stats)) assert.ok(lit > 20 && lit + dark >= 60, `${k}: ${lit} places lit and ${dark} not`);
  assert.deepEqual(Object.keys(stats).sort(), ['band 4', 'disc 1', 'disc 2', 'klein 3', 'uhp 1'].flatMap((k) => [`${k} cusp`, `${k} funnel`]));
});

// ---- 5. rings within rings
// (Where they come too close on the screen, every second, fourth or eighth is drawn. In the disc their size was told by the radius of the whole disc still, which said nothing of a copy as the camera has it, and a figure of
// rings had others past 16 times than before, or all of them. Until Fri 25 Dec 2026)
test('past 16 times a figure of rings has as many of them as before, by their size on the screen, each of as many pieces: in all four charts', () => {
  const R = rnd(31), steps = new Set();
  for (const chart of CHARTS) for (const place of PLACES[chart].slice(0, 3)) {
    const { plain, deep, into, at } = windowAt(chart, place), copies = Array.from({ length: 40 }, () => slideTo(threeIn(plain, R)[1]));
    const scale = scaleAt(plain, [copies[0][2], copies[0][5], copies[0][8]]);
    for (const px of [1, 2.5, 5, 12]) {
      const strands = Array.from({ length: 8 }, (_, level) => Object.assign([[0, 0, 1], [0.01, 0, 1], [0, 0.01, 1]], { look: 'plain', level, entry: { ...Object.fromEntries(['hi', 'lo', 'mid', 'tiny'].map((k, i) => [k, { vertCount: 8 * i + level + 1 }])), hiFactor: 4 / scale, maxExtent: 0.02, coshMaxR: Math.cosh(0.02), sinhMaxR: Math.sinh(0.02), maxScaleMul: 1.02, expNegMaxR: Math.exp(-0.02) } }));
      // (scale: by it their pieces are large enough for the finer strip, hiFactor, twice over)
      const rings = (G, T) => { const n = new Array(32).fill(0); for (const { name, corners, many } of drawsOf(G, (ctx) => renderSceneContent(ctx, { ...PICTURE, G, collar: [Object.assign(strands, { strands: true })], byF: [copies.map((c) => { const t = mul(T, c); return { T: t, p: [t[2], t[5], t[8]] }; })], levelGap: px / scale }))) if (name === 'RIBBON') n[corners - 1] += many; return n; };
      const was = rings(plain, I3), is = rings(deep, into);
      steps.add(was.filter((v) => v > 0).length);
      assert.deepEqual(is, was, `${at}, rings ${px} px apart: of each ring ${is} copies with the camera, and ${was} with the chart`);
    }
  }
  assert.ok(steps.size >= 3, `rings of ${[...steps]} kinds`);
});

// ---- 6. what the lists of the half-plane and of the band leave out
// (They went by the chart's own window, turned as the chart is: test/deep-zoom-way.test.js has what the page then lost)
test('past 16 times the half-plane\'s window and the band\'s leave out nothing that comes into them: neither what reaches there from its place, however far, nor the disc of a stone at a cusp', () => {
  const R = rnd(27), { geo } = makeModel('23∞'), modes = new Set();
  let asked = 0, out = 0;
  try {
    for (const { viewport: { width: W, height: H } } of DEVICES) for (const chart of ['uhp', 'band']) for (const z of [16.5, 40, 400]) for (const reach of [0.4, 1.2, 2.6]) {
      const { deep } = enterDeepFromChart(chartGeom(chart, W, H, 6.3 * R(), z), W, H, Math.log(z)), at = `${chart}, ${W} by ${H} at ${z} times, ${reach} far`, view = deepViewport(deep, W, H);
      modes.add(`${chart} ${deep.mode}`); setUhpViewport(view);
      geo._uhpCollarR = { maxR: reach, coneR: [reach], originR: [reach], cullMaxDen: Infinity, cullS: 0 };
      const win = windowOf(geo, { uhpCull: { band: true, cosA: 1, sinA: 0, maxDen: 1e9, uMax: 9, reach, discs: 1 } }), w = windowOfKept(win, I3, true), within = ([x, y, h], den, sh) => h <= win.uCoreZ || keptInWindow(win, w, x, y, h, den, sh);
      for (let i = 0; i < 400; i++) {
        // (a place of the window, one of its corners one time in two, and what comes to it just so)
        const [x, y] = [R(), R()].map((v) => (i % 2 ? v : Math.round(v))), q = deepUnproject(deep, W, H, x * W, y * H).p, a = 2 * Math.PI * R(), far = reach * (0.95 + 0.049 * R());
        const M = mul(slideTo(q), rot(a)), p = apply(M, [Math.sinh(far), 0, Math.cosh(far)]), size = 0.95 + 0.049 * R(), t = size / (q[2] - q[0] * Math.cos(a) - q[1] * Math.sin(a)), X = [t * Math.cos(a), t * Math.sin(a), t];
        asked++;
        assert.ok(within(p, win.uMaxDen, win.uFeatSh) && within(p, win.coneMaxDen[0], win.coneSh[0]) && within(p, win.cuspMaxDen[0], win.cuspSh[0]), `${at}: what stands at ${p.map((v) => v.toFixed(2))} and comes to ${(x * W).toFixed(0)}, ${(y * H).toFixed(0)} is left out`);
        assert.ok(idealInWindow(win, w, ...X, X[2]), `${at}: a disc that comes to ${(x * W).toFixed(0)}, ${(y * H).toFixed(0)} is left out, that of the cusp's point ${X.map((v) => v.toFixed(3))}`);
        // (and what lies half as far again to the side comes to no place of it, and is left out, but about the camera's own middle, where nothing is. The sides that the band asks by part farther out)
        const up = Math.sinh(6 * R()), side = 1.5 * (Math.sinh(reach + view.xHalf + 0.1) + Math.sinh(view.xHalf) * Math.hypot(1, up)), p2 = [side, up, Math.hypot(1, side, up)];
        if (p2[2] > win.uCoreZ) { out++; assert.ok(!within(p2, win.uMaxDen, win.uFeatSh), `${at}: what stands at ${p2.map((v) => v.toFixed(2))} is let in`); }
      }
    }
  } finally { setUhpViewport(null); }
  assert.deepEqual([...modes].sort(), ['band 2', 'band 4', 'uhp 1', 'uhp 2']);
  assert.ok(asked > 20000 && out > 20000, `${asked} that come in and ${out} that do not`);
});

// (A walk goes from tile to tile through those that the window lets in. With the camera's own middle deep in a cusp, high over the rim, those round it lay beside the window and none led on to the ones in it: one such picture in ten was empty,
// on the band for as long as it had its window. And none led in again as the window came out of a cusp. Until Fri 25 Dec 2026)
test('past 16 times the walk comes to every tile whose strands may reach into the window, with the camera\'s own middle deep in a cusp too: walked afresh, and kept from picture to picture', () => {
  const R = rnd(31), reach = 1.2, far = 5.6;
  let looks = 0, taken = 0;
  try {
    for (const sig of ['222∞', '∞∞∞∞', '2∞3']) for (const chart of ['uhp', 'band']) for (const [i, { viewport: { width: W, height: H } }] of DEVICES.entries()) {
      const z = i % 2 ? 16.5 : 60, m = makeModel(sig), { X } = scene(m, 5).ideal[0], a = Math.atan2(X[1], X[0]), deepIn = 1.5 + 0.35 * i, places = [], at = `${sig}, ${chart}, ${W} by ${H} at ${z} times, the camera's middle ${deepIn.toFixed(1)} deep in a cusp`;
      m.st.view = mul(rot(6.3 * R()), mul(mul(tx(-deepIn - Math.log(X[2])), rot(-a)), m.st.view)); refreshView(m);
      const { geo } = m, { deep } = enterDeepFromChart(chartGeom(chart, W, H, 6.3 * R(), z), W, H, Math.log(z)); setUhpViewport(deepViewport(deep, W, H));
      const uhpFrustum = windowOf(geo, { uhpCull: { band: true, cosA: 1, sinA: 0, maxDen: 1e9, uMax: 9, reach, discs: 1 } }).tileFrustum;
      for (let j = 0; j <= 8; j++) for (let k = 0; k <= 8; k++) places.push(deepUnproject(deep, W, H, (W * j) / 8, (H * k) / 8, true).p);
      const among = (list) => { const got = new Map(); for (const { y, par, Mc } of list) { const k = 2 * y + par; if (!got.has(k)) got.set(k, []); got.get(k).push(Mc); } return ({ y, par, Mc }) => (got.get(2 * y + par) ?? []).some((M) => [2, 5, 8].every((c) => Math.abs(M[c] - Mc[c]) < 1e-6 * Mc[8])); };
      const holds = (list, what) => {
        const all = tilesNear(geo, far), listed = among(list), there = among(all), come = all.filter(({ y, Mc: [, , u, , , v, , , h] }) => places.some((q) => q[2] * h - q[0] * u - q[1] * v <= Math.cosh(geo.hc[y].radius + reach - 0.02))), left = come.filter((t) => !listed(t)).length, astray = list.filter((t) => !there(t)).length;
        looks++; assert.equal(left, 0, `${at}, ${what}: ${left} of ${come.length} tiles whose strands may come into the window are not among the ${list.length} listed`);
        assert.equal(astray, 0, `${at}, ${what}: ${astray} of the ${list.length} listed are out of the walk's reach, or beside their place`);
      };
      holds(tilesNear(geo, far, { uhpFrustum }), 'walked afresh');
      // (and on it goes, as far a picture as a quick hand takes it, by the list that is kept, whose next one is made ahead)
      const way = 6.3 * R(), step = mul(mul(rot(way), tx(0.03 + 0.06 * R())), rot(-way)), tiler = createIncrementalTiler(), opts = { uhpFrustum, defer: (fn) => { while (fn(Infinity)); } };
      for (let q = 0; q < 36; q++) {
        const { tiles, swapped } = tiler.update(geo, far, null, null, opts);
        if (swapped) taken++; if (swapped || q % 5 === 0) holds(tiles, `kept for ${q} pictures`);
        shift(m, step); settle(m);
      }
    }
  } finally { setUhpViewport(null); }
  assert.ok(looks > 200 && taken > 10, `${looks} lists, ${taken} times one made ahead`);
});

// ---- 7. what they drew
// (A stretch of more than 4,000 px was taken for one that the chart had torn, and a straight one of half the picture's width too, and both were left out: zoomed in on, a wheel was its hub alone. Until Sat 26 Dec 2026)
test('a line of Draw is whole wherever it goes through the window, however far out of it its ends lie: in all four charts, below 16 times as past it, by the rim and far inside', () => {
  const ink = createDrawInk(), R = rnd(5), modes = new Set();
  let looked = 0, long = 0;
  for (const chart of CHARTS) for (const place of PLACES[chart].slice(0, 3)) for (const z of [3, 8, 15.9, 16.5, 60, 140, 5000, 1e7]) {
    const { plain, deep, at, mode } = windowAt(chart, place, z), G = z > 16 ? deep : plain, C = carrier({ hypGeom: () => G }, 'H');
    if (z > 16) modes.add(mode);
    for (let i = 0; i < 8; i++) {
      // (a spoke: a straight line through a place of the window, with its ends a twentieth to three quarters of a unit from there, or below 16 times to two units)
      const [, p, q] = threeIn(G, R), d = dist(p, q), on = (s) => p.map((v, k) => v * Math.cosh(s) + ((q[k] - Math.cosh(d) * v) / Math.sinh(d)) * Math.sinh(s)), [from, to] = [-1, 1].map((k) => k * (0.05 + (z > 16 ? 0.7 : 2) * R())), laid = [];
      ink.begin({ C, kind: 'H', peirce: null, W, H, arcs: true }, 0.002, 0.8, { group: () => ({ cap: (...c) => { laid.push(c); }, line() {}, tri() {} }), flush() {} });
      ink.line(I3, 300, Float64Array.from([...on(from), ...on(to)]), 0.002, '#fff', 1, 1, false, 1);
      const [a, b] = [from, to].map((s) => projectInto(G, on(s), [0, 0, 0])), dashes = []; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 4000) long++;
      // (and the way of a cannon's ball, which is dashed, is not cut into dashes over a thousand windows)
      ink.begin({ C, kind: 'H', peirce: null, W, H, arcs: true }, 0.002, 0.8, { group: () => ({ cap: (...c) => { dashes.push(c); }, line() {}, tri() {} }), flush() {} });
      ink.dashes(3, 5); ink.line(I3, 300, Float64Array.from([...on(from), ...on(to)]), 0, '#fff', 0.7, 1, false, 1, 1.25); ink.dashes(0, 0);
      assert.ok(dashes.length < 1000, `${at}: a dashed line ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(0)} px long is laid as ${dashes.length} dashes`);
      for (let k = -40; k <= 40; k++) {
        const [x, y] = projectInto(G, on((k * 25) / scaleAt(G, p)), [0, 0, 0]); if ((k * 25) / scaleAt(G, p) < from || (k * 25) / scaleAt(G, p) > to || !(x > 0 && y > 0 && x < W && y < H)) continue;
        const off = Math.min(...laid.map(([x0, y0, x1, y1]) => { const ux = x1 - x0, uy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * ux + (y - y0) * uy) / Math.max(1e-9, ux * ux + uy * uy))); return Math.hypot(x - x0 - t * ux, y - y0 - t * uy); }));
        looked++; assert.ok(off < 1, `${at}: a line ${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(0)} px long has no ink at ${x.toFixed(0)}, ${y.toFixed(0)}: ${laid.length} stretches are laid, the nearest ${off.toFixed(1)} px from there`);
      }
    }
  }
  assert.deepEqual([...modes].sort(), [1, 2, 3, 4]);
  assert.ok(looked > 3000 && long > 100, `${looked} places of lines, ${long} of the lines longer than 4000 px`);
});
