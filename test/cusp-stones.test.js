// cusp-stones.test.js — the stone that the Pebbles have at a cusp, and at a corner at infinity, in the half-plane and on the band, whose pictures go on past the pane on every side and so have a list of what comes in.
// A stone there is a row of strips, one for each turn of the cusp, each from its stretch of the rim nine down the cusp; and past the rim one disc, which the painter lays where the cusp's own point is listed
// (src/chain-gl-cusps.js, drawStoneDiscs; and since Thu 31 Dec 2026 the 2D canvas too: src/disc-paint-2d.js, layCuspDisc, test/first-pictures.test.js). His ask of Thu 24 Dec 2026, 20:11, for a pass over the page; found on Fri 25 Dec, as the crowns' new stones were read:
//   - a point beside the picture was left out, however far its disc came in, and what the strips did not cover was black: the corners of the band on ∞ff, zoomed in;
//   - high up in a cusp nothing was listed at all, and the whole half-plane was black: six up at zoom 1.2, three at zoom 3;
//   - with the strips' own length for its reach such a stone left nothing out: every tile of the walk and every neck was listed on 22∗∞;
//   - and past 16 times, where the picture has a camera of its own, the list was cut to the plain one's window (found on Sat 26 Dec, before it went live): the stone that the whole band of 23∞ stood in was left out from 26 times on;
//   - on 2∞3 and ∗2∞3 two horocycles touch, where two strips have one place, and one of the two was not listed, under any print: the band opened with a sixth of its stones' ground bare.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, featuresOf, standAt, settle } from '../src/model.js';
import { scene, setUhpViewport, setUhpCollarForTiles } from '../src/pattern.js';
import { createSceneHelper } from '../src/page-scene.js';
import { mirrorCorners, sceneByFeature } from '../src/scene-by-feature.js';
import { uhpCollarInfo } from '../src/disc-uhp-collar.js';
import { chartGeom, cornerRadius, project, unproject, viewRadius } from '../src/chart.js';
import { apply, inv, mul, rot, ty, uhpTranslate } from '../src/hyp.js';
import { deepCornerRadius, deepUnproject, deepViewport, deepViewRadius, enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { pick } from '../tools/lib/devices.mjs';

const no = () => false, yes = () => true, noop = () => {};
const typed = (sig) => makeModel(parseSignature(sig));
/** The Pebbles on a surface as far as the scene's builder asks the page, and the pane's part of it: after a picture it tells how far the strands reach. gl: a GL painter draws it, and not the 2D canvas. bare: whoever does lays no disc, and has the strips alone. */
function pebblesOn(sig, chart, { zoom = 1, device = 'laptop', gl = true, far = false, bare = false } = {}) {
  const { width: W, height: H } = pick(device)[0].viewport, m = typed(sig), feats = featuresOf(m), corners = mirrorCorners(m), n = feats.length + corners.length, G = chartGeom(chart, W, H, 0, zoom), told = new WeakMap();
  const disc = { Rpx: () => G.Rpx, radius: () => viewRadius(G), cornerAt: () => cornerRadius(G), chainGL: () => gl, hasChainGL: () => gl, rect: () => ({ width: W, height: H }), cellScale: 1 };
  // (far: past 16 times, by the camera that the pane has there: the walk ends with its window)
  const deep = far ? enterDeepFromChart(G, W, H, Math.log(zoom)).deep : null;
  if (deep) Object.assign(disc, { deep: () => deep, radius: () => deepViewRadius(deep, W, H), cornerAt: () => deepCornerRadius(deep, W, H) });
  const page = {
    view: { m, moves: 0, feats, featAt: new Map(feats.map((x) => [x.key, x])), chartKind: chart, uhpAngle: 0, patZoom: zoom }, print: { kind: 'pebbles', size: [], cornerSize: [], corner: [], theta: feats.map(() => 0) },
    pane: { collar: null }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern', decomposing: false }, hand: { probe: null },
  };
  let sc = null, info = null;
  const helper = createSceneHelper({
    page, ensureGeoFresh: noop, getDisc: () => disc, getFluid: () => ({ hasDomain: no }), getLodGov: () => ({ jsEma: 0, lod: 0, hasDir: false }), getGovernor: () => null, isPaneOn: no, isInLodStill: no, strandy: yes, both: no, fluidy: no,
    marksOn: yes, isFrieze: no, activeEuclidChart: () => null, fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no, figureTheta: () => feats.map(() => 0), figured: no, ensureCommas: noop, layCorners: noop,
    styleOf: () => null, setSceneState: (made) => { sc = made; },
  });
  const collar = page.pane.collar = helper.chainOf();
  if (bare) for (const s of collar.flatMap((got) => Array.from(got || []))) delete s.cuspE;
  const window = deep ? deepViewport(deep, W, H) : chart === 'uhp' ? { W, H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA } : { band: true, upright: !!G.upright, W, H, cx: G.cx, cy: G.cy, S: G.S, cosA: 1, sinA: 0, xHalf: (G.upright ? H : W) / (2 * G.S) };
  const picture = () => {
    setUhpViewport(window);
    try {
      helper.buildSceneForCurrent();
      const byF = Array.from({ length: n }, () => []); for (const c of sc.cones) byF[c.f].push(c);
      setUhpCollarForTiles(sc.tiles, info = uhpCollarInfo({ collar }, sc, byF, n, 0.075, gl, told));
    } finally { setUhpViewport(null); }
    return sc;
  };
  return {
    m, G, W, H, deep, collar, all: (R) => sceneByFeature(scene(m, R, { cache: false, skipSegs: true }), m, feats, page.view.featAt, feats.map(() => null)),
    // (the first picture is walked by an estimate, the ones after it by what the pane has measured)
    first: picture, list() { picture(); picture(); return picture(); }, reach: () => info.maxR,
    atInfinity: [...feats.map((x) => x.order), ...corners].flatMap((order, f) => (order === Infinity ? [f] : [])),
  };
}
/** Stand the picture so that a point of the cusp f lies where `to` says, a place of the rim with its horocycle of length 1. Of the band's two ends the right one is the half-plane's top. */
function stand(P, f, to, along) {
  const X = P.all(4.5).ideal.filter((c) => c.f === f).sort((a, b) => a.X[2] - b.X[2])[0].X, turn = (v) => Math.atan2(v[1], v[0]) - Math.PI / 2;
  const S = [rot(turn(to)), ty(Math.log(to[2])), uhpTranslate(along), ty(-Math.log(X[2])), rot(-turn(X))].reduce(mul);
  standAt(P.m, mul(P.G.chart === 'band' ? mul(rot(-Math.PI / 2), S) : S, P.m.st.view)); settle(P.m);
  return P.G.chart === 'band' ? apply(rot(-Math.PI / 2), to) : to;
}
/** That point beside the half-plane's middle by x0, and its horocycle h high there; and high above it, `up` over its horocycle. */
const beside = (x0, h) => [2 * x0 / h, (x0 * x0 - 1) / h, (x0 * x0 + 1) / h], above = (up) => [0, Math.exp(-up), Math.exp(-up)];
const flat = (p) => [p[0] / p[2], p[1] / p[2]], depthOf = (p, X) => X[2] * p[2] - X[0] * p[0] - X[1] * p[1];
/** What lies on the place p, by the stones of a scene as the painter lays them: their strips' copies, and the discs of the points that are listed. */
function stonesOf({ collar }, sc) {
  const fills = collar.map((e) => (e || []).filter((s) => s.look === 'fill').map((s) => { const poly = s.map(flat), xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]); return { poly, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] }; }));
  const discs = sc.ideal.map((c) => ({ X: c.X, size: Math.max(0, ...(collar[c.f] || []).map((s) => s.cuspE || 0)) })), copies = [...sc.cones, ...sc.rims].filter((c) => fills[c.f]?.length).map((c) => [fills[c.f], inv(c.T)]);
  return (p) => discs.some(({ X, size }) => depthOf(p, X) <= size) || copies.some(([strips, back]) => {
    const [x, y] = flat(apply(back, p));
    return strips.some(({ poly, box }) => { if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) return false; let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < poly[i][0] + ((y - poly[i][1]) * (poly[j][0] - poly[i][0])) / (poly[j][1] - poly[i][1])) on = !on; return on; });
  });
}

test('a stone at a cusp is whole in the half-plane and on the band, wherever beside the picture the cusp\'s own point lies and however high up in it the picture is', () => {
  let seed = 11, asked = 0; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const sig of ['23∞', '*2∞3', '∞ff', '22*∞', 'o*∞']) for (const chart of ['uhp', 'band']) for (const [zoom, device] of [[1, 'laptop'], [1, 'pixel-10'], [1.5, 'laptop'], [3, 'laptop']]) for (let k = 0; k < 6; k++) {
    const P = pebblesOn(sig, chart, { zoom, device }), { G, W, H } = P, f = P.atInfinity[k % P.atInfinity.length], wide = W / (2 * G.S);
    // (four with the point in the picture or beside it, its horocycle from as high as a unit to thirty; two high up, as far as a hand goes in the half-plane, 12)
    const up = k > 3 && 2 + 9 * next(), x0 = (2 * next() - 1) * 1.4 * wide, h = Math.exp(3.4 * next()), X = stand(P, f, up ? above(up) : beside(x0, h), next() - 0.5);
    const size = Math.max(...P.collar[f].map((s) => s.cuspE || 0)), here = up ? null : stonesOf(P, P.all(7)), listed = stonesOf(P, P.list()), bare = [];
    for (let i = 0; i < 13; i++) for (let j = 0; j < 9; j++) {
      const x = ((i + 0.5) * W) / 13, y = ((j + 0.5) * H) / 9, p = unproject(G, x, y)?.p;
      if (!p || project(G, p)[2] < 3 || !(depthOf(p, X) <= size || (here && p[2] < Math.cosh(5.5) && here(p)))) continue;
      asked++; if (!listed(p)) bare.push(`${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
    assert.equal(bare.length, 0, `${sig}, ${chart}, ${W} by ${H} at zoom ${zoom}, ${up ? `${up.toFixed(1)} up in the cusp` : `the cusp's point ${x0.toFixed(2)} beside the middle, its horocycle ${h.toFixed(1)} high`}: ${bare.length} places of a stone are bare (${bare.slice(0, 3).join('; ')})`);
  }
  assert.ok(asked > 15000, `${asked} places of stones asked`);
});

test('past 16 times no stone is left out of the list that the picture stands in, in the half-plane or on the band', () => {
  let seed = 5, asked = 0; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (const sig of ['23∞', '2∞3', '22*∞']) for (const chart of ['uhp', 'band']) for (const zoom of [17, 30, 60]) for (let k = 0; k < 6; k++) {
    const P = pebblesOn(sig, chart, { zoom, far: true }), { deep, W, H } = P;
    // (the view from which it was found, 30 times on the band; and others as far out, by lot)
    standAt(P.m, k ? mul(mul(rot(6.28 * next()), ty(3.2 * next())), P.m.st.view) : [-3.077888, 11.148311, -11.522076, -1.04056, 0.010238, -0.28787, 3.091304, -11.103375, 11.568971]);
    const here = stonesOf(P, P.all(7)), pictures = [stonesOf(P, P.first()), stonesOf(P, P.list())], bare = [0, 0];
    for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) {
      const p = deepUnproject(deep, W, H, ((i + 0.5) * W) / 9, ((j + 0.5) * H) / 7)?.p;
      if (!p || p[2] > Math.cosh(5) || !here(p)) continue;
      asked++; pictures.forEach((listed, n) => { if (!listed(p)) bare[n]++; });
    }
    assert.deepEqual(bare, [0, 0], `${sig}, ${chart}, ${zoom} times, view ${k}: so many of 63 places of a stone are bare in the first picture and in those after it`);
  }
  assert.ok(asked > 1500, `${asked} places of stones asked`);
});

test('a stone at a cusp counts as far as its rim goes, for the disc past it is laid by the card and by the 2D canvas alike, and what is out of the picture is left out', () => {
  for (const [sig, less] of [['23∞', 0.8], ['2∞∞', 0.85], ['22*∞', 0.85], ['333*∞', 0.85], ['o*∞', 0.85]]) {
    const [gl, canvas, strips] = [{}, { gl: false }, { bare: true }].map((how) => { const P = pebblesOn(sig, 'uhp', how), first = P.first().tiles.length, sc = P.list(); return { first, reach: P.reach(), tiles: sc.tiles.length, strips: sc.cones.length + sc.rims.length, up: sc.ideal.length }; });
    // (until Thu 31 Dec 2026 the canvas laid no disc, and was handed what the strips alone ask for: its list was a quarter longer and more, and the great stone of 23∞ was cut off all the same, by a chord)
    for (const [who, one] of Object.entries({ card: gl, canvas })) {
      assert.ok(one.reach < 1.8 && strips.reach > 9, `${sig}, the ${who}: the farthest stone reaches ${one.reach.toFixed(2)} from its place, and ${strips.reach.toFixed(2)} with its strips`);
      assert.ok(one.tiles < less * strips.tiles && one.strips < less * strips.strips, `${sig}, the ${who}: ${one.tiles} tiles and ${one.strips} copies of its strands, of ${strips.tiles} and ${strips.strips}`);
      assert.ok(one.first < 0.95 * strips.first && one.up === gl.up, `${sig}, the ${who}: ${one.first} tiles in the first picture, of ${strips.first}; ${one.up} cusps with a disc, and the card has ${gl.up}`);
    }
  }
});

test('each turn of a cusp has its strip, and only one, also where two horocycles touch and two strips have one place: in what is kept from frame to frame, and in what is walked anew', () => {
  for (const sig of ['2∞3', '*2∞3', '23∞', '*23∞', '2∞4', '*2∞∞', '∞∞∞', '∞ff', '22*∞']) for (const cache of [true, false]) {
    const sc = scene(typed(sig), 4.6, { cache, skipSegs: true }), strips = [...sc.cusps.map((c) => ({ f: c.f, T: c.F })), ...sc.corners.filter((c) => c.ideal)], odd = []; let turns = 0;
    for (const { f, k, X } of [...sc.ideal, ...sc.tips]) {
      if (X[2] > 12) continue;
      // (the cusp brought to the half-plane's top, and its horocycle of length 1 to the height 1: there the strips stand 1 apart)
      const M = mul(ty(-Math.log(X[2])), rot(Math.PI / 2 - Math.atan2(X[1], X[0])));
      const at = strips.filter((c) => c.f === f && c.k === k && c.T[8] < Math.cosh(3.4) && apply(c.T, [0, -1, 1]).every((v, i) => Math.abs(v - X[i]) < 1e-6 * X[2])).map((c) => apply(M, [c.T[2], c.T[5], c.T[8]])).map((p) => p[0] / (p[2] - p[1])).sort((a, b) => a - b);
      for (let i = 1; i < at.length; i++) { turns++; if (Math.abs(at[i] - at[i - 1] - 1) > 1e-6) odd.push(+(at[i] - at[i - 1]).toFixed(2)); }
    }
    assert.ok(turns > 4 && !odd.length, `${sig}, ${cache ? 'kept' : 'walked anew'}: of ${turns} strips, ${odd.length} do not stand a turn from the one before (${odd.slice(0, 4).join(', ')})`);
  }
});
