// cusp-discs.test.js — what fills a cusp in the prints that are laid tile by tile (the Quotient, the Pants): one disc for all the tiles round it, in the strips that run up it (src/chain-gl-cusps.js, src/tile-sheet.js).
// His note of Mon 14 Dec 2026, 22:45, of 222∞ in the Pebbles: "around the infinity point there are two black circles, um, which look weird". The Quotient had them too, until Mon 28 Dec: the arms of its tiles were laid as far as 3.6 from the
// middle of the picture, and past that the ground was bare. Asked here in plain Node, by the program's own text (test/_glsl-card.js), on every chart: that a place up a cusp has the ink of the piece it lies in, and that the
// tiles' sheets go as far as the disc begins. What the page itself shows, print by print, is asked in the browser ("the cusps, in every print").
import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, apply, det, fromOrigin, inv, mdot, mul, rot, toOrigin } from '../src/hyp.js';
import { makeModel, parseSignature } from '../src/model.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { turnsUp } from '../src/hyp-pieces.js';
import { sheetOf } from '../src/tile-sheet.js';
import { drawTileDiscs, eachCuspEnd, turnOf } from '../src/chain-gl-cusps.js';
import { CUSP_FILL_FS, CUSP_FILL_VS } from '../src/chain-gl-shaders.js';
import { chartGeom, project, unproject, scaleAt } from '../src/chart.js';
import { deepProjectInto, deepUnproject, enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { lightIn, parseHexRgb } from '../src/gl-math.js';
import { shader } from './_glsl-card.js';
import { chartUniforms, listener } from './_weave-card.js';

const typed = (sig) => makeModel(parseSignature(sig)), rnd = (seed) => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const layersOf = (print, name, sigs) => sigs.map((sig) => [`the ${name} of ${sig}`, sig, print]);
const LAYERS = [
  ...layersOf(subtilingOf, 'Quotient', ['23∞', '222∞', '∞∞∞', '2∞∞', '*23∞', '*∞∞∞', '3*∞', 'o∞', '22*∞', '∞2×', '*2∞3∞', 'ff∞']),
  ...layersOf((m) => pantsOf(m, 'own'), 'Pants', ['23∞', '222∞', '∞∞∞', 'o∞', '22*∞', '*2∞3∞']), ...layersOf((m) => pantsOf(m, 'cross'), 'Pants, cut across,', ['22∞∞', 'o∞∞']),
];

/** A layer: its entries, their sheets, and the sheet of the tile beside one. */
function layerOf(sig, print) {
  const m = typed(sig), collar = print(m), back = collar.byPar | 0, sheets = Array.from(collar, (e) => (e && e.length ? sheetOf(e) : null));
  const besides = (k) => (back ? (k + back) % (2 * back) : k), beside = (sheet) => sheets[besides(sheets.indexOf(sheet))] || sheet;
  // (every cusp that a kind of tile runs into: `fills` are the pieces of the tile and `across` those of the one beside it, as the entry has them, seven deep)
  const pieces = (k) => collar[k].filter((s) => s.look === 'fill');
  const cusps = sheets.flatMap((sheet, k) => (sheet ? sheet.cusps.map((c, i) => ({ sheet, ...c, turn: turnOf(sheet, beside(sheet), i), fills: pieces(k), across: collar[besides(k)]?.length ? pieces(besides(k)) : pieces(k) })) : []));
  return { m, collar, back, sheets, beside, cusps };
}
const inkAt = (turn, at) => turn.strips.find((s) => at < s.to).ink.hex;
/** The place that lies so far along the horocycles of a cusp, in turns, and as far up it as `long` says: what turnsUp takes back. */
function placeAt({ X, along }, at, long) {
  // (Y: the other null vector of the plane that `along` stands on, with <X, Y> = -1)
  const n = mdot(ORIGIN, along), v = ORIGIN.map((x, k) => x - n * along[k]), w = -mdot(v, X), y0 = v.map((x) => x / w), half = mdot(y0, y0) / 2, up = (1 + (long * at) ** 2) / (2 * long);
  return X.map((x, k) => long * (y0[k] + half * x) + up * x + long * at * along[k]);
}
/** Is the place in a convex piece, by its corners on Klein's chart? */
const holds = (corners, p) => { const P = corners.map((q) => [q[0] / q[2], q[1] / q[2]]), turns = P.map(([x, y], i) => { const [u, v] = P[(i + 1) % P.length]; return (u - x) * (p[1] / p[2] - y) - (v - y) * (p[0] / p[2] - x); }); return turns.every((t) => t >= 0) || turns.every((t) => t <= 0); };

test('a turn of a cusp is told whole: strips side by side from its beginning to its end, in the inks of the pieces that run up it', () => {
  for (const [name, sig, print] of LAYERS) {
    const { cusps } = layerOf(sig, print);
    assert.ok(cusps.length > 0, `${name} has a cusp`);
    for (const c of cusps) {
      const { strips } = c.turn, ends = strips.map((s) => s.to);
      assert.ok(strips.length <= 12 && ends[ends.length - 1] === 1 && ends.every((to, k) => to > (k ? ends[k - 1] : 0) + 1e-6), `${name}: ${ends}`);
      for (let k = 0; k < 40; k++) {
        const at = (k + 0.5) / 80, p = placeAt(c, at, 0.05), own = c.fills.filter((s) => holds(s, p)), other = c.across.filter((s) => holds(s, p));
        assert.deepEqual([own.length, other.length], [1, 1], `${name}: so many pieces up the cusp at ${at}`);
        assert.equal(inkAt(c.turn, at), own[0].color, `${name}: the ink at ${at} of the turn`);
        assert.equal(inkAt(c.turn, 1 - at), other[0].flipColor, `${name}: that of the tile beside it, its mirror image`);
      }
    }
  }
});

test('the sheets of the tiles go a little way into the disc of a cusp and end there: between the two no ground is bare', () => {
  for (const [name, sig, print] of LAYERS) for (const c of layerOf(sig, print).cusps) for (let k = 0; k < 40; k++) {
    const has = (long) => c.sheet.pieces.filter((piece) => holds(piece.rim.map((e) => e.from), placeAt(c, (k + 0.5) / 80, long))).length;
    assert.deepEqual([has(0.8), has(0.5), has(0.47), has(0.4)], [1, 1, 1, 0], `${name}: pieces over a place ${(k + 0.5) / 80} of a turn along, by how far up it is`);
  }
});

const W = 900, H = 700;
/** A picture with the geometry G as the painter is handed it. */
const frameOf = (G, model, collar) => ({
  G, W, H, fboDpr: 2, chartRpx: G.Rpx, sceneR: 0, collar, model, useCull: true, isEuclid: false, noLines: false, sharpLinear: true, edgeRgb: [0.07, 0.09, 0.09], zWmax: 1, ribbon: 0.075,
  isDisc: G.chart === 'disc' && !G.deep, isUhp: G.chart === 'uhp', isBand: G.chart === 'band', isKlein: G.chart === 'klein',
});
/** The discs that the painter lays over one copy of a sheet, each { u, inst }: what the program is told of it. */
function discsOf(frame, sheet, T, beside) {
  const { u, gl: said, names } = listener(), laid = [], rows = (v, n) => Array.from({ length: v.length / n }, (_, i) => [...v.slice(n * i, n * i + n)]); let held = null;
  const tell = (n) => { for (let i = 0; i < n; i++) laid.push({ u: { ...u, uStrip: rows(u.uStrip, 4), uSeam: rows(u.uSeam, 4), uSeamLaw: rows(u.uSeamLaw, 3) }, inst: { aNorm: [...held.slice(16 * i, 16 * i + 4)], aCol: [...held.slice(16 * i + 4, 16 * i + 8)], aMeta: [...held.slice(16 * i + 8, 16 * i + 12)], aTint: [...held.slice(16 * i + 12, 16 * i + 16)] } }); };
  const gl = new Proxy(said, { get: (t, k) => (k === 'bufferSubData' ? (_w, _o, v) => { held = Float32Array.from(v); } : k === 'drawArraysInstanced' ? (_m, _f, _c, n) => tell(n) : t[k]) });
  drawTileDiscs({ gl, cuspFillP: { prog: 1, u: names }, cuspBuf: new Float32Array(16 * 64), ensureCuspCap() {}, setChartUniforms: chartUniforms(gl), ribbonWmax: (look, z) => (look.wmax || 11) * z }, frame, (visit) => visit(sheet, T), beside);
  return laid;
}
const VS = shader(CUSP_FILL_VS), FS = shader(CUSP_FILL_FS);
/** What one of them has at a pixel: [r, g, b, how much of it], or null. */
function shown({ u, inst }, G, x, y) {
  VS.set(u); FS.set(u);
  const { vNorm, vTurn, vFoot, vTint } = VS.run({ ...inst, aCorner: [-1, -1] }), vUv = G.chart === 'uhp' ? [(x - G.cx) / G.S, (G.y0 - y) / G.S] : [(x - G.cx) / G.Rpx, (G.cy - y) / G.Rpx];
  return FS.run({ vNorm, vTurn, vFoot, vTint, vUv, vCssPos: [x, y] })?.o ?? null;
}

const CHARTS = [['disc', 1], ['klein', 1], ['uhp', 1], ['band', 1], ['equi', 1], ['log', 1], ['area', 1], ['soft', 1], ['disc', 6], ['band', 5], ['disc', 40], ['klein', 40], ['uhp', 40], ['band', 40]];
test('a pixel up a cusp has the ink of the piece that it lies in, on every chart and past 16 times, of a mirror image too', () => {
  const R = rnd(5), asked = new Map(CHARTS.map((c) => [c, 0]));
  for (const [name, sig, print] of LAYERS) {
    const { m, collar, back, beside, cusps } = layerOf(sig, print);
    for (const view of CHARTS) {
      const [chart, zoom] = view, plain = chartGeom(chart, W, H, 0.3, zoom), deep = zoom > 16 ? enterDeepFromChart(plain, W, H, Math.log(zoom)).deep : null, G = deep ? chartGeom(chart, W, H, 0.3, zoom, W, 0, 0, deep) : plain;
      const onto = (p) => (deep ? deepProjectInto(deep, W, H, p, [0, 0, 0]) : project(G, p)), from = (x, y) => (deep ? deepUnproject(deep, W, H, x, y) : unproject(G, x, y))?.p;
      // (a tile stands so that a place up its cusp comes to the window's middle: there the strips are some px wide)
      const c = cusps[Math.floor(R() * cusps.length)], flip = R() < 0.5 ? [1, 0, 0, 0, -1, 0, 0, 0, 1] : [1, 0, 0, 0, 1, 0, 0, 0, 1], middle = from(W * (0.35 + 0.3 * R()), H * (0.35 + 0.3 * R()));
      const at0 = 0.5 * R(), long0 = 0.05 + 0.4 * R(), T = mul(fromOrigin(middle), mul(rot(6.28 * R()), mul(flip, toOrigin(placeAt(c, at0, long0))))), near = Math.min(1, 5 / zoom);
      const laid = discsOf(frameOf(G, m, collar), c.sheet, T, beside), said = `${name}, ${chart} at ${zoom} times`, own = laid.find((d) => { const [x, y] = onto(middle), s = shown(d, G, x, y); return s && s[3] > 0.99; });
      assert.ok(own, `${said}: a disc over the place up the cusp`);
      for (let k = 0; k < 40; k++) {
        // (places round that one, no farther than the window goes)
        const at = (at0 + near * (R() - 0.5) + 1) % 1, long = Math.min(0.48, long0 * Math.exp(2 * near * (R() - 0.7))), p = apply(T, placeAt(c, at, long)), [x, y] = onto(p), px = scaleAt(G, p) * long;
        if (!(px > 3) || !(x > 0 && x < W && y > 0 && y < H)) continue;
        // (a mirror image has the turn the other way round, but where front and back have a tone each: there the image is of the other kind. A place on a line or on an edge is let go)
        const there = !back && det(T) < 0 ? 1 - at : at, { strips, lines } = c.turn, off = Math.min(...[0, 1, ...strips.map((s) => s.to), ...lines.map((l) => l.at)].map((e) => Math.abs(there - e)));
        if (off * px < 2.2 || Math.abs(turnsUp(apply(inv(T), from(x, y)), c).long - long) > 0.01) continue;
        asked.set(view, asked.get(view) + 1);
        const got = shown(own, G, x, y), want = parseHexRgb(inkAt(c.turn, there)).map(lightIn);
        assert.ok(got && got.slice(0, 3).every((v, i) => Math.abs(v / got[3] - want[i]) < 0.01), `${said}, ${x.toFixed(0)}, ${y.toFixed(0)}, ${there.toFixed(3)} of the turn, ${px.toFixed(1)} px long: ${got?.map((v) => v.toFixed(3))}, for ${want.map((v) => v.toFixed(3))}`);
      }
    }
  }
  for (const [[chart, zoom], n] of asked) assert.ok(n > 25, `${chart} at ${zoom}: ${n} places asked`);
});

// (The first pictures of a visit are the 2D painter's, until the programs are there: it lays the arms of the tiles themselves, and past the last of them that colour)
test('the strips up a cusp end in one colour, and the 2D painter is told the same one, for each cusp once', () => {
  const G = chartGeom('disc', W, H, 0, 1), turned = [1, 0, 0, 0, -1, 0, 0, 0, 1];
  for (const [name, sig, print] of LAYERS) {
    const { m, collar, beside, cusps } = layerOf(sig, print);
    for (const c of cusps.slice(0, 4)) for (const flip of [[1, 0, 0, 0, 1, 0, 0, 0, 1], turned]) {
      // (the picture's middle is three up the cusp, and the place asked a few px from the cusp's own point)
      const T = mul(rot(0.7), mul(flip, toOrigin(placeAt(c, 0.2, 0.05)))), X = apply(T, c.X), k = (G.Rpx - 5) / Math.hypot(X[0], X[1]), [x, y] = [G.cx + k * X[0], G.cy - k * X[1]];
      const own = discsOf({ ...frameOf(G, m, collar), sharpLinear: false }, c.sheet, T, beside).map((d) => shown(d, G, x, y)).find((s) => s && s[3] > 0.99), copies = Array.from(collar, () => []), told = [];
      copies[Array.from(collar, (e) => (e && e.length ? sheetOf(e) : null)).indexOf(c.sheet)].push({ T }, { T });
      eachCuspEnd(collar, copies, [0.07, 0.09, 0.09], (at, rgb) => { if (Math.hypot(...at.map((v, i) => v - X[i])) < 1e-6 * X[2]) told.push(rgb); });
      assert.equal(told.length, 1, `${name}: told ${told.length} times`);
      assert.ok(own && own.slice(0, 3).every((v, i) => Math.abs(v - told[0][i]) < 0.02), `${name}: ${own?.map((v) => v.toFixed(3))} on the card, ${told[0].map((v) => v.toFixed(3))} on the canvas`);
    }
  }
});
