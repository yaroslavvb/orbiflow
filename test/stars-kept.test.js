// stars-kept.test.js — the tiles of the Quotient and the Pants, told by the star and kept from picture to picture (src/stars-kept.js), as
// the page's scene builder hands them to the painter while a hand moves the picture. His note of Wed 23 Dec 2026, 17:42, of 642 on the
// band, on the iPad: "I'm scrolling down in the band view for 642, and it's not meeting the 60 fps. It's jumpy." Every picture walked
// 11,900 tiles there. What must not come of a shorter list is another picture: so each place that shows is asked for the tile it lies in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, cutsOf, setLen, setTw, shift, settle, rootAt, featuresOf, standAt, ROOT_NEAR } from '../src/model.js';
import { createSceneHelper } from '../src/page-scene.js';
import { createPageLod } from '../src/page-lod.js';
import { scene, setUhpViewport, protoStats } from '../src/pattern.js';
import { chartGeom, cornerRadius, projectInto, scaleMax, unproject, viewRadius } from '../src/chart.js';
import { createTileSheets } from '../src/chain-gl-sheets.js';
import { locate } from '../src/tile-locate.js';
import { standOnBand } from '../src/band-line.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { starsOf, Stars } from '../src/stars-kept.js';
import { indexAt, sheetOf, starSheetsOf, stepAt } from '../src/tile-sheet.js';
import { writeInstMat3 } from '../src/chain-gl-insts.js';
import { cusped, funnelled } from '../src/tree.js';
import { I3, apply, det, dist, inv, matDiff, mdot, mul, rot, tx } from '../src/hyp.js';
import { sampleHypSeg } from '../src/hyp-pieces.js';
import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';
import { createProxyMockGl } from './_gl-mock.js';

// (his screens have two pixels to a point: the band ends by the pixels, page-scene-reach.js)
globalThis.window = { devicePixelRatio: 2 };

const no = () => false, yes = () => true, noop = () => {};
const IPAD = pick('ipad-chrome')[0].viewport, PHONE = pick('pixel-10')[0].viewport;
/** Every hyperbolic surface of the page's own lists that is made of pairs of pants (a bare tube's print is laid by its waist). */
const HYPERBOLIC = precoded().filter((sig) => { const p = parseSignature(sig), m = p && p.orders && makeModel(p); return m && m.kind === 'H' && !m.st.elementary; });
/** (a toss that is the same on every run) */
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** The page as far as the scene's builder asks it, in the Quotient with the group's marks off and its cuts twisted by `tw`, on a picture of W by H px. */
function quotient(sig, chart, { width: W, height: H } = IPAD, { zoom = 1, print = subtilingOf, marks = false, tw = 0, page: more = {} } = {}) {
  const m = makeModel(parseSignature(sig));
  if (tw) for (const { id } of cutsOf(m)) setTw(m, id, tw);
  if (chart === 'band') standOnBand(m);
  const feats = featuresOf(m), G = chartGeom(chart, W, H, 0.3, zoom), collar = print(m);
  const disc = { Rpx: () => G.Rpx, radius: () => viewRadius(G), cornerAt: () => cornerRadius(G), chainGL: yes, hasChainGL: yes, rect: () => ({ width: W, height: H }), cellScale: 1 };
  const page = {
    view: { m, moves: 0, feats, featAt: new Map(feats.map((x) => [x.key, x])), chartKind: chart, uhpAngle: 0.3, patZoom: zoom },
    print: { kind: 'quotient', size: [], cornerSize: [], corner: [], theta: {} }, pane: { collar },
    choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern', decomposing: false }, hand: { probe: null }, ...more,
  };
  let sc = null, end = 0;                                                              // (how far out a round picture goes)
  const { buildSceneForCurrent } = createSceneHelper({
    page, ensureGeoFresh: noop, getDisc: () => disc, getFluid: () => ({ hasDomain: no }), getLodGov: () => ({ jsEma: 0, lod: 0, hasDir: false }),
    getGovernor: () => null, isPaneOn: no, isInLodStill: no, strandy: yes, both: no, fluidy: no, marksOn: marks ? yes : no, isFrieze: no, activeEuclidChart: () => null,
    fluidHasStructuralOverlay: no, getProtoStats: () => null, printHasMirrors: no, figureTheta: () => feats.map(() => 0), figured: no, ensureCommas: noop, layCorners: noop,
    styleOf: () => null, setSceneState: (scene) => { sc = scene; },
  });
  // (disc.js tells the walk what part of the half-plane and of the band its picture shows)
  const tellWindow = () => setUhpViewport(chart === 'uhp' ? { W, H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA }
    : chart === 'band' ? { band: true, upright: !!G.upright, W, H, cx: G.cx, cy: G.cy, S: G.S, cosA: 1, sinA: 0, xHalf: (G.upright ? H : W) / (2 * G.S) } : null);
  const build = (moving, whole = false, sliding = false) => { end = buildSceneForCurrent(null, sliding, moving, false, false, whole).rFade; return sc; };
  const make = (...args) => { tellWindow(); return build(...args); };
  /** The same page on another surface, or on this one in another shape. */
  const wear = (m) => { const feats = featuresOf(m); Object.assign(page.view, { m, feats, featAt: new Map(feats.map((x) => [x.key, x])), moves: page.view.moves + 1 }); page.pane.collar = print(m); };
  return { sig, chart, get m() { return page.view.m; }, G, W, H, page, get collar() { return page.pane.collar; }, build, make, wear, get end() { return end; }, step(S) { const { m } = page.view; shift(m, S); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m); page.view.moves++; return make(true).tiles; } };
}
/** The same view with a thing chosen: then the tiler lists the tiles one by one, as it did for every picture until 24 Dec 2026. */
function tileByTile(v, ...args) {
  v.page.choice.sel = [{ f: 0 }];
  const { tiles } = v.make(...args);
  v.page.choice.sel = [];
  assert.ok(!(tiles instanceof Stars), `${v.sig} on the ${v.chart}: a thing is chosen`);
  return tiles;
}
/**
 * What the painter asks of the card for a picture with that list, every fineness made ahead as a page at rest has it, against a context that draws nothing: { tiles, draws, corners },
 * and `fills`: of each draw of the pieces how many numbers its mesh has, and places(), those of its copies, nine numbers each. then(draw, did): asked for more pictures, `did` telling how
 * many buffers have been made.
 */
function painted(v, tiles, then = null) {
  const gl = createProxyMockGl(), u = new Proxy({}, { get: (_t, k) => k }), { G, W, H, m, chart } = v, sheets = createTileSheets(), did = { made: 0 }, fillP = { u };
  let sent = null, first = 0, prog = null, fills = [];
  Object.assign(gl, {
    createBuffer: () => { did.made++; return {}; }, bindBuffer: noop, bufferSubData: (_w, _o, data) => { sent = data.slice(); }, bufferData: noop, useProgram: (p) => { prog = p; }, uniform2f: noop,
    drawElementsInstanced: (_m, many, _t, _from, n) => { const at = first, all = sent; if (prog === fillP.prog) fills.push({ many, places: () => Array.from({ length: n }, (_, i) => all.subarray(9 * (at + i), 9 * (at + i + 1))) }); },
  });
  const ctx = { gl, sheetInstVbo: {}, sheetFillP: Object.assign(fillP, { prog: 'fill' }), sheetLineP: { prog: 'line', u }, setChartUniforms: noop, ribbonWmax: (p, z) => (p.wmax || 11) * z, bindCommaInstAttrib: (_slot, _vbo, offset) => { first = offset / 36; } }, frame = {
    G, W, H, fboDpr: 2, chartRpx: G.Rpx, sceneR: v.end, collar: v.collar, scene: { tiles }, model: m, useCull: true, isEuclid: false, noLines: false,
    isDisc: chart === 'disc', isUhp: chart === 'uhp', isBand: chart === 'band', isKlein: chart === 'klein', sharpLinear: true, edgeRgb: [23, 33, 43], zWmax: 1, ribbon: 0.075,
  }, draw = (tiles) => { fills = []; assert.ok(sheets.draw(ctx, { ...frame, scene: { tiles } })); return { ...sheets.last(), fills }; };
  draw(tiles);
  sheets.warm(ctx);
  const got = draw(tiles);
  if (then) then(draw, did);
  return got;
}
/** The tiles of a list by the place of their middles in the disc: is the tile t among them? */
function known(tiles) {
  const at = new Map(), cell = (v) => Math.floor(200 * v);
  for (const { y, par, Mc: c } of tiles) { const key = `${y} ${par} ${cell(c[2] / c[8])} ${cell(c[5] / c[8])}`; if (!at.has(key)) at.set(key, []); at.get(key).push(c); }
  return (y, par, c) => {
    const u = c[2] / c[8], v = c[5] / c[8];
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of at.get(`${y} ${par} ${cell(u) + i} ${cell(v) + j}`) || []) if (Math.hypot(q[2] / q[8] - u, q[5] / q[8] - v) < 1e-6 && Math.abs(q[8] / c[8] - 1) < 1e-4) return true;
    return false;
  };
}

test('a star is the tiles round one point: they close up, no two lie on one another, and every tile of the surface is in one star', () => {
  for (const sig of HYPERBOLIC.concat(['2 3 13', '*2 3 20'])) {
    const m = makeModel(parseSignature(sig));
    const { geo } = m, { stars, at } = starsOf(geo), of = new Map();
    stars.forEach((s, kind) => {
      for (const t of s.tiles) of.set(2 * t.y + t.par, kind);
      if (s.tiles.length > 1) {
        const n = s.tiles.length / 2, end = geo.hex[s.tiles[0].y].end.find((e) => e.kind === 'cone' && e.order === n);
        assert.ok(end, `${sig}: a star of ${2 * n} tiles stands round no point of order ${n}`);
        // (one mesh serves all of it, as fine as its nearest place has to be: so it is small, and up no cusp's arm)
        assert.ok(s.most < Math.cosh(1.4) && !s.arms, `${sig}: a star goes ${Math.acosh(s.most).toFixed(2)} from its middle${s.arms ? ', and up a cusp' : ''}`);
        assert.ok(s.tiles.every((t, i) => t.y === s.tiles[0].y && t.par === i % 2 && Math.sign(det(t.at)) === (t.par ? -1 : 1) * Math.sign(det(s.tiles[0].at))), `${sig}: the front and the back lie by turns`);
        // (each tile's point is the star's middle, and a turn by one share of it takes the front tiles to one another)
        for (const t of s.tiles) assert.ok(dist(apply(t.at, apply(geo.Ci[t.y], end.P)), [0, 0, 1]) < 1e-5, `${sig}: a tile of the star does not come to its middle`);
        const turn = mul(s.tiles[2 % (2 * n)].at, [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => (r === 2 ? -1 : 1) * (c === 2 ? -1 : 1) * s.tiles[0].at[3 * c + r])));
        let M = I3; for (let i = 0; i < n; i++) M = mul(turn, M);
        assert.ok(matDiff(M, I3) < 1e-6, `${sig}: ${n} turns do not come round`);
      }
    });
    assert.equal(of.size, 2 * geo.hex.length, `${sig}: every kind of tile is in a star`);
    // (which star a tile is of, and where that star's middle is, is told alike from each of its tiles)
    stars.forEach((s, kind) => s.tiles.forEach((t) => { const to = at[2 * t.y + t.par], F = mul(t.at, to.to); assert.ok(to.kind === kind && Math.hypot(F[2], F[5]) < 1e-6, `${sig}: a tile does not know its star`); }));
    // (a star lies beside those that have it beside them)
    stars.forEach((s, kind) => { for (const r of s.nb) assert.ok(stars[r.kind].nb.some((q) => q.kind === kind && Math.hypot(mul(r.Mc, q.Mc)[2], mul(r.Mc, q.Mc)[5]) < 1e-5), `${sig}: a star is not beside the one that is beside it`); });
  }
});

/** The way from the middle of the picture to the nearest cusp, as an angle. */
function toCusp({ geo }, tiles) {
  const X = tiles.flatMap((t) => geo.hex[t.y].end.filter((e) => e.kind === 'cusp').map((e) => apply(mul(t.Mc || mul(t.M, geo.C[t.y]), geo.Ci[t.y]), e.X))).reduce((a, b) => (b[2] < a[2] ? b : a));
  return Math.atan2(X[1], X[0]);
}
/** A step of the picture by d toward the way `a`, or from it. */
const along = (a, d) => mul(rot(a), mul(tx(d), rot(-a)));

test('while the picture moves, every place of it lies on a tile of the list, on every surface with no open end, in every chart, to the corners, and far down a cusp too', () => {
  const toss = tosses(5);
  let asked = 0, thin = 0;
  // (down: so far into the nearest cusp first)
  const views = HYPERBOLIC.map((sig) => [sig, 'band', IPAD]).concat([['23i', 'band', IPAD, 4.5], ['iii', 'band', IPAD, 3], ['3*i', 'uhp', IPAD, 4.5], ['2ii', 'uhp', IPAD, 3]], ['642', '237', '*642', '3333', 'oo', '23i', 'iii', '2223', '23×', 'o2'].flatMap((sig) => [[sig, 'uhp', IPAD], [sig, 'band', PHONE], [sig, 'uhp', PHONE]]), ['642', '237', '*642', '433'].flatMap((sig) => [[sig, 'disc', IPAD], [sig, 'klein', IPAD]]));
  for (const [sig, chart, size, down = 0] of views) {
    const v = quotient(sig, chart, size), { m, G, W, H } = v;
    if (funnelled(m.st)) { assert.ok(!(v.make(false).tiles instanceof Stars), `${sig}: a surface with an open end is told by its tiles`); continue; }
    let tiles = v.make(false).tiles, first = tiles.length;
    assert.ok(tiles instanceof Stars && first > 0, `${sig} on the ${chart}`);
    for (let k = 0, a = down && toCusp(m, tiles.length ? [...tiles] : []); k < down / 0.3; k++) v.step(along(a, -0.3));
    const arms = cusped(m.st), dir = 6 * toss();
    for (let k = 1; k <= 10; k++) {
      const a = dir + 2 * Math.floor(k / 4);
      tiles = v.step(mul(rot(a), mul(tx(0.03 + 0.25 * toss()), rot(-a))));
      if (k % 5) continue;
      const has = known(tiles), round = chart === 'disc' || chart === 'klein';
      for (let i = 0; i < 80; i++) {
        // (over all of it, along its edges, and at its two sides)
        const x = i % 5 === 1 ? (toss() < 0.5 ? 0.5 : W - 0.5) : W * toss(), y = i % 2 ? (toss() < 0.5 ? 9 * toss() : H - 9 * toss()) : H * toss(), u = unproject(G, x, y);
        // (a round picture is let go toward its end: chain-gl-insts.js, setFadeZUniform)
        if (!u || (round ? dist(u.p, [0, 0, 1]) > v.end - 0.35 : scaleMax(G, u.p) < 1.02 * tiles.leastPx)) continue;
        const t = locate(m.geo, u.p, null, 20000);
        if (!t) continue;
        asked++;
        if (has(t.y, t.par, mul(t.M, m.geo.C[t.y]))) continue;
        // (by a cusp an arm may be missing where a unit has 3 px and fewer, or one that is a hair at its widest: so wide, px, is it here)
        thin++;
        const px = scaleMax(G, u.p), wide = arms ? Math.min(...m.geo.hex[t.y].end.filter((e) => e.kind === 'cusp').map((e) => { const X = apply(t.M, e.X); return px * (u.p[2] * X[2] - u.p[0] * X[0] - u.p[1] * X[1]); })) : Infinity;
        assert.ok(arms && (px < 3.1 || wide < 0.05), `${sig} on the ${chart}, ${W} by ${H}, picture ${k}: no tile at ${x.toFixed(0)}, ${y.toFixed(1)}, where a unit has ${px.toFixed(1)} px${arms ? ` and an arm ${wide.toFixed(3)}` : ''}`);
      }
    }
    assert.ok(tiles.length < (down ? 2.2 : 1.6) * first + 400, `${sig} on the ${chart}: ${first} tiles at first, and ${tiles.length} after the way`);
  }
  assert.ok(asked > 9000 && thin < 0.02 * asked, `${thin} thin arms of ${asked} places`);
  setUhpViewport(null);
});

// (Until the second reading of 24 Dec 2026 a star was round the point of the highest order whatever its size, and up a cusp's arm too: 888 asked the card for
// 18 million corners on the band where its tiles one by one ask for 6, and 3∗∞ far down its cusp for 83 where they ask for 16. As far down as here the band goes:
// model.js, CUSP_DEPTH_MAX)
test('a list is short, and costs the card little: on every surface a moving picture has fewer copies than its tiles are, 642 and 237 a sixth and less, and asks the card for no more than half as many corners again', () => {
  let most = 0;
  for (const [sig, chart, looks = [0]] of HYPERBOLIC.concat(['888', '2,12,12']).map((sig) => [sig, 'band']).concat(['642', '237', '888', '3333', 'oo'].map((sig) => [sig, 'uhp']), [['23i', 'band', [6, 12]], ['24i', 'band', [12]], ['3*i', 'band', [12]], ['iii', 'band', [12]], ['3*i', 'uhp', [0, 14]]])) {
    const v = quotient(sig, chart);
    if (funnelled(v.m.st)) continue;
    let tiles = v.make(true).tiles;
    for (let k = 0, a = looks.at(-1) ? toCusp(v.m, [...tiles]) : 0; k <= looks.at(-1); k++) {
      if (k) tiles = v.step(along(a, -0.3));
      if (!looks.includes(k)) continue;
      const now = painted(v, tiles), was = painted(v, tileByTile(v, true)), said = `${sig} on the ${chart}${k ? `, ${(0.3 * k).toFixed(1)} down a cusp` : ''}: ${now.tiles} copies and ${(now.corners / 1e6).toFixed(1)} million corners, tile by tile ${was.tiles} and ${(was.corners / 1e6).toFixed(1)}`;
      assert.ok(now.tiles < 1.15 * was.tiles && now.corners < 1.4 * was.corners, said);
      if (sig === '642' || sig === '237') assert.ok(now.tiles < was.tiles / 6, said);
      most = Math.max(most, now.tiles);
    }
  }
  assert.ok(most < 13500, `${most} copies`);
  // (his view, at two pixels to a point)
  const his = quotient('642', 'band').make(true).tiles;
  assert.ok(his.n < 2000 && his.n > 900, `642: ${his.n} stars`);
  setUhpViewport(null);
});

// (Until the lane was joined with the sheets of 24 Dec 2026, which have half the corners, the list went a whole tile's depth past the picture's end, and 335 and 642 asked for
// twice the corners of their tiles in the disc, and for three times in Klein's chart.)
test('in the round charts the stars serve where the tiles are many, and nowhere else: a radial view, a surface with a cusp and one of larger tiles have the tiler\'s list; and they too ask the card for no more than half as many corners again, but round a point of order 11, where it is four fifths', () => {
  const many = ['237', '238', '*245', '642', '*642', '433', '552', '*335', '2,3,11', '*2,3,11'], few = ['23i', '3333', '2223', 'oo', '234567', '248'], by = (chart, sig) => quotient(sig, chart).make(true).tiles instanceof Stars;
  for (const chart of ['disc', 'klein']) { for (const sig of many) assert.ok(by(chart, sig), `${sig}, ${chart}`); for (const sig of few) assert.ok(!by(chart, sig), `${sig}, ${chart}`); }
  for (const chart of ['log', 'equi', 'area', 'soft']) for (const sig of ['237', '642', '3333']) assert.ok(!by(chart, sig), `${sig}, ${chart}`);
  for (const chart of ['disc', 'klein']) for (const sig of many) {
    const v = quotient(sig, chart), now = painted(v, v.make(true).tiles), was = painted(v, tileByTile(v, true)), said = `${sig}, ${chart}: ${now.tiles} stars and ${(now.corners / 1e6).toFixed(2)} million corners, tile by tile ${was.tiles} and ${(was.corners / 1e6).toFixed(2)}`;
    assert.ok(now.tiles < was.tiles / 2.5 && now.corners < (/11/.test(sig) ? 1.85 : 1.6) * was.corners, said);
  }
});

// By day the rim of 237 in Poincaré's disc was a string of dark dots, 6 of L* darker than before, and 642's 5: a star that shows by one tile brought the lines of all fourteen.
test('past the end of a round picture the lines have the ink that they had tile by tile, and it is the same after a hand has moved it', () => {
  const smooth = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  for (const [sig, chart] of [['237', 'disc'], ['238', 'disc'], ['245', 'disc'], ['433', 'disc'], ['642', 'disc'], ['*642', 'disc'], ['*335', 'disc'], ['237', 'klein'], ['642', 'klein']]) {
    const v = quotient(sig, chart), { m, G } = v, S = mul(rot(1.2), mul(tx(0.07), rot(-1.2)));
    v.make(false); for (let k = 0; k < 9; k++) v.step(S);
    const list = v.make(false).tiles, { end, past } = list, sheets = starSheetsOf(v.collar, list.stars);
    assert.ok(list instanceof Stars && past > 0.2 && past < 1, `${sig}: ${past}`);
    // (the law of a line's width and of its paleness: chain-gl-shaders.js, RIBBON_WIDTH_GLSL; by the scale across the radius)
    const inkOf = (F, lines, fade) => lines.reduce((sum, l) => {
      const n = Math.max(2, Math.ceil(l.len / 0.05)), z = sampleHypSeg(l.a, l.b, n).map((p) => F[6] * p[0] + F[7] * p[1] + F[8] * p[2]), [a, b] = [fade(z[0]), fade(z[n])];
      for (let i = 0; i < n; i++) { const h = (z[i] + z[i + 1]) / 2, k = chart === 'klein' ? G.Rpx / h : G.Rpx / (1 + h); if (h > Math.cosh(end)) sum += (l.len / n) * k * smooth(1.05, 1.28, k) * Math.min(1, Math.max(0.2, 0.15 * k) / 0.8) * (a + ((b - a) * (i + 0.5)) / n); }
      return sum;
    }, 0);
    const inkOfStars = (list) => { let sum = 0; for (let i = 0; i < list.n; i++) sum += inkOf(list.place.slice(9 * i, 9 * i + 9), sheets[list.kind[i]].lines, (z) => 1 - smooth(Math.cosh(end), Math.cosh(end + past), z)); return sum; };
    const now = inkOfStars(list), was = tileByTile(v, false).reduce((sum, t) => sum + inkOf(t.Mc || mul(t.M, m.geo.C[t.y]), sheetOf(v.collar[t.y]).lines, () => 1), 0);
    assert.ok(now > 0.8 * was && now < 1.2 * was, `${sig}, ${chart}: ${(now / was).toFixed(2)} of the ink that there was`);
    const fresh = quotient(sig, chart); fresh.m.st.root = m.st.root; standAt(fresh.m, m.st.view.slice());
    assert.ok(Math.abs(inkOfStars(fresh.make(false).tiles) / now - 1) < 1e-3, `${sig}, ${chart}: another rim after the hand has gone`);
  }
});

test('the picture is one at rest and in motion: the same list as the hand takes hold, and after it has let go no more than sways in and out', () => {
  for (const [sig, chart] of [['642', 'band'], ['237', 'uhp'], ['3333', 'band'], ['238', 'disc'], ['23i', 'band'], ['248', 'uhp']]) {
    const v = quotient(sig, chart), at = (v) => (v + 1e-9).toFixed(5), places = (list) => [...list].map(({ y, par, Mc: c }) => `${y}/${par} ${at(c[2] / c[8])} ${at(c[5] / c[8])}`).sort().join('|');
    const rest = v.make(false).tiles, still = places(rest), end = rest.leastPx;
    assert.equal(places(v.make(true).tiles), still, `${sig} on the ${chart}: another list with the first moving picture`);
    for (let k = 0; k < 30; k++) v.step(mul(rot(1.1), mul(tx(0.04), rot(-1.1))));
    const moved = v.make(true).tiles, was = places(moved), kept = moved.length;
    assert.equal(places(v.make(false).tiles), was, `${sig} on the ${chart}: another list as the picture comes to rest`);
    assert.equal(v.make(false).tiles.leastPx, end, 'and it ends where it did');
    // (a page that knows nothing yet has the same but for those that are kept a little past the picture)
    const other = quotient(sig, chart); other.m.st.root = v.m.st.root; standAt(other.m, v.m.st.view.slice());
    const fresh = [...other.make(false).tiles], has = known(v.make(false).tiles);
    assert.ok(fresh.every((t) => has(t.y, t.par, t.Mc)), `${sig} on the ${chart}: a tile of the resting picture is not in the moving one's list`);
    assert.ok(kept < 1.4 * fresh.length, `${sig} on the ${chart}: ${kept} tiles are kept where ${fresh.length} show`);
  }
  setUhpViewport(null);
});

test('no picture of a hand\'s way walks the surface anew, however far it goes, and what it takes in goes by how far it moves', () => {
  for (const [sig, chart] of [['642', 'band'], ['237', 'disc'], ['oo', 'uhp']]) {
    const v = quotient(sig, chart), was = protoStats.fullRebuilds;
    let had = protoStats.addedTiles, most = 0;
    v.make(false);
    const first = protoStats.addedTiles - had;
    for (let k = 0; k < 150; k++) { had = protoStats.addedTiles; const a = 0.5 * Math.sin(k / 40); v.step(mul(rot(a), mul(tx(0.1), rot(-a)))); most = Math.max(most, protoStats.addedTiles - had); }
    assert.equal(protoStats.fullRebuilds - was, 1, `${sig} on the ${chart}: walked from nothing again on the way`);
    assert.ok(most < 0.5 * first + 60, `${sig} on the ${chart}: ${most} copies were found for one picture, and ${first} for the first of all`);
  }
  setUhpViewport(null);
});

// (o2222 on the half-plane at zoom 8 was one flat grey until the second reading of 24 Dec 2026, and 234567 one flat brown: a large star that covered the middle of
// the picture was called out of it. 642, whose stars are small, was all that was asked here)
// (a copy that has gone out is found again beside those that stayed)
test('a hand that goes there and straight back has the list that it began with', () => {
  for (const [sig, chart] of [['642', 'band'], ['237', 'uhp'], ['335', 'disc'], ['433', 'klein'], ['24i', 'band'], ['3333', 'uhp'], ['*2223', 'band']]) for (const a of [0.2, 1.6]) {
    const v = quotient(sig, chart), at = (list) => [...list].map(({ y, par, Mc: c }) => `${y}/${par} ${(c[2] / c[8] + 1e-9).toFixed(5)} ${(c[5] / c[8] + 1e-9).toFixed(5)}`), step = (d) => v.step(mul(rot(a), mul(tx(d), rot(-a))));
    const was = at(v.make(false).tiles), walked = protoStats.fullRebuilds;
    for (let k = 0; k < 9; k++) step(0.09);
    for (let k = 0; k < 9; k++) step(-0.09);
    const now = new Set(at(v.make(false).tiles));
    assert.equal(protoStats.fullRebuilds, walked, `${sig} on the ${chart}: made anew`);
    assert.equal(was.filter((t) => !now.has(t)).length, 0, `${sig} on the ${chart}: tiles that were there before, of ${was.length}`);
  }
  setUhpViewport(null);
});

test('zoomed in and out again, and in a window of another size, the list is the picture\'s', () => {
  const views = [1.3, 3, 11].flatMap((zoom) => ['band', 'uhp', 'disc'].map((chart) => ['642', chart, zoom])).concat(['o2222', '234567', '22*i', 'o22', '3333', '2,3,30'].flatMap((sig) => [5, 8, 15].map((zoom) => [sig, 'uhp', zoom])), ['3333', '234567', 'o2222'].flatMap((sig) => [3, 8].map((zoom) => [sig, 'band', zoom])), [['237', 'klein', 6], ['433', 'disc', 14]]);
  for (const [sig, chart, zoom] of views) {
    const v = quotient(sig, chart, IPAD, { zoom }), { m, G, W, H } = v, toss = tosses(3);
    let tiles = v.make(false).tiles;
    for (let k = 0; k < 6; k++) tiles = v.step(mul(rot(0.4), mul(tx(0.05), rot(-0.4))));
    const has = known(tiles);
    let asked = 0;
    for (let i = 0; i < 200; i++) {
      const x = W * toss(), y = H * toss(), u = unproject(G, x, y), t = u && scaleMax(G, u.p) > 6 && locate(m.geo, u.p, null, 20000);
      if (!t) continue;
      asked++;
      assert.ok(has(t.y, t.par, mul(t.M, m.geo.C[t.y])), `${sig} on the ${chart}, ${zoom} times: no tile at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
    assert.ok(asked > 40, `${sig} on the ${chart}, ${zoom} times: ${asked} places`);
  }
  // (a star that holds the whole picture is in it, though all of its outline lies outside: else the list is lost as the last one beside it leaves, and made anew)
  const v = quotient('3333', 'uhp', IPAD, { zoom: 15 }); v.make(false);
  const walked = protoStats.fullRebuilds;
  let least = Infinity;
  for (let k = 0; k < 60; k++) { const a = 0.4 + 0.3 * Math.floor(k / 12); least = Math.min(least, v.step(mul(rot(a), mul(tx(0.05), rot(-a)))).n); }
  assert.ok(least === 1 && protoStats.fullRebuilds === walked, `3333 in the half-plane, 15 times: ${least} at the least, the list made anew ${protoStats.fullRebuilds - walked} times`);
  setUhpViewport(null);
});

// (while another print is on the list sleeps, and the view may have gone by a whole star when it is asked again. Until the evening of 24 Dec 2026 the one star that had filled the
// picture stayed the only one then, outside of it: 642 in the half-plane was one flat colour, and stayed so under the hand)
test('a view that has leapt has the tiles of its own picture, zoomed in and not, and none is lost on the way from there', () => {
  let asked = 0;
  for (const [sig, chart, zoom, size, seed] of [['642', 'uhp', 15.5, IPAD, 1], ['2225', 'uhp', 15.9, PHONE, 2], ['255', 'uhp', 15.9, IPAD, 3], ['247', 'band', 15.9, PHONE, 4], ['642', 'band', 12, IPAD, 5], ['433', 'disc', 14, IPAD, 6], ['642', 'band', 1, IPAD, 7], ['3333', 'uhp', 1, PHONE, 8], ['23i', 'band', 2, IPAD, 9]]) {
    const v = quotient(sig, chart, size, { zoom }), { m, G, W, H } = v, toss = tosses(seed);
    v.make(false);
    const whole = (said) => { const has = known(v.make(false).tiles); for (const [x, y] of [[0.5, 0.5], [0.03, 0.04], [0.97, 0.04], [0.03, 0.96], [0.97, 0.96]]) { const u = unproject(G, W * x, H * y), t = u && locate(m.geo, u.p, null, 20000); if (!t || scaleMax(G, u.p) < 6) continue; asked++; assert.ok(has(t.y, t.par, mul(t.M, m.geo.C[t.y])), `${sig} on the ${chart}, ${zoom} times, ${W} by ${H}, ${said}: no tile at ${x}, ${y}`); } };
    for (let k = 0; k < (zoom > 4 ? 220 : 12); k++) {
      const a = 6.3 * toss(), far = 0.05 + (zoom > 4 ? 1.14 : 4) * toss();
      v.step(along(a, far)); whole(`leap ${k}, ${far.toFixed(2)} far`);
      v.step(along(6.3 * toss(), 40 / G.S)); whole(`a step after leap ${k}`);
    }
  }
  // (and where the leap finds the next set of copies half filled, up the half-plane, whose picture ends soonest there, and down; and one so long that no place is known well enough at its end)
  for (const [sig, size, first, a, far] of [['3333', PHONE, 17, 1.57, 1.18], ['3333', PHONE, 17, -1.57, 1.18], ['642', IPAD, 32, 1.57, 3.6]]) for (let k = first; k <= first + 8; k += 2) {
    const v = quotient(sig, 'uhp', size), { m, G, W, H } = v, turn = (b) => b - G.uhpAngle;
    v.make(false);
    for (let i = 0; i < k; i++) v.step(along(turn(0.4), 0.1));
    for (let i = 0; i < 3; i++) {
      const has = known(v.step(along(turn(a), i ? 0.02 : far)));
      for (const [x, y] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.5, 0.05], [0.4, 0.85]]) { const t = locate(m.geo, unproject(G, W * x, H * y).p, null, 20000); asked++; assert.ok(has(t.y, t.par, mul(t.M, m.geo.C[t.y])), `${sig} in the half-plane, a leap of ${far} after ${k} pictures, ${i} after it: no tile at ${x}, ${y}`); }
    }
  }
  assert.ok(asked > 10000, `${asked} places`);
  setUhpViewport(null);
});

test('with the group\'s marks shown the tiles are kept all the same, and the marks lie over them where the whole scene has them', () => {
  for (const [sig, chart] of [['642', 'band'], ['*642', 'band'], ['23i', 'uhp'], ['3333', 'band'], ['237', 'disc'], ['*238', 'band']]) {
    const v = quotient(sig, chart, IPAD, { marks: true }), S = mul(rot(0.9), mul(tx(0.08), rot(-0.9)));
    v.make(false);
    for (let k = 0; k < 25; k++) v.step(S);
    const sc = v.make(true), kept = { n: sc.tiles.length, cones: sc.cones.map((c) => ({ f: c.f, p: [...c.p] })), segs: [...sc.segs].length, lines: sc.lines.length };
    assert.ok(sc.tiles instanceof Stars && kept.n > 0, `${sig} on the ${chart}`);
    const whole = v.make(false, true), near = whole.cones.filter((c) => !c.cusp && c.p[2] < Math.cosh(2.2));
    assert.ok(!(whole.tiles instanceof Stars) && near.length > 5, `${sig} on the ${chart}: ${near.length} marks near the middle`);
    for (const c of near) assert.ok(kept.cones.some((q) => q.f === c.f && Math.hypot(q.p[0] - c.p[0], q.p[1] - c.p[1]) < 1e-6 * c.p[2]), `${sig} on the ${chart}: a mark is not where the whole scene has it`);
    assert.ok((whole.segs.length > 0) === (kept.segs > 0) && (whole.lines.length > 0) === (kept.lines > 0), `${sig} on the ${chart}: its mirrors and lines`);
  }
  // (with mirrors shown that run to a cusp all of it is the tiler's, as before: page-scene-reach.js, laidByStars)
  for (const sig of ['*23i', '*iii']) for (const marks of [true, false]) assert.equal(quotient(sig, 'uhp', IPAD, { marks }).make(true).tiles instanceof Stars, !marks, `${sig}, marks ${marks ? 'shown' : 'off'}`);
  setUhpViewport(null);
});

test('the mirrors and the lines over the print go as far to the edge as it does, and to the corners: on ∗642 they had ended 6 px before it, and then 6.6 from the middle, and left a dark strip and four dark notches there', () => {
  const near = (c) => c.map((v) => Math.round(1e4 * v)).join(' '), half = (a, b) => { const s = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; return [s[0] / s[2], s[1] / s[2]]; };
  for (const [sig, chart, atLeast, tw] of [['*642', 'band', 6000], ['*642', 'uhp', 3000], ['*238', 'band', 9000], ['3*22', 'band', 1000], ['o2', 'band', 100], ['o2', 'band', 100, 0.25], ['o3', 'band', 100, -0.4], ['o2', 'uhp', 60, 0.25], ['23×', 'band', 100]]) {
    const v = quotient(sig, chart, IPAD, { marks: true, tw }), { G, W } = v, S = mul(rot(0.9), mul(tx(0.08), rot(-0.9)));
    v.make(false);
    for (let k = 0; k < 12; k++) v.step(S);
    const sc = v.make(true), end = 1.05 * sc.tiles.leastPx, segs = [...sc.segs], lines = sc.lines, whole = scene(v.m, sc.tiles.reach + 0.3, { cache: false }), at = new Map(), said = `${sig} on the ${chart}`;
    const key = ([x, y]) => `${Math.floor(500 * x)} ${Math.floor(500 * y)}`, has = (c) => { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of at.get(`${Math.floor(500 * c[0]) + i} ${Math.floor(500 * c[1]) + j}`) || []) if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 1e-5) return true; return false; };
    for (const [a, b] of segs) { const c = half(a, b); if (!at.has(key(c))) at.set(key(c), []); at.get(key(c)).push(c); }
    let asked = 0;
    for (const [a, b] of whole.segs) {
      const out = [0, 0, 0], x = [a, b].map((p) => (projectInto(G, p, out), out[0]));
      if (!(Math.min(scaleMax(G, a), scaleMax(G, b)) > end && Math.max(...x) > 0 && Math.min(...x) < W)) continue;
      asked++;
      assert.ok(has(half(a, b)), `${said}: a stretch of mirror is not listed at ${scaleMax(G, a).toFixed(1)} px a unit`);
    }
    // (and few that lie past the end: with the corners they had been 24,000 on ∗642, half of them there)
    assert.ok(segs.length <= 1.7 * asked, `${said}: ${segs.length} stretches are listed, and ${asked} show`);
    // (where a line stands highest over the edge, px from the picture's middle, and how high. In the band that is at the foot of the line that crosses both it and the band's own; on the
    // half-plane it is a half circle)
    const top = ([a, b, c]) => { if (chart === 'band') return [G.S * Math.atanh(Math.max(-0.999999, Math.min(0.999999, a / c))), G.S / Math.abs(b)]; const k = c - G.sinA * a - G.cosA * b; return [(G.S * (G.cosA * a - G.sinA * b)) / k, G.S / Math.abs(k)]; };
    // (none less high than the print's end: along the middle of the edge there were three times as many as at its ends, and its last three rows lighter by 11 of L*)
    for (const l of lines) assert.ok(top(l.n)[1] > 0.94 * sc.tiles.leastPx, `${said}: a line is listed that stands ${top(l.n)[1].toFixed(2)} px over the edge, and the print ends at ${sc.tiles.leastPx.toFixed(2)}`);
    const known = new Set(lines.flatMap((l) => [near(l.n), near(l.n.map((c) => -c))]));
    for (const l of whole.lines) {
      const [x, y] = top(l.n);
      if (!(Math.min(G.S, y) > end && Math.abs(x) < W / 2)) continue;
      asked++;
      assert.ok(known.has(near(l.n)) || lines.some((q) => Math.abs(q.n[0] * l.n[0] + q.n[1] * l.n[1] - q.n[2] * l.n[2]) > 1 - 1e-6 && Math.abs(q.n[0] * l.n[0] + q.n[1] * l.n[1] - q.n[2] * l.n[2]) < 1 + 1e-6), `${said}: a line is not listed that stands ${y.toFixed(1)} px over the edge`);
    }
    assert.ok(asked > atLeast, `${said}: ${asked} stretches and lines`);
  }
  setUhpViewport(null);
});

// (Until 24 Dec 2026 a hand of 24 pictures over o2, its handle twisted by a quarter, saw 53 of its lines go out and 53 come in: marks-kept.test.js, the closed line of a handle.)
test('under a hand no line of a handle with a Twist goes out of the picture or comes into it but over its edge', () => {
  const out = [0, 0, 0];
  /** The most px that a unit has at any place of the line that the picture shows. (4.8 from the middle and farther there are 40 at none.) */
  const shows = ({ G, W, H }, [a, b, c]) => { if (Math.abs(c) > 60) return 0; const w = Math.sqrt(1 + c * c), h = Math.hypot(a, b); let most = 0; for (let k = -36; k <= 36; k++) { const ch = Math.cosh(k / 6), sh = Math.sinh(k / 6); projectInto(G, [(ch * a * c) / w - (sh * b) / h, (ch * b * c) / w + (sh * a) / h, ch * w], out); if (out[0] >= 0 && out[0] <= W && out[1] >= 0 && out[1] <= H && out[2] > most) most = out[2]; } return most; };
  for (const [sig, chart, tw] of [['o2', 'band', 0.25], ['o3', 'uhp', -0.4], ['oo', 'band', 0.3], ['o22', 'uhp', 0.5]]) {
    const v = quotient(sig, chart, IPAD, { marks: true, tw }), of = (list, n) => list.some((q) => Math.abs(Math.abs(mdot(q, n)) - 1) < 1e-5), said = `${sig} on the ${chart}, twisted by ${tw}`;
    let was = null, through = 0;
    for (let k = 0; k <= 24; k++) {
      const S = mul(rot(0.8 + 0.5 * Math.floor(k / 12)), mul(tx(20 / v.G.S), rot(-0.8 - 0.5 * Math.floor(k / 12)))), back = inv(S);
      if (k) v.step(S);
      const sc = v.make(true), now = sc.lines.map((l) => [...l.n]);
      assert.ok(sc.tiles instanceof Stars, said);
      // (told where a unit has 40 px and more, so that the edge has no say)
      if (was) {
        for (const n of was.map((l) => apply(S, l))) if (shows(v, n) > 45) { through++; assert.ok(of(now, n), `${said}, picture ${k}: a line went out that runs through it`); }
        for (const n of now) if (shows(v, n) > 45 && shows(v, apply(back, n)) > 45) assert.ok(of(was, apply(back, n)), `${said}, picture ${k}: a line came in that ran through the last one`);
      }
      was = now;
    }
    assert.ok(through > 150, `${said}: ${through} lines`);
  }
  setUhpViewport(null);
});

test('whoever asks for more has the scene with its tiles and all that stands in them: a thing chosen, the scissors, a slider, a place asked for', () => {
  const told = (more, args = [true]) => quotient('642', 'band', IPAD, more).make(...args);
  assert.ok(told({}).tiles instanceof Stars && told({}).cones.length === 0);
  for (const page of [{ choice: { sel: [{ f: 0 }], active: null, pv: null } }, { layout: { mainTab: 'pattern', decomposing: true } }, { hand: { probe: { id: 1 } } }]) assert.ok(!(told({ page }).tiles instanceof Stars), JSON.stringify(page));
  for (const marks of [false, true]) assert.ok(!(told({ marks }, [true, false, true]).tiles instanceof Stars), 'under a slider');
  const whole = told({}, [false, true]);
  assert.ok(!(whole.tiles instanceof Stars) && whole.cones.length > 0, 'whole');
  setUhpViewport(null);
});

test('a star\'s sheet is its tiles\' sheets, each where it lies: every piece and every line once, in the ink that the tile would have', () => {
  for (const [sig, print] of [['642', subtilingOf], ['*642', subtilingOf], ['3333', subtilingOf], ['23i', subtilingOf], ['3333', (m) => pantsOf(m, 'own')], ['2223', subtilingOf]]) {
    const m = makeModel(sig), collar = print(m), { stars } = starsOf(m.geo), list = starSheetsOf(collar, stars), back = collar.byPar | 0;
    assert.ok(list, sig);
    stars.forEach(({ tiles }, k) => {
      const parts = tiles.map((t) => ({ t, sheet: collar[back && t.par ? t.y + back : t.y]?.length ? sheetOf(collar[back && t.par ? t.y + back : t.y]) : null })).filter((q) => q.sheet), star = list[k];
      if (!parts.length) { assert.equal(star, null); return; }
      const name = `${sig}, star ${k}`;
      const inkAt = (sheet, i, j, over) => sheet.inks[over ? j : i].hex, middle = (P, M) => { const s = P.reduce((a, p) => { const q = M ? apply(M, p) : p; return [a[0] + q[0], a[1] + q[1], a[2] + q[2]]; }, [0, 0, 0]), w = Math.sqrt(s[2] ** 2 - s[0] ** 2 - s[1] ** 2); return [s[0] / w, s[1] / w, s[2] / w]; };
      assert.equal(star.pieces.length, parts.reduce((n, q) => n + q.sheet.pieces.length, 0), name);
      assert.equal(star.lines.length, parts.reduce((n, q) => n + q.sheet.lines.length, 0), name);
      for (const over of [false, true]) {
        // (a star that is a mirror image wears its second inks: and so would each of its tiles, turned over once more)
        const want = parts.flatMap(({ t, sheet }) => sheet.pieces.map((p) => ({ at: middle(p.rim.map((e) => e.from), t.at), hex: inkAt(sheet, p.ink, p.flip, (det(t.at) < 0) !== over), area: p.area })));
        for (const p of star.pieces) {
          const c = middle(p.rim.map((e) => e.from)), i = want.findIndex((q) => dist(q.at, c) < 1e-4);
          assert.ok(i >= 0, `${name}: a piece that no tile has`);
          assert.ok(inkAt(star, p.ink, p.flip, over) === want[i].hex && Math.abs(p.area - want[i].area) < 1e-6, `${name}: a piece is ${inkAt(star, p.ink, p.flip, over)} and not ${want[i].hex}`);
          want.splice(i, 1);
        }
        assert.equal(want.length, 0, name);
      }
    });
  }
});

// (test/chain-gl-sheets.test.js asks the same three of lists of tiles. Until the evening of 24 Dec 2026 nothing asked them of a list of stars: with every star cut by a sixteenth of its scale, or its
// ball a fifth as wide, which left a third of 237's half-plane bare, all the tests passed)
test('of a list of stars every one that shows is drawn once, by a mesh of its own, no chord of which stands off its side by more than a fifth of a pixel, or two fifths where the star is small', () => {
  const off = [0, 0], p = [0, 0, 0], q = [0, 0, 0], c = [0, 0, 0];
  for (const [sig, chart, size = IPAD] of [['642', 'band'], ['237', 'uhp'], ['335', 'disc'], ['2223', 'band'], ['*642', 'uhp', PHONE], ['642', 'klein'], ['23i', 'band'], ['3333', 'uhp'], ['2,3,11', 'disc']]) {
    const v = quotient(sig, chart, size), { G, W, H } = v, said = `${sig} on the ${chart}`;
    v.make(false); v.step(along(0.7, 0.33));
    const list = v.step(along(0.7, 0.02)), sheets = starSheetsOf(v.collar, list.stars), { fills } = painted(v, list), at = new Map(), nine = new Float32Array(9), key = (T) => { writeInstMat3(nine, 0, T, chart === 'uhp' ? G : null); return nine.join(' '); };
    for (let i = 0; i < list.n; i++) if (sheets[list.kind[i]]) { const T = list.place.slice(9 * i, 9 * i + 9); at.set(key(T), { T, sheet: sheets[list.kind[i]], drawn: 0, many: 0 }); }
    for (const { many, places } of fills) for (const place of places()) { const star = at.get(place.join(' ')); assert.ok(star, `${said}: something is drawn where no star stands`); star.drawn++; star.many = many; }
    const looked = new Map(), inside = (x) => x[0] > 0 && x[0] < W && x[1] > 0 && x[1] < H, there = (T, u, to) => projectInto(G, apply(T, u), to);
    let shown = 0, chords = 0;
    for (const { T, sheet, drawn, many } of at.values()) {
      // (does any corner or middle of its sides show, where a unit has 2 px and more?)
      const shows = sheet.pieces.some(({ rim }) => rim.some((e) => { there(T, e.from, p); if (inside(p) && p[2] > 2) return true; there(T, e.side.at((e.t0 + e.t1) / 2), p); return inside(p) && p[2] > 2; }));
      assert.ok(drawn === 1 || (!shows && !drawn), `${said}: a star that ${shows ? 'shows' : 'does not show'} is drawn ${drawn} times`);
      if (shows) shown++;
      if (!drawn || !shows) continue;
      // (in Klein's chart the pieces are their corners. Of each kind and fineness a dozen stars are measured, the nearest)
      const l = chart === 'klein' ? 0 : Array.from({ length: sheet.most + 1 }, (_, k) => k).find((k) => indexAt(sheet, k).fills === many), group = `${sheets.indexOf(sheet)} ${l}`;
      assert.ok(l !== undefined, `${said}: a star is drawn with ${many} numbers, no mesh of its own`);
      if (!looked.has(group)) looked.set(group, []);
      looked.get(group).push({ T, sheet, l, px: 2 * Math.max(...sheet.pieces.flatMap(({ rim }) => rim.map((e) => (there(T, e.from, p), p[2])))) });
    }
    if (chart !== 'klein') for (const of of looked.values()) for (const { T, sheet, l, px } of of.sort((a, b) => b.px - a.px).slice(0, 12)) for (const { rim } of sheet.pieces) for (const e of rim) {
      const n = Math.max(1, Math.ceil(e.size / stepAt(sheet, l) - 1e-9)), on = (k) => e.side.at(e.t0 + ((e.t1 - e.t0) * k) / n);
      for (let k = 0; k < n; k++) {
        there(T, on(k), p); there(T, on(k + 1), q); there(T, on(k + 0.5), c);
        if (!inside(c)) continue;
        chords++;
        const far = (2 * Math.abs((q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]))) / Math.hypot(q[0] - p[0], q[1] - p[1]), small = sheet.many && px < 160 ? 1 : 0;
        off[small] = Math.max(off[small], far);
        assert.ok(far < (small ? 0.41 : 0.205), `${said}: a chord of a ${sheet.many ? 'star' : 'tile'} that has ${px.toFixed(0)} pixels to the unit stands ${far.toFixed(2)} of the screen's pixels off its side at ${c[0].toFixed(0)}, ${c[1].toFixed(0)}`);
      }
    }
    // (the sheet of a tile that runs into a cusp ends at the disc that fills it, chain-gl-cusps.js: the long sides of its arm are none of its own since Mon 28 Dec 2026)
    assert.ok(shown > 100 && (chart === 'klein' || chords > (sig === '23i' ? 1000 : 5000)), `${said}: ${shown} stars show, ${chords} chords`);
  }
  assert.ok(off[0] > 0.15 && off[1] > 0.25, `the farthest off: ${off}`);
  setUhpViewport(null);
});

test('while a hand moves a list of stars nothing is made for the card: every fineness that they can come to need is made at rest', () => {
  for (const [sig, chart] of [['642', 'band'], ['237', 'uhp'], ['3333', 'band'], ['642', 'disc'], ['335', 'klein'], ['24i', 'band'], ['234567', 'band'], ['oooo', 'uhp']]) {
    const v = quotient(sig, chart);
    painted(v, v.make(false).tiles, (draw, did) => {
      const was = did.made;
      for (let i = 1; i <= 8; i++) assert.ok(draw(v.step(along(0.4 * i, 0.16))).fills.length > 0);
      assert.equal(did.made, was, `${sig} on the ${chart}: ${did.made - was} buffers were made under a drag`);
    });
  }
  setUhpViewport(null);
});

test('one page goes from shape to shape and from surface to surface, and its stars with it; and before the pane has told its window, or while that is another chart\'s, all of it is the tiler\'s', () => {
  /** Does every place of the picture lie on a tile of its list? */
  const whole = (v, said) => {
    const list = v.make(false).tiles, has = known(list), { G, W, H, m } = v;
    assert.ok(list instanceof Stars, `${said}: not told by the star`);
    let asked = 0;
    for (let i = 0; i < 40; i++) { const u = unproject(G, (W * ((7 * i) % 40 + 0.5)) / 40, (H * (i + 0.5)) / 40), t = u && scaleMax(G, u.p) > 6 && locate(m.geo, u.p, null, 20000); if (t) { asked++; assert.ok(has(t.y, t.par, mul(t.M, m.geo.C[t.y])), `${said}: a place has no tile`); } }
    assert.ok(asked > 15, `${said}: ${asked} places`);
  };
  for (const [sig, chart, next] of [['3333', 'band', 'ooo'], ['642', 'uhp', '237'], ['2223', 'uhp', '433'], ['642', 'disc', '335']]) {
    const v = quotient(sig, chart), first = v.m, said = `${sig} on the ${chart}`;
    whole(v, said);
    for (const len of [1.4, 2.6]) {
      if (!cutsOf(first).length) break;
      // (under the slider its pictures are the tiler's)
      for (let k = 1; k <= 3; k++) { setLen(first, cutsOf(first)[0].id, len - 0.3 + 0.1 * k); v.wear(first); assert.ok(!(v.make(true, false, true).tiles instanceof Stars), `${said}, under a slider`); }
      whole(v, `${said}, its first cut ${len} long`);
      v.step(along(1, 0.2)); whole(v, `${said}, ${len} long, and moved`);
    }
    const other = makeModel(parseSignature(next)); if (chart === 'band') standOnBand(other);
    v.wear(other); whole(v, `${next} after ${sig} on the ${chart}`);
    v.step(along(2, 0.3)); whole(v, `${next} after ${sig} on the ${chart}, moved`);
    v.wear(first); whole(v, `${said} again`);
  }
  for (const chart of ['band', 'uhp']) for (const marks of [false, true]) for (const window of [null, chart === 'uhp' ? 'band' : 'uhp']) {
    const v = quotient('642', chart, IPAD, { marks });
    if (window) quotient('642', window).make(false); else setUhpViewport(null);
    const { tiles, cones } = v.build(false), said = `the ${chart}, marks ${marks ? 'shown' : 'off'}, ${window ? `the window of the ${window}` : 'no window'}`;
    assert.ok(Array.isArray(tiles) && tiles.length > 500 && (cones.length > 0) === marks, `${said}: ${tiles && tiles.length} tiles, ${cones.length} marks`);
    assert.ok(v.make(false).tiles instanceof Stars, `${said}: and when it is told`);
  }
  setUhpViewport(null);
});

test('a quick stroke over a print that is laid by tiles is no hard motion on the band and the half-plane, as it is none in the disc: it moves at full size; and under the Clocks and the Weave, which want no layer, the one that the Quotient left says nothing', () => {
  const asked = globalThis.requestAnimationFrame, timers = [globalThis.setTimeout, globalThis.clearTimeout];
  globalThis.requestAnimationFrame = () => 1; globalThis.setTimeout = () => 0; globalThis.clearTimeout = noop;
  try {
    for (const chart of ['band', 'uhp', 'disc']) for (const [laid, kind] of [[true, 'quotient'], [true, 'pants'], [false, 'chain'], ...['jets', 'clocks', 'scrolls', 'draw', 'weave'].map((kind) => [true, kind])]) {
      const fluid = kind === 'jets';
      const heard = [], m = makeModel(parseSignature('642'));
      const lod = createPageLod({
        page: { pane: { dirty2: false, collar: Object.assign([], laid ? { byTile: true } : null) }, view: { m, chartKind: chart, movedAt: 0 }, print: { kind }, figure: { phases: [] }, hand: {} },
        fluid: { setOverlayDirty: noop }, playCtrl: { getPlay: () => null }, camAcc: { frame: {} }, disc: { invalidateSize: noop, moving: no, holding: yes, Rpx: () => 420, renderPath: () => 'chain-gl' },
        governor: { snapshot: () => ({ tier: 0, isTouch: true, gpuClass: 'tablet_high', mode: 'auto' }), noteMotion: (_t, o) => heard.push(o.hardMotion), noteRest: noop }, fluidy: () => fluid, activeChart: () => chart,
      });
      for (let i = 0; i < 8; i++) lod.noteMotion(1000 + 16 * i, { stepSec: 1 / 60 }, m, { X: { br: 3, bi: 2, k: 0 }, open: 1 / 60 });
      assert.equal(heard.at(-1), chart !== 'disc' && kind !== 'quotient' && kind !== 'pants', `${chart}, ${kind}${laid ? ', a layer of tiles in hand' : ''}`);
    }
  } finally { globalThis.requestAnimationFrame = asked; [globalThis.setTimeout, globalThis.clearTimeout] = timers; }
});
