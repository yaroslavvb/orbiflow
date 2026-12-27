// The painters of Riemann's sphere over a flat surface, each by its own words with a card's 24 bits, against whole numbers with 190 places (test/_ball-truth.js): which place of the piece a pixel shows, at rest and in the
// moments of an exposure, from 1 to ten thousand million times. Until Sun 27 Dec 2026 they were half a pixel off at ten thousand times, fifty at a million, and lost from ten million on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shader } from './_glsl-card.js';
import { big, num, placeBig, stepsBig, spotBig, offBy, standing, angleFor } from './_ball-truth.js';
import { ballOf, packNear, poseAt, placeAt, screenAt, turnPx, fromAnchor } from '../src/ball-near.js';
import { eLog } from '../src/vendor/motion/motion-60hz.js';
import { planeWay, echartOf, chartWay, chartSlides, zoomGrowth, WAY_PARTS } from '../src/e-chart-motion.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { DOMAIN_E_FS } from '../src/domain-gl-shaders.js';
import { FLOW_ECHART_FS } from '../src/chain-gl-shaders.js';
import { FS_E, BLUR_E } from '../src/waves-gl.js';

const DPR = 2, ZOOMS = [1, 8, 100, 1e4, 1e6, 1e8, 1e10], none = () => [0, 0, 0, 0];
/** A flat surface as the painters have it: its piece, the picture's plane to the piece's, and how large its cells are drawn. */
function surface(sig) {
  const m = makeModel(sig), dom = baseFluidDomain(m), det = m.euclid ? modelOfEuclid(m.st).det : 0;
  return { m, dom, Vi: [...picToDomMatrix(m, dom).Vi].slice(0, 6), stereoR: 2.1 / Math.max(0.25, Math.min(1, det > 4.01 ? 2 / Math.sqrt(det) : 1)), area: Math.abs(dom.e1[0] * dom.e2[1] - dom.e1[1] * dom.e2[0]) };
}
const S = surface('442');
/** The middle of the device pixel (i, j), counted from the left and from the top. */
const pixelAt = (v, i, j) => ({ x: (i + 0.5) / DPR, y: (j + 0.5) / DPR, at: { gl_FragCoord: [i + 0.5, v.H * DPR - j - 0.5, 0, 1] } });
const pixels = (v, n = 5, m = 4) => Array.from({ length: n * m }, (_, k) => pixelAt(v, Math.round((((k % n) + 0.7) / n) * v.W * DPR), Math.round((((k / n | 0) + 0.6) / m) * v.H * DPR)));
/** A painter's text that hands out one number of its own as well: after the words `after`, dbg is `what`. */
function tapped(text, after, what) { assert.ok(text.includes(after), after); return shader(text.replace(after, `${after} dbg = ${what};`).replace('out vec4 o;', 'out vec4 o;\nout vec4 dbg;')); }
/** What every one of them is told: the record, and the piece's frame at the anchor. */
function told(v, { dom, Vi } = S) {
  const N = ballOf(v), V = poseAt(Vi, N.w0, dom);
  return { N, V, u: { ...packNear(N), uSize: [v.W, v.H], uInvPxScale: [1 / DPR, 1 / DPR], uCenter: [v.cx, v.cy], uRpx: v.Rpx, uDpr: DPR, uScaleE: 200, uEuclidChart: 2, uEuclidParam: [v.stereoR, 0, 0, 0], uVi0: [V[0], V[1], V[2], 0], uVi1: [V[3], V[4], V[5], 0], uInv: dom.inv, uInvLat: dom.inv, uE1: dom.e1, uE2: dom.e2 } };
}
/** Pictures whose cells are 60 px wide, and as wide as the picture is high: infinity in sight and hidden behind the ball. */
const views = (Z) => [[60, 1], [60, -1], [1082, 1], [400, -1]].map(([px, side]) => [px, side, angleFor(S.area, S.stereoR, Z, px)]).filter((x) => x[2] !== null).map(([, side, d]) => standing({ Z, d, side, stereoR: S.stereoR }));

/** Each: (view) => (pixel) => the place of the cell that it shows, or null. */
const PAINTERS = {
  'the folding painter': (() => { const p = tapped(DOMAIN_E_FS, 'vec2 latFolded = lat - floor(lat + 0.5);', 'vec4(latFolded, 0.0, 0.0)'); return (v) => { p.set({ ...told(v).u, uBakeTex: none, uFarTex: none, uBakeScaleRatio: 0.3, uBakeSize: 2048 }); return (px) => p.run(px.at)?.dbg; }; })(),
  'the Ripples': (() => { const p = tapped(FS_E, 'vec3 x = vec3(uv.x * uE1 + uv.y * uE2, 1.0);', 'vec4(uv, 0.0, 0.0)'); return (v) => { p.set({ ...told(v).u, uCount: 0, uRing: [1, 0.1, 3, 0.5], uLook: [3, 0, 1, 0] }); return (px) => p.run(px.at)?.dbg; }; })(),
};
for (const [name, of] of Object.entries(PAINTERS)) test(`${name}: every pixel shows the place that is there, from 1 to ten thousand million times`, () => {
  for (const Z of ZOOMS) {
    let most = 0, n = 0;
    for (const v of views(Z)) { const at = of(v); for (const p of pixels(v)) { const uv = at(p), o = uv && offBy(v, S.Vi, S.dom, p.x, p.y, uv); if (o && o.cell > 6) { most = Math.max(most, o.px * DPR); n++; } } }
    assert.ok(n >= 20 && most < (Z > 1e8 ? 0.01 : 0.003), `${name} at ${Z}: ${most} device px off over ${n} pixels`);
  }
});

const turnOf = (v, px) => [0.55 * px, 0.8 * px, 0.2 * px].map((c) => c / v.Rpx);
test('the marks over another canvas are exposed in their own pass, over the way that a place really came: by a turn of the ball, a zoom and the plane\'s own turn', () => {
  const p = tapped(DOMAIN_E_FS, 'way = vec2(dot(uVi0.xy, gone), dot(uVi1.xy, gone));', 'vec4(gone, 0.0, 0.0)');
  for (const Z of ZOOMS) for (const v of views(Z).slice(2)) {
    const { N, u } = told(v), turn = turnOf(v, 24), at0 = [700.25, 420.75], X = { k: 0.01 }, P = [0, 1].map((i) => num(placeBig(v, 940.5, 620.25).w[i])), rot = planeWay(X, 1), slid = planeWay(X, 1, [N.w0[0] - P[0], N.w0[1] - P[1]]);   // (the plane goes round the place P of the picture)
    for (const [what, set, was] of [
      ['a turn', { uBallTurn: turnPx(turn, 1, v.Rpx) }, (x, y) => { const s = spotBig(v, x, y, turn, 1); return placeBig(v, s.x, s.y)?.w; }],
      ['a zoom', { uGrown: 0.12, uPivot: fromAnchor(N, ...at0) }, (x, y) => placeBig(v, x + 0.12 * (x - at0[0]), y + 0.12 * (y - at0[1]))?.w],
      ['the plane\'s turn', { uSlid: slid }, (x, y) => { const w = placeBig(v, x, y).w, d = [num(w[0] - big(P[0])), num(w[1] - big(P[1]))]; return [w[0] + big(rot[0] * d[0] - rot[1] * d[1]), w[1] + big(rot[1] * d[0] + rot[0] * d[1])]; }],
    ]) {
      p.set({ ...u, uBakeTex: none, uFarTex: none, uMarkP: 1, uMarkPt: Array.from({ length: 16 }, () => [0, 0, 2, 0.1]), uMarkTo: Array.from({ length: 16 }, () => [1, 0]), uMarkInk: Array.from({ length: 5 }, () => [1, 1, 1, 1]), uMarkPen: [0.02, 1.5, 0.1, 0.5], uOpen: 1, uBallTurn: [0, 0, 0], uSlid: [0, 0, 0, 0], uGrown: 0, uPivot: [0, 0], ...set });
      let most = 0, n = 0;
      for (const { x, y, at } of pixels(v)) { const here = placeBig(v, x, y), then = here && was(x, y), J = then && stepsBig(v, x, y), got = J && p.run(at)?.dbg; if (!got) continue; most = Math.max(most, (DPR * Math.hypot(got[0] - num(then[0] - here.w[0]), got[1] - num(then[1] - here.w[1]))) / Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2]))); n++; }
      assert.ok(n > 4 && most < (Z > 1e8 ? 0.02 : 0.004), `${what} at ${Z}: ${most} device px off over ${n} pixels`);
    }
  }
});

// ---- the shutters: where on the picture, as it is now, each moment of an exposure is read
const grey = [0.5, 0.5, 0.5, 1], fours = (a, n) => Array.from({ length: n }, (_, i) => Array.from(a.slice(4 * i, 4 * i + 4)));
/** Each: (view, the motion { turn (the ball's, in the step), log and about (a zoom's), X (the plane's own, a step of 1 s) }, how many moments) => (pixel) => [{ x, y, t }]. */
const SHUTTERS = {
  'of the prints that are read from an atlas': (() => {
    const sh = shader(FLOW_ECHART_FS), out = (e) => { const det = S.Vi[0] * S.Vi[4] - S.Vi[1] * S.Vi[3]; return [(S.Vi[4] * e[0] - S.Vi[1] * e[1]) / det, (-S.Vi[3] * e[0] + S.Vi[0] * e[1]) / det]; }, a = out(S.dom.e1), b = out(S.dom.e2), d = a[0] * b[1] - a[1] * b[0];
    return (v, { turn = null, log = 0, about = [0, 0], X = null, copies = false }, n) => {
      const N = ballOf(v), e = echartOf(v, 1), angle = turn ? Math.hypot(...turn) : 0, om = turn ? { wx: turn[0], wy: turn[1], wz: turn[2], radPerSec: angle } : null, way = chartWay(e, X, om, 0, 1), slides = chartSlides(e, X, 0, 1); let at = [];
      sh.set({ ...packNear(N), uSrc: (uv) => { at.push(uv); return grey; }, uSrcLinear: 1, uDstLinear: 1, uCssSize: [v.W, v.H], uDstInv: [1 / (v.W * DPR), 1 / (v.H * DPR)], uTaps: n, uTapPhase: 0.5, uDpr: DPR, uRect: [N.at[0], v.H - N.at[1], 1, 2], uZoomPivot: fromAnchor(N, ...about), uZoomSpan: [0, log / n], uGrown: Array.from(zoomGrowth(0, log)), uGrownAll: Math.expm1(log),
        uWay: Array.from({ length: WAY_PARTS }, (_, i) => fours(way.slice(16 * i, 16 * i + 16), 4)), uSlides: slides ? 1 : 0, uSlid: fours(slides || new Float32Array(20), WAY_PARTS), uLatMode: copies ? [2, ...placeAt(N, v.W / 2, v.H / 2).w, 0] : [0, 0, 0, 0], uLatE: [...a, ...b], uLatInv: [b[1] / d, -b[0] / d, -a[1] / d, a[0] / d] });
      return (p) => { at = []; sh.run(p.at); return at.length < n ? [] : at.slice(-n).map((uv, j) => ({ x: uv[0] * v.W, y: (1 - uv[1]) * v.H, t: (j + 0.5) / n })); };
    };
  })(),
  'of the Ripples': (() => {
    const sh = shader(BLUR_E);
    return (v, { turn = null, log = 0, about = [0, 0], X = null }, n) => {
      const N = ballOf(v), taps = Math.min(16, n), way = X && planeWay(X, 1, N.w0); let at = [];
      sh.set({ ...told(v).u, uShutTex: (uv) => { at.push(uv); return grey; }, uOpen: 1, uTaps: taps, uGrown: log, uPivot: about, uBallTurn: turn ? turnPx(turn, 1, v.Rpx) : [0, 0, 0], uPrevVi0: way ? [1 + way[0], -way[1], way[2], 0] : [1, 0, 0, 0], uPrevVi1: way ? [way[1], 1 + way[0], way[3], 0] : [0, 1, 0, 0] });
      return (p) => { at = []; sh.run(p.at); return at.slice(1).map((uv, j) => ({ x: uv[0] * v.W, y: (1 - uv[1]) * v.H, t: (j + 0.5) / taps })); };
    };
  })(),
};
const inside = (v, { x, y }) => x >= 1 && y >= 1 && x <= v.W - 1 && y <= v.H - 1;
/** How far off, device px, the moments of a shutter are at the worst, over the pixels of a view; truth: where they are to be, or null. */
function apart(v, at, truth) { let most = 0, n = 0; for (const p of pixels(v)) { if (!placeBig(v, p.x, p.y)) continue; for (const g of at(p)) { const t = truth(p, g.t); if (!t || !inside(v, t)) continue; most = Math.max(most, DPR * Math.hypot(g.x - t.x, g.y - t.y)); n++; } } return { most, n }; }
for (const [name, of] of Object.entries(SHUTTERS)) test(`the shutter ${name}: every moment is read where its spot stands now, by a turn of the ball and by a zoom, from 1 to ten thousand million times`, () => {
  const about = [1100.25, 420.5], far = (Z) => (Z > 1e8 ? 0.02 : 0.006);
  for (const Z of ZOOMS) for (const v of views(Z).slice(2)) {
    for (const [px, n] of [[24, 6], [130, 24]]) { const turn = turnOf(v, px), { most, n: seen } = apart(v, of(v, { turn }, n), ({ x, y }, t) => spotBig(v, x, y, turn, t)); assert.ok(seen > 20 && most < far(Z), `a turn by ${px} px at ${Z}: ${most} device px off over ${seen} moments`); }
    for (const log of [0.113, -0.113]) { const { most, n: seen } = apart(v, of(v, { log, about }, 12), ({ x, y }, t) => { const g = Math.exp(log * t); return { x: about[0] + (x - about[0]) * g, y: about[1] + (y - about[1]) * g }; }); assert.ok(seen > 20 && most < far(Z), `a zoom by ${log} at ${Z}: ${most} device px off over ${seen} moments`); }
  }
});

test('Play that turns the plane about a place of the picture, in the shutters that take it, and the copy that a moment off the picture is read from', () => {
  const of = SHUTTERS['of the prints that are read from an atlas'];
  for (const Z of ZOOMS.slice(1)) {
    const v = views(Z)[2], N = ballOf(v), P = placeAt(N, 640.5, 700.25), angle = 0.02, c = -2 * Math.sin(angle / 2) ** 2, s = Math.sin(angle), at = [N.w0[0] + P.w[0], N.w0[1] + P.w[1]];
    // (a motion of the plane that leaves P where it is: w -> P + e^(i angle) (w - P))
    const X = eLog([1 + c, s, -(c * at[0] - s * at[1]), -(c * at[1] + s * at[0])], 1), goes = ({ x, y }, t) => { const q = placeAt(N, x, y), d = [q.w[0] - P.w[0], q.w[1] - P.w[1]], a = angle * t, k = -2 * Math.sin(a / 2) ** 2, l = Math.sin(a); return screenAt(N, [q.w[0] + k * d[0] - l * d[1], q.w[1] + k * d[1] + l * d[0]]); };
    // (the Ripples' goes along the chord of that turn, as it always did)
    for (const [name, most] of [['of the prints that are read from an atlas', 0.01], ['of the Ripples', 0.2]]) { const go = apart(v, SHUTTERS[name](v, { X }, 8), goes); assert.ok(go.n > 20 && go.most < most, `the plane's turn at ${Z}, ${name}: ${go.most} over ${go.n}`); }
    const w = views(Z)[0], turn = turnOf(w, 260), read = of(w, { turn, copies: true }, 6); let most = 0, n = 0;
    for (const p of pixels(w, 9, 7)) { if (!placeBig(w, p.x, p.y)) continue; for (const g of read(p)) { const t = spotBig(w, p.x, p.y, turn, g.t); if (inside(w, t) || !inside(w, g)) continue; const T = placeBig(w, t.x, t.y); if (!T) continue; const V = S.Vi, u = [V[0] * num(T.w[0]) + V[1] * num(T.w[1]) + V[2], V[3] * num(T.w[0]) + V[4] * num(T.w[1]) + V[5]], i = S.dom.inv, o = offBy(w, V, S.dom, g.x, g.y, [i[0] * u[0] + i[1] * u[1], i[2] * u[0] + i[3] * u[1]]); if (!o || !(o.cell > 6)) continue; most = Math.max(most, o.px * DPR); n++; } }
    assert.ok(n > 10 && most < 0.02, `the copies at ${Z}: ${most} device px off over ${n}`);
  }
});

test('no shader works the ball out for itself any more', () => {
  const src = new URL('../src/', import.meta.url), WAIT = ['clocks-ball-gl.js', 'draw-tile-gl.js', 'fluid-shaders-common.js', 'fluid-shaders-display-e.js', 'fluid-shaders-chart-shut.js', 'fluid-shock-shaders.js'];
  const has = fs.readdirSync(src).filter((f) => f.endsWith('.js') && /uniform mat3 uRiemannT;|riemannDenom\(/.test(fs.readFileSync(new URL(f, src), 'utf8')));
  assert.deepEqual(has.sort(), WAIT.sort(), 'those that are still to go over');
});
