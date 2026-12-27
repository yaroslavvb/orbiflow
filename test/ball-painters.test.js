// The painters of Riemann's sphere over a flat surface, each by its own words with a card's 24 bits, against whole numbers with 190 places (test/_ball-truth.js): which place of the piece a pixel shows, at rest and in the
// moments of an exposure, from 1 to ten thousand million times. Until Sun 27 Dec 2026 they were half a pixel off at ten thousand times, fifty at a million, and lost from ten million on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shader } from './_glsl-card.js';
import { big, num, placeBig, stepsBig, spotBig, offBy, standing, angleFor } from './_ball-truth.js';
import { ballOf, packNear, poseAt, turnPx, fromAnchor } from '../src/ball-near.js';
import { planeWay } from '../src/e-chart-motion.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { DOMAIN_E_FS } from '../src/domain-gl-shaders.js';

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
  const N = ballOf(v), V = poseAt(Vi, N, dom);
  return { N, V, u: { ...packNear(N), uSize: [v.W, v.H], uInvPxScale: [1 / DPR, 1 / DPR], uCenter: [v.cx, v.cy], uRpx: v.Rpx, uDpr: DPR, uScaleE: 200, uEuclidChart: 2, uEuclidParam: [v.stereoR, 0, 0, 0], uVi0: [V[0], V[1], V[2], 0], uVi1: [V[3], V[4], V[5], 0], uInv: dom.inv, uInvLat: dom.inv, uE1: dom.e1, uE2: dom.e2 } };
}
/** Pictures whose cells are 60 px wide, and as wide as the picture is high: infinity in sight and hidden behind the ball. */
const views = (Z) => [[60, 1], [60, -1], [1082, 1], [400, -1]].map(([px, side]) => [px, side, angleFor(S.area, S.stereoR, Z, px)]).filter((x) => x[2] !== null).map(([, side, d]) => standing({ Z, d, side, stereoR: S.stereoR }));

/** Each: (view) => (pixel) => the place of the cell that it shows, or null. */
const PAINTERS = {
  'the folding painter': (() => { const p = tapped(DOMAIN_E_FS, 'vec2 latFolded = lat - floor(lat + 0.5);', 'vec4(latFolded, 0.0, 0.0)'); return (v) => { p.set({ ...told(v).u, uBakeTex: none, uFarTex: none, uBakeScaleRatio: 0.3, uBakeSize: 2048 }); return (px) => p.run(px.at)?.dbg; }; })(),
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

test('no shader works the ball out for itself any more', () => {
  const src = new URL('../src/', import.meta.url), WAIT = ['chain-gl-shaders.js', 'waves-gl.js', 'clocks-ball-gl.js', 'draw-tile-gl.js', 'fluid-shaders-common.js', 'fluid-shaders-display-e.js', 'fluid-shaders-chart-shut.js', 'fluid-shock-shaders.js'];
  const has = fs.readdirSync(src).filter((f) => f.endsWith('.js') && /uniform mat3 uRiemannT;|riemannDenom\(/.test(fs.readFileSync(new URL(f, src), 'utf8')));
  assert.deepEqual(has.sort(), WAIT.sort(), 'those that are still to go over');
});
