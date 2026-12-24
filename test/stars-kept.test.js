// stars-kept.test.js — the tiles of the Quotient and the Pants, told by the star and kept from picture to picture (src/stars-kept.js), as
// the page's scene builder hands them to the painter while a hand moves the picture. His note of Wed 23 Dec 2026, 17:42, of 642 on the
// band, on the iPad: "I'm scrolling down in the band view for 642, and it's not meeting the 60 fps. It's jumpy." Every picture walked
// 11,900 tiles there. What must not come of a shorter list is another picture: so each place that shows is asked for the tile it lies in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, shift, settle, rootAt, featuresOf, standAt, ROOT_NEAR } from '../src/model.js';
import { createSceneHelper } from '../src/page-scene.js';
import { createPageLod } from '../src/page-lod.js';
import { setUhpViewport, protoStats } from '../src/pattern.js';
import { chartGeom, cornerRadius, projectInto, scaleMax, unproject, viewRadius } from '../src/chart.js';
import { locate } from '../src/tile-locate.js';
import { standOnBand } from '../src/band-line.js';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { starsOf, Stars } from '../src/stars-kept.js';
import { sheetOf, starSheetsOf } from '../src/tile-sheet.js';
import { cusped, funnelled } from '../src/tree.js';
import { I3, apply, det, dist, matDiff, mul, rot, tx, triArea } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';
import { pick } from '../tools/lib/devices.mjs';

// (his screens have two pixels to a point: the band ends by the pixels, page-scene-reach.js)
globalThis.window = { devicePixelRatio: 2 };

const no = () => false, yes = () => true, noop = () => {};
const IPAD = pick('ipad-chrome')[0].viewport, PHONE = pick('pixel-10')[0].viewport;
/** Every hyperbolic surface of the page's own lists that is made of pairs of pants (a bare tube's print is laid by its waist). */
const HYPERBOLIC = precoded().filter((sig) => { const p = parseSignature(sig), m = p && p.orders && makeModel(p); return m && m.kind === 'H' && !m.st.elementary; });
/** (a toss that is the same on every run) */
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** The page as far as the scene's builder asks it, in the Quotient with the group's marks off, on a picture of W by H px. */
function quotient(sig, chart, { width: W, height: H } = IPAD, { zoom = 1, print = subtilingOf, marks = false, page: more = {} } = {}) {
  const m = makeModel(parseSignature(sig));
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
  const make = (moving, whole = false, sliding = false) => { tellWindow(); end = buildSceneForCurrent(null, sliding, moving, false, false, whole).rFade; return sc; };
  return { sig, chart, m, G, W, H, page, collar, make, get end() { return end; }, step(S) { shift(m, S); if (!(rootAt(m)[2] < ROOT_NEAR)) settle(m); page.view.moves++; return make(true).tiles; } };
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

test('while the picture moves, every place of it lies on a tile of the list, on every surface with no open end, in every chart, to the corners', () => {
  const toss = tosses(5);
  let asked = 0, thin = 0;
  const views = HYPERBOLIC.map((sig) => [sig, 'band', IPAD]).concat(['642', '237', '*642', '3333', 'oo', '23i', 'iii', '2223', '23×', 'o2'].flatMap((sig) => [[sig, 'uhp', IPAD], [sig, 'band', PHONE], [sig, 'uhp', PHONE], [sig, 'disc', IPAD], [sig, 'klein', IPAD], [sig, 'log', IPAD]]));
  for (const [sig, chart, size] of views) {
    const v = quotient(sig, chart, size), { m, G, W, H } = v;
    if (funnelled(m.st)) { assert.ok(!(v.make(false).tiles instanceof Stars), `${sig}: a surface with an open end is told by its tiles`); continue; }
    let tiles = v.make(false).tiles, first = tiles.length;
    assert.ok(tiles instanceof Stars && first > 0, `${sig} on the ${chart}`);
    const arms = cusped(m.st), dir = 6 * toss();
    for (let k = 1; k <= 10; k++) {
      const a = dir + 2 * Math.floor(k / 4);
      tiles = v.step(mul(rot(a), mul(tx(0.03 + 0.25 * toss()), rot(-a))));
      if (k % 5) continue;
      const has = known(tiles), round = chart === 'disc' || chart === 'klein' || chart === 'log';
      for (let i = 0; i < 80; i++) {
        // (over all of it, along its edges, and at its two sides)
        const x = i % 5 === 1 ? (toss() < 0.5 ? 0.5 : W - 0.5) : W * toss(), y = i % 2 ? (toss() < 0.5 ? 9 * toss() : H - 9 * toss()) : H * toss(), u = unproject(G, x, y);
        // (a round picture is let go toward its end: chain-gl-insts.js, setFadeZUniform)
        if (!u || (round ? dist(u.p, [0, 0, 1]) > v.end - 0.35 : scaleMax(G, u.p) < 1.02 * tiles.leastPx)) continue;
        const t = locate(m.geo, u.p, null, 20000);
        if (!t) continue;
        asked++;
        if (has(t.y, t.par, mul(t.M, m.geo.C[t.y]))) continue;
        // (by a cusp an arm may be missing that is thinner than the px of a unit where the list ends)
        thin++;
        assert.ok(arms && scaleMax(G, u.p) < 14, `${sig} on the ${chart}, ${W} by ${H}, picture ${k}: no tile at ${x.toFixed(0)}, ${y.toFixed(1)}`);
      }
    }
    assert.ok(tiles.length < 1.6 * first + 200, `${sig} on the ${chart}: ${first} tiles at first, and ${tiles.length} after the way`);
  }
  assert.ok(asked > 9000 && thin < 0.02 * asked, `${thin} thin arms of ${asked} places`);
  setUhpViewport(null);
});

test('a list is short: on every surface a moving picture of the band asks of the script a fraction of the 11,900 copies that his 642 did, and gives the card no more tiles than the print has pieces to be told apart', () => {
  for (const sig of HYPERBOLIC) {
    const v = quotient(sig, 'band'), tiles = v.make(true).tiles;
    if (!(tiles instanceof Stars)) continue;
    assert.ok(tiles.n < 4000, `${sig}: ${tiles.n} copies`);
    assert.ok(tiles.length < 32000, `${sig}: ${tiles.length} tiles`);
  }
  // (his view, at two pixels to a point)
  const his = quotient('642', 'band').make(true).tiles;
  assert.ok(his.n < 2000 && his.n > 900, `642: ${his.n} stars`);
  setUhpViewport(null);
});

test('the picture is one at rest and in motion: the same list as the hand takes hold, and after it has let go no more than sways in and out', () => {
  for (const [sig, chart] of [['642', 'band'], ['237', 'uhp'], ['3333', 'band'], ['238', 'disc'], ['23i', 'band']]) {
    const v = quotient(sig, chart), places = (list) => [...list].map(({ y, par, Mc: c }) => `${y}/${par} ${(c[2] / c[8]).toFixed(5)} ${(c[5] / c[8]).toFixed(5)}`).sort().join('|');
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

test('zoomed in and out again, and in a window of another size, the list is the picture\'s', () => {
  for (const zoom of [1.3, 3, 11]) for (const chart of ['band', 'uhp', 'disc']) {
    const v = quotient('642', chart, IPAD, { zoom }), { m, G, W, H } = v, toss = tosses(3);
    let tiles = v.make(false).tiles;
    for (let k = 0; k < 6; k++) tiles = v.step(mul(rot(0.4), mul(tx(0.05), rot(-0.4))));
    const has = known(tiles);
    let asked = 0;
    for (let i = 0; i < 200; i++) {
      const x = W * toss(), y = H * toss(), u = unproject(G, x, y), t = u && scaleMax(G, u.p) > 6 && locate(m.geo, u.p, null, 20000);
      if (!t) continue;
      asked++;
      assert.ok(has(t.y, t.par, mul(t.M, m.geo.C[t.y])), `642 on the ${chart}, ${zoom} times: no tile at ${x.toFixed(0)}, ${y.toFixed(0)}`);
    }
    assert.ok(asked > 40, `${chart}, ${zoom} times: ${asked} places`);
  }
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
  // (a mirror that runs to a cusp may cross the picture from a copy whose middle is far out of it: all of it as before)
  for (const sig of ['*23i', '*iii']) for (const marks of [true, false]) assert.equal(quotient(sig, 'uhp', IPAD, { marks }).make(true).tiles instanceof Stars, !marks, `${sig}, marks ${marks ? 'shown' : 'off'}`);
  setUhpViewport(null);
});

test('the mirrors and the lines over the print go as far to the edge as it does: on ∗642 they had ended 6 px before it, and left a dark strip there', () => {
  const near = (c) => c.map((v) => Math.round(1e4 * v)).join(' '), half = (a, b) => { const s = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; return [s[0] / s[2], s[1] / s[2]]; };
  for (const [sig, chart, atLeast] of [['*642', 'band', 6000], ['*642', 'uhp', 3000], ['*238', 'band', 9000], ['3*22', 'band', 1000], ['o2', 'band', 100], ['23×', 'band', 100]]) {
    const v = quotient(sig, chart, IPAD, { marks: true }), { G, W } = v, S = mul(rot(0.9), mul(tx(0.08), rot(-0.9)));
    v.make(false);
    for (let k = 0; k < 12; k++) v.step(S);
    const sc = v.make(true), end = 1.05 * sc.tiles.leastPx, segs = [...sc.segs], lines = sc.lines, whole = v.make(false, true), at = new Map(), said = `${sig} on the ${chart}`;
    const key = ([x, y]) => `${Math.floor(500 * x)} ${Math.floor(500 * y)}`, has = (c) => { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const q of at.get(`${Math.floor(500 * c[0]) + i} ${Math.floor(500 * c[1]) + j}`) || []) if (Math.hypot(q[0] - c[0], q[1] - c[1]) < 1e-5) return true; return false; };
    for (const [a, b] of segs) { const c = half(a, b); if (!at.has(key(c))) at.set(key(c), []); at.get(key(c)).push(c); }
    let asked = 0;
    for (const [a, b] of whole.segs) {
      const out = [0, 0, 0], x = [a, b].map((p) => (projectInto(G, p, out), out[0]));
      if (!(Math.min(scaleMax(G, a), scaleMax(G, b)) > end && Math.max(...x) > 0 && Math.min(...x) < W)) continue;
      asked++;
      assert.ok(has(half(a, b)), `${said}: a stretch of mirror is not listed at ${scaleMax(G, a).toFixed(1)} px a unit`);
    }
    // (a line runs nearest the band's own at the foot of the line that crosses both)
    const known = new Set(lines.flatMap((l) => [near(l.n), near(l.n.map((c) => -c))]));
    if (chart === 'band') for (const l of whole.lines) {
      const t = Math.atanh(Math.max(-0.999999, Math.min(0.999999, l.n[0] / l.n[2])));
      if (!(G.S / Math.max(1, Math.abs(l.n[1])) > end && Math.abs(t) * G.S < W / 2)) continue;
      asked++;
      assert.ok(known.has(near(l.n)) || lines.some((q) => Math.abs(q.n[0] * l.n[0] + q.n[1] * l.n[1] - q.n[2] * l.n[2]) > 1 - 1e-6 && Math.abs(q.n[0] * l.n[0] + q.n[1] * l.n[1] - q.n[2] * l.n[2]) < 1 + 1e-6), `${said}: a line is not listed that comes to ${(G.S / Math.max(1, Math.abs(l.n[1]))).toFixed(1)} px a unit`);
    }
    assert.ok(asked > atLeast, `${said}: ${asked} stretches and lines`);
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
      const name = `${sig}, star ${k}`, area = (T, P) => { let a = 0; for (let i = 0; i < T.length; i += 3) a += Math.abs(triArea(P[T[i]], P[T[i + 1]], P[T[i + 2]])); return a; };
      const inkAt = (sheet, i, j, over) => sheet.inks[over ? j : i].hex, middle = (P, M) => { const s = P.reduce((a, p) => { const q = M ? apply(M, p) : p; return [a[0] + q[0], a[1] + q[1], a[2] + q[2]]; }, [0, 0, 0]), w = Math.sqrt(s[2] ** 2 - s[0] ** 2 - s[1] ** 2); return [s[0] / w, s[1] / w, s[2] / w]; };
      assert.equal(star.pieces.length, parts.reduce((n, q) => n + q.sheet.pieces.length, 0), name);
      assert.equal(star.lines.length, parts.reduce((n, q) => n + q.sheet.lines.length, 0), name);
      for (const over of [false, true]) {
        // (a star that is a mirror image wears its second inks: and so would each of its tiles, turned over once more)
        const want = parts.flatMap(({ t, sheet }) => sheet.pieces.map((p) => ({ at: middle(p.P, t.at), hex: inkAt(sheet, p.ink, p.flip, (det(t.at) < 0) !== over), area: area(p.T, p.P) })));
        for (const p of star.pieces) {
          const c = middle(p.P), i = want.findIndex((q) => dist(q.at, c) < 1e-4);
          assert.ok(i >= 0, `${name}: a piece that no tile has`);
          assert.ok(inkAt(star, p.ink, p.flip, over) === want[i].hex && Math.abs(area(p.T, p.P) - want[i].area) < 1e-6, `${name}: a piece is ${inkAt(star, p.ink, p.flip, over)} and not ${want[i].hex}`);
          want.splice(i, 1);
        }
        assert.equal(want.length, 0, name);
      }
    });
  }
});

test('a quick stroke over a print that is laid by tiles is no hard motion on the band and the half-plane, as it is none in the disc: it moves at full size', () => {
  const asked = globalThis.requestAnimationFrame, timers = [globalThis.setTimeout, globalThis.clearTimeout];
  globalThis.requestAnimationFrame = () => 1; globalThis.setTimeout = () => 0; globalThis.clearTimeout = noop;
  try {
    for (const chart of ['band', 'uhp', 'disc']) for (const [laid, fluid] of [[true, false], [false, false], [true, true]]) {
      const heard = [], m = makeModel(parseSignature('642'));
      const lod = createPageLod({
        page: { pane: { dirty2: false, collar: Object.assign([], laid ? { byTile: true } : null) }, view: { m, chartKind: chart, movedAt: 0 }, print: { kind: fluid ? 'jets' : 'quotient' }, figure: { phases: [] }, hand: {} },
        fluid: { setOverlayDirty: noop }, playCtrl: { getPlay: () => null }, camAcc: { frame: {} }, disc: { invalidateSize: noop, moving: no, holding: yes, Rpx: () => 420, renderPath: () => 'chain-gl' },
        governor: { snapshot: () => ({ tier: 0, isTouch: true, gpuClass: 'tablet_high', mode: 'auto' }), noteMotion: (_t, o) => heard.push(o.hardMotion), noteRest: noop }, fluidy: () => fluid, activeChart: () => chart,
      });
      for (let i = 0; i < 8; i++) lod.noteMotion(1000 + 16 * i, { stepSec: 1 / 60 }, m, { X: { br: 3, bi: 2, k: 0 }, open: 1 / 60 });
      const hard = chart !== 'disc' && (!laid || fluid);
      assert.equal(heard.at(-1), hard, `${chart}, ${laid ? 'laid by tiles' : 'not laid by tiles'}${fluid ? ', the Jets over it' : ''}`);
    }
  } finally { globalThis.requestAnimationFrame = asked; [globalThis.setTimeout, globalThis.clearTimeout] = timers; }
});
