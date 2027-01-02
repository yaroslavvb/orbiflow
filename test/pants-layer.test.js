// pants-layer.test.js — the "Pants" layer (src/pants-print.js) and its ready-made cuts (src/pants-cuts.js).
//
// His ask of Sat 19 Dec 2026: "Add the pairs of pants view from Klein's surface, and also add extra control (similar
// to how jets have a control) to let me choose between different pairs of pants". What is held here: a ready-made
// cut is the SAME surface and the same pattern in other pairs of pants; the pieces the layer lays in each of the
// surface's own tiles add up to the tile; the picture keeps the surface's symmetry; the strands are ones the painters'
// smooth curve cannot overshoot; the cut is in the address; and Klein's surface, as the page opens it, is Klein's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeModel, decode, parseSignature, cutsOf, piecesOf, pan, settle, setLen, setTw } from '../src/model.js';
import { classifySignature } from '../src/signature.js';
import { checkState, geometry, cloneState, inCollar } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesWithin } from '../src/tile-walk.js';
import { landmarks, cut, WALK_MAX } from '../src/carve.js';
import { apply, mul, inv, mdot, det, dist, I3 } from '../src/hyp.js';
import { printOf } from '../src/prints.js';
import { PANTS_CUTS, PANTS_WALK, pantsCutState, pantsCutNames, cutSignature, sameCuts, hasPants, cuttablePieces } from '../src/pants-cuts.js';
import { pantsOf, pantsInfo, pantsColours, clipConvex, clipSegment, clipCuff, areaOf, PANTS_PALETTE, PANTS_INK, HORN } from '../src/pants-print.js';
import { buildHypFillMeshData } from '../src/chain-gl-geom.js';
import { subdivideH2 } from '../src/smooth.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { createPageAsk } from '../src/page-ask.js';
import { noPrintOn } from '../src/print-on.js';
import { build } from '../src/figure-layout.js';
import { FAMOUS } from '../src/famous-data.js';
import { pageSrc, uiSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93595_0.375_1_o0/3.93595_0.375_2_o1/3.93595_0.375_3_o2/3.93595_0.375_0/3.93595_0.375_0/3.93595_0.375_0';

/** The filled pieces of one entry, and their area. */
const fillsOf = (entry) => entry.filter((s) => s.look === 'fill');
const areaIn = (entry) => fillsOf(entry).reduce((a, s) => a + areaOf(s), 0);
/** What a tile's own pieces must add up to: its hexagon, less the cusps' horns beyond HORN (half of e^-HORN each). */
const tileArea = (H) => (H.flat ? 0 : H.area - 0.5 * Math.exp(-HORN) * H.end.filter((e) => e.kind === 'cusp').length);

function assertStrands(out, label) {
  for (let k = 0; k < out.length; k++) {
    const entry = out[k];
    assert.ok(entry && entry.strands === true && Number.isFinite(entry.reach), `${label}[${k}]: an entry of strands`);
    for (const s of entry) {
      assert.ok(Array.isArray(s) && s.length >= (s.open ? 2 : 3), `${label}[${k}]: points enough`);
      for (const p of s) assert.ok(p.length === 3 && p.every(Number.isFinite), `${label}[${k}]: finite points`);
      assert.match(s.color, /^#[0-9A-Fa-f]{6}$/, `${label}[${k}]: a colour of its own`);
      assert.equal(s.flipColor, s.color, `${label}[${k}]: the same colour in a mirrored copy (the tone is the tile's, not the copy's)`);
      assert.ok(s.look === 'fill' ? !s.open : s.open && (s.look === 'plain' || s.look === 'edge'), `${label}[${k}]: a filled piece, a cut's line, or a mirror's thin one`);
    }
  }
}

test('the names of the cuts, and where the layer is listed', () => {
  assert.deepEqual([...PANTS_CUTS], ['own', 'linked', 'paired', 'chain', 'chain2', 'cross', 'across']);
  assert.ok(PANTS_WALK < WALK_MAX / 4, 'a ready-made cut may walk far less than a cut the hand asked for');
  const listed = (sig) => hasPants(makeModel(sig));
  for (const sig of ['ooo', 'oo', '3333', '237', '23∞', 'o*', '33x', 'fff', '*2223', '2*33', '*3*3']) assert.equal(listed(sig), true, `${sig} has pairs of pants to show`);
  for (const sig of ['632', '*532', 'o', '22*', '22', 'ff', 'f*', 'fx']) assert.equal(listed(sig), false, `${sig}: one piece or none, flat or round, or a bare tube: nothing for a cut to part`);
  // (the flat surfaces a cut parts in two have it since his note of the same evening: test/pants-flat.test.js)
  for (const sig of ['2222', '*2222', '2*22']) assert.equal(listed(sig), true, `${sig}: flat, and two pairs of pants`);
  for (const sig of ['*642', '*237', '*23∞']) assert.equal(listed(sig), false, `${sig}: a mirror's polygon that nothing cuts would be one colour from rim to rim`);
  // (his ask of Thu 24 Dec 2026, 20:11, for a pass over the page: the list had the Pants on 22f, and under them nothing but the funnel's tint)
  assert.equal(listed('22f'), false, '22f: its one pair of pants is squeezed onto its cuff, and has no ground');
  for (const sig of ['23f', '222f', '22ff', '2∞∞', '22222']) assert.equal(listed(sig), true, `${sig}: a pair of pants with ground, beside a squeezed one or by itself`);
  assert.deepEqual(pantsOf(makeModel('632')), [], 'and there the layer is nothing');
  assert.equal(pantsInfo(makeModel('*642')), null);
});

test('every hyperbolic surface of the catalogue: its own cut is two entries a pair of pants, and each tile\'s pieces are the tile', () => {
  const hyp = FAMOUS.entries.filter((e) => classifySignature(parseSignature(e.ascii)).kind === 'H');
  assert.ok(hyp.length >= 81);
  let shown = 0;
  for (const e of hyp) {
    const m = makeModel(e.ascii);
    const out = printOf(m, {}, 'pants');
    if (!hasPants(m)) { assert.deepEqual(out, [], `${e.sig}: not listed, nothing made`); continue; }
    shown++;
    const P = m.st.pants.length;
    assert.ok(out.byTile === true && out.byPar === P && out.length === 2 * P && out.cut === 'own', `${e.sig}: an entry for the front tiles and one for the back tiles of each of its ${P} pairs of pants`);
    assertStrands(out, e.sig);
    assert.ok(out.reduce((sum, entry) => sum + areaIn(entry), 0) > 0.1, `${e.sig}: listed, and so there is something to see`);
    for (let k = 0; k < 2 * P; k++) {
      const H = m.geo.hex[k % P], want = tileArea(H), got = areaIn(out[k]);
      assert.ok(Math.abs(got - want) < 2e-5 * (1 + want), `${e.sig}, tile ${k}: its pieces have the area ${got.toFixed(6)}, the tile ${want.toFixed(6)}`);
    }
    const info = pantsInfo(m, 'own');
    assert.ok(info && info.cut === 'own' && info.cuts[0] === 'own' && info.pants === P, `${e.sig}: what the page says of it`);
  }
  assert.ok(shown >= 60, `the layer is listed on ${shown} of them`);
});

test('a ready-made cut is the same surface: the pattern\'s own points stay where they are', () => {
  for (const sig of ['oo', 'ooo', '3333', '22222', 'o33', 'o∞∞∞', '2∞∞∞']) {
    const m = makeModel(sig), names = pantsCutNames(m), g0 = m.geo;
    // (points of the pattern that no cut moves, near the picture's middle: carve.js looks as far as it must for eight)
    let marks = [], R = 2.5;
    for (; R <= 7.5 && marks.length < 8; R += 1) marks = landmarks(m.st, g0, R);
    marks = marks.slice(0, 14);
    assert.ok(names[0] === 'own' && names.length >= 3, `${sig}: its own cut and two more at least (${names.join(', ')})`);
    assert.ok(marks.length >= 3, `${sig}: points of the pattern to compare`);
    for (const name of names.slice(1)) {
      const st = pantsCutState(m, name);
      assert.equal(checkState(st), null, `${sig}, ${name}: a state the tree takes`);
      assert.equal(st.pants.length, m.st.pants.length, `${sig}, ${name}: as many pairs of pants`);
      assert.ok(!sameCuts(cutSignature(st), cutSignature(m.st)), `${sig}, ${name}: other pairs of pants than its own`);
      const theirs = landmarks(st, geometry(st), R + 0.5, 4.5);
      for (const o of marks) {
        const twin = theirs.filter((q) => q.tag === o.tag).reduce((b, q) => Math.min(b, dist(o.p, q.p)), Infinity);
        assert.ok(twin < 2e-4, `${sig}, ${name}: the point ${o.tag} of the pattern is ${twin.toExponential(1)} from where it was`);
      }
    }
  }
});

/**
 * How far a cut is from being the surface's own pattern where the picture stands: the surface's own motions (those
 * that carry the tile it stands on onto its copies) must carry every tile of the cut onto a tile of the cut of the
 * same kind, middle onto middle. Infinity where one does not.
 */
function offPattern(m, stA, reach = 4.2) {
  const g0 = m.geo, r = m.st.root, R0i = inv(g0.M[r]), gA = geometry(stA);
  const motions = tilesWithin(g0, Math.cosh(reach)).filter((t) => t.y === r && t.par === 0).map((t) => mul(t.M, R0i)).filter((g) => Math.abs(g[8] - 1) > 1e-6).slice(0, 12);
  const tiles = tilesWithin(gA, Math.cosh(2.2)).filter((t) => !gA.hex[t.y].flat).slice(0, 6);
  let worst = 0;
  assert.ok(motions.length >= 4 && tiles.length >= 2, 'motions and tiles to try');
  for (const g of motions) for (const t of tiles) {
    const x = apply(g, apply(t.M, gA.hex[t.y].centre)), at = locate(gA, x, null, 30000);
    if (!at || at.y !== t.y || at.par !== t.par) return Infinity;
    worst = Math.max(worst, dist(apply(at.M, gA.hex[at.y].centre), x));
  }
  return worst;
}

test('a twist slider asks the scissors for nothing: the cut is made on the untwisted shape and the twists are given back, exactly', () => {
  // (the scissors alone refuse a cut round two handles' ends at some twists: between a quarter and a third of a turn
  // of a waist, and near two fifths. Made afresh at each twist, `linked` came and went as the slider moved.)
  const bare = makeModel('ooo'), names0 = pantsCutNames(bare);
  for (const [id, tw] of [[1, 0.2], [1, 0.28], [1, 0.4], [1, -0.31], [2, 0.44], [3, -0.12]]) {
    const m = makeModel('ooo');
    setTw(m, id, tw); setTw(m, id === 3 ? 1 : 3, 0.07);
    assert.deepEqual(pantsCutNames(m), names0, `ooo, the waist ${id} twisted by ${tw}: the same cuts as untwisted`);
    for (const name of names0.slice(1)) {
      const st = pantsCutState(m, name);
      assert.equal(checkState(st), null);
      const off = offPattern(m, st);
      assert.ok(off < 1e-4, `ooo, the waist ${id} twisted by ${tw}, ${name}: the surface's own motions keep the cut (off by ${off.toExponential(1)})`);
      const P = m.st.pants.length, out = pantsOf(m, name);
      for (let k = 0; k < 2 * P; k++) assert.ok(Math.abs(areaIn(out[k]) - tileArea(m.geo.hex[k % P])) < 5e-4, `and its pieces fill the tile ${k}`);
    }
  }
  // the made cut is kept while only twists change: the same tree, twisted
  const m = makeModel('ooo'), a = pantsCutState(m, 'linked');
  setTw(m, 2, 0.3);
  const b = pantsCutState(m, 'linked');
  assert.deepEqual(b.pants, a.pants, 'the same pairs of pants');
  for (const id of Object.keys(a.cuts)) assert.ok(Math.abs(a.cuts[id].len - b.cuts[id].len) < 1e-12, 'of the same lengths');
  assert.ok(Math.abs(b.cuts[2].tw - a.cuts[2].tw - 0.3) < 1e-9 || Math.abs(Math.abs(b.cuts[2].tw - a.cuts[2].tw - 0.3) - 1) < 1e-9, 'and the waist twisted by as much as the surface\'s (up to a whole turn)');
  // other surfaces: a cone point's surface, a handle with cone points, a cut the scissors made
  for (const sig of ['3333', 'o33', '22222']) {
    const s = makeModel(sig), vis = cutsOf(s).filter((c) => c.mir === undefined && c.cross === undefined);
    if (vis.length) setTw(s, vis[0].id, 0.37);
    for (const name of pantsCutNames(s).slice(1)) assert.ok(offPattern(s, pantsCutState(s, name)) < 1e-4, `${sig}, ${name}: the same pattern`);
  }
});

test('a ready-made cut laid in the surface\'s own tiles: the pieces of each tile are the tile, and there are more of them', () => {
  for (const sig of ['oo', 'ooo', 'oooo', '3333', '22222', 'o33', 'o∞∞∞', 'oof', '3*33']) {
    const m = makeModel(sig), P = m.st.pants.length, own = pantsInfo(m, 'own');
    for (const name of pantsCutNames(m).slice(1)) {
      const out = pantsOf(m, name), info = pantsInfo(m, name);
      assert.ok(out.cut === name && info.cut === name && out.length === 2 * P && out.byPar === P, `${sig}, ${name}: laid in the surface's own ${2 * P} kinds of tile`);
      assertStrands(out, `${sig} ${name}`);
      // (22222 is one pair of pants with area and two squeezed onto segments, in every cut: the pieces are the tiles there)
      assert.ok(info.pieces >= own.pieces, `${sig}, ${name}: no fewer pieces than tiles (${info.pieces})`);
      for (let k = 0; k < 2 * P; k++) {
        const want = tileArea(m.geo.hex[k % P]), got = areaIn(out[k]);
        assert.ok(Math.abs(got - want) < 5e-4 * (1 + want), `${sig}, ${name}, tile ${k}: its pieces have the area ${got.toFixed(6)}, the tile ${want.toFixed(6)}`);
      }
    }
  }
});

test('ooo: `linked` is the cut of the figure of Klein\'s surface (any two of its four pairs of pants share one cut), and the others are what they say', () => {
  const m = makeModel('ooo');
  assert.deepEqual(pantsCutNames(m), ['own', 'linked', 'chain', 'chain2', 'cross'], '`paired` is its own cut: each handle in a pair of pants of its own');
  const shared = (st) => { const n = st.pants.length, c = Array.from({ length: n }, () => new Array(n).fill(0)); const at = {}; st.pants.forEach((p, y) => p.forEach((e) => { if (e.c !== undefined) (at[e.c] = at[e.c] || []).push(y); })); for (const ys of Object.values(at)) if (ys.length === 2) { c[ys[0]][ys[1]]++; if (ys[0] !== ys[1]) c[ys[1]][ys[0]]++; } return c; };
  const k4 = shared(pantsCutState(m, 'linked'));
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) assert.equal(k4[a][b], a === b ? 0 : 1, 'linked: every two pairs of pants share exactly one cut, and none is glued to itself');
  const own = shared(m.st);
  assert.deepEqual([0, 1, 2].map((y) => own[y][y]), [1, 1, 1], 'its own: each handle\'s pair of pants is glued to itself along the waist');
  // (every cut keeps the three waists as they are: a handle's waist is a feature, there for good)
  for (const name of pantsCutNames(m)) { const st = pantsCutState(m, name); for (const id of [1, 2, 3]) assert.ok(st.cuts[id] && st.cuts[id].o === id - 1 && Math.abs(st.cuts[id].len - 2) < 1e-9, `${name}: the waist ${id} is kept`); }
  // a surface that is one pair of pants, or whose every piece is one, has nothing to choose
  for (const sig of ['237', 'fff', 'o*', '33x', '*2223', '2*33']) assert.deepEqual(pantsCutNames(makeModel(sig)), ['own'], `${sig}: its own cut alone`);
  assert.deepEqual(cuttablePieces(makeModel('*2223').st), [], 'a mirror\'s polygon is not cut afresh');
});

test('a cut the surface has not got is refused soon, and the layer then shows the surface\'s own', () => {
  // (oooo had none until Thu 24 Dec 2026: the cut is 11 long and could be made all along, but the check that the pattern had stayed where it was failed by its own rounding)
  assert.ok(pantsCutState(makeModel('oooo'), 'chain2'));
  const m = makeModel('ooooooo'), t0 = performance.now();
  assert.equal(pantsCutState(m, 'chain2'), null, 'ooooooo has no `chain2`: its ends are too far apart for the cut');
  assert.ok(performance.now() - t0 < 5000, `said within the walk it may take (${Math.round(performance.now() - t0)} ms; the scissors' own walk took 35 s)`);
  assert.ok(!pantsCutNames(m).includes('chain2'));
  const out = pantsOf(m, 'chain2');
  assert.equal(out.cut, 'own', 'asked for it, the layer shows the own cut');
  assert.equal(pantsOf(m, 'no-such-cut').cut, 'own');
  assert.equal(pantsCutState(m, 'no-such-cut'), null);
  // the scissors themselves still take their whole walk unless told otherwise
  assert.equal(WALK_MAX, 12000);
  assert.throws(() => cut(m.st, { c: 1, s: 0 }, { c: 4, s: 1 }, { walkMax: 5 }), /too far apart|no shortest arc/, 'a walk of five tiles finds nothing');
});

test('a slide of the picture makes nothing again, and the cut stays on the picture', () => {
  const m = makeModel('ooo');
  const a = pantsOf(m, 'linked'), stA = pantsCutState(m, 'linked');
  pan(m, [0, 0], [0.31, -0.22]); settle(m); pan(m, [0, 0], [-0.4, 0.37]); settle(m);
  assert.equal(pantsOf(m, 'linked'), a, 'the same strands: they lie in the tiles\' own coordinates');
  const stB = pantsCutState(m, 'linked');
  assert.deepEqual(stB.pants, stA.pants, 'the same tree');
  // where the picture stands now, the carried cut has the pattern's points where the surface has them
  const mine = landmarks(m.st, m.geo, 2.4).slice(0, 10), theirs = landmarks(stB, geometry(stB), 3.4);
  for (const o of mine) assert.ok(theirs.some((q) => q.tag === o.tag && dist(o.p, q.p) < 2e-4), `after the slide the point ${o.tag} is still under the cut's`);
  // another shape is another surface: made again
  setLen(m, 1, 2.3);
  assert.notEqual(pantsOf(m, 'linked'), a);
});

test('the picture keeps the surface\'s symmetry: two tones only where no mirror of the surface swaps a pair of pants\' front and back', () => {
  const tones = (m) => { const out = pantsOf(m, 'own'), P = m.st.pants.length; return m.st.pants.map((pp, y) => { const f = fillsOf(out[y])[0], b = fillsOf(out[y + P])[0]; return f && b ? [f.color, b.color, inCollar(pp)] : null; }).filter(Boolean); };
  for (const sig of ['ooo', '3333', '237', '33x', 'o*']) for (const [f, b] of tones(makeModel(sig))) assert.notEqual(f, b, `${sig}: a pair of pants' back is a darker tone of its front`);
  for (const sig of ['*2223', '*22222', '2*33', '*3*3']) for (const [f, b] of tones(makeModel(sig))) assert.equal(f, b, `${sig}: one tone, front and back (the back is the front in one of the surface's mirrors)`);
  for (const [f, b, collar] of tones(makeModel('o*2'))) assert.equal(f === b, collar, 'o*2: one tone in the crown\'s collar, two elsewhere');
  for (const [front, back] of PANTS_PALETTE) { assert.match(front, /^#[0-9A-Fa-f]{6}$/); assert.match(back, /^#[0-9a-f]{6}$/); assert.notEqual(front.toLowerCase(), back); }
  assert.match(PANTS_INK, /^#[0-9a-f]{6}$/);
});

test('colours: no two pairs of pants across a cut are alike, and each has its own while the palette lasts', () => {
  for (const sig of ['ooo', 'oooo', 'ooooo', '2222222', 'o∞∞∞']) {
    const m = makeModel(sig);
    for (const name of pantsCutNames(m)) {
      const st = pantsCutState(m, name), g = geometry(st), col = pantsColours(st, g.sides);
      for (const s of Object.values(g.sides)) if (s && s[0] && s[1] && s[0].y !== s[1].y) assert.notEqual(col[s[0].y], col[s[1].y], `${sig}, ${name}: the two pairs of pants of a cut differ`);
      if (st.pants.length <= PANTS_PALETTE.length) assert.equal(new Set(col).size, st.pants.length, `${sig}, ${name}: every pair of pants its own colour`);
    }
  }
});

test('cutting one convex piece by another, and a stretch by a piece', () => {
  const H = makeModel('ooo').geo.hex[3], v = H.verts, n = v.length;
  const normals = v.map((p, k) => H.sides.find((s) => s.from === k).n);
  assert.ok(Math.abs(areaOf(clipConvex(v, normals)) - H.area) < 1e-9, 'a piece cut by itself is itself');
  assert.deepEqual(clipConvex(v.map((p) => apply(H.refl[0], p)), normals), [], 'and by its neighbour across a seam: nothing');
  const half = clipConvex(v, [H.w[0], [H.w[0][0], H.w[0][1], H.w[0][2]]]);
  assert.ok(half.length >= 3 && Math.abs(areaOf(half) - H.area) < 1e-9, 'a line along a side cuts nothing off');
  const seg = clipSegment(v[0], v[1], normals);
  assert.ok(seg && dist(seg[0], v[0]) < 1e-9 && dist(seg[1], v[1]) < 1e-9, 'a side of the piece lies in it, whole');
  assert.equal(clipSegment(apply(H.refl[2], v[3]), apply(H.refl[2], v[4]), normals) && dist(...clipSegment(apply(H.refl[2], v[3]), apply(H.refl[2], v[4]), normals)) > 1e-3 ? 'in' : null, null, 'a stretch across a seam is not');
  assert.equal(n, 6);
});

test('the strands are ones the painters\' smooth curve does not overshoot: the mesh of a piece is the piece', () => {
  const inKlein = (pts) => { let s = 0; for (let i = 1; i + 1 < pts.length; i++) { const [a, b, c] = [pts[0], pts[i], pts[i + 1]].map((q) => [q[0] / q[2], q[1] / q[2]]); s += 0.5 * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); } return Math.abs(s); };
  let asked = 0;
  for (const [sig, name] of [['ooo', 'own'], ['ooo', 'linked'], ['ooo', 'cross'], ['3333', 'cross'], ['o∞∞∞', 'paired']]) {
    const m = makeModel(sig);
    for (const entry of pantsOf(m, name)) for (const s of fillsOf(entry)) {
      // no stretch between two points is more than four times its neighbour (smooth.js takes every step as equally long)
      const gaps = s.map((p, i) => dist(p, s[(i + 1) % s.length]));
      for (let i = 0; i < gaps.length; i++) { const a = gaps[i], b = gaps[(i + 1) % gaps.length]; assert.ok(Math.max(a, b) <= 4.001 * Math.min(a, b), `${sig} ${name}: two stretches side by side, ${a.toExponential(2)} and ${b.toExponential(2)}`); }
      // the curve through the points stays on the piece's sides
      const curve = subdivideH2(s).pts, sides = [];
      for (let i = 0; i < s.length; i++) { const a = s[i], b = s[(i + 1) % s.length], c = s[(i + (s.length >> 1)) % s.length]; let ln = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])]; const q = Math.sqrt(Math.abs(mdot(ln, ln))) || 1; ln = ln.map((x) => x / q); if (mdot(c, ln) > 0) ln = ln.map((x) => -x); sides.push(ln); }
      let out = 0;
      for (const p of curve) { let o = -Infinity; for (const ln of sides) o = Math.max(o, mdot(p, ln) / (1 + p[2])); out = Math.max(out, o); }
      assert.ok(out < 2e-4, `${sig} ${name}: the curve leaves the piece by ${out.toExponential(1)} at most`);
      if (asked++ % 5 === 0 && s.reach < 3) {
        // and the mesh the painter makes of it covers the piece and no more (Klein's disc: straight sides are straight there)
        const mesh = buildHypFillMeshData(s);
        let area = 0;
        for (let t = 0; t + 2 < mesh.vertCount; t += 3) { const P3 = [0, 1, 2].map((j) => { const o = (t + j) * 8; return [mesh.data[o], mesh.data[o + 1], mesh.data[o + 2], mesh.data[o + 6]]; }); if (P3.some((q) => q[3] > 0)) continue; area += inKlein(P3); }
        const want = inKlein(s);
        assert.ok(Math.abs(area - want) < 2e-3 * want + 1e-6, `${sig} ${name}: the mesh covers ${area.toFixed(6)} of Klein's disc, the piece ${want.toFixed(6)}`);
      }
    }
  }
  assert.ok(asked > 60, `${asked} pieces looked at`);
});

test('the cut is in the address under the Pants alone, by its name, and read back', () => {
  const m = makeModel(parseSignature('ooo'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'pants', theta: [0, 0, 0, 0, 0, 0], cut: 'own' }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.75, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const said = (a) => { const hit = /(?:^|[#&?])cut=([^&]*)/.exec(a); return hit ? hit[1] : null; };
  const opts = { prints: ['jets', 'chain', 'pants'], eye0: base.eye0, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  assert.equal(said(fullAddress(base)), null, 'the surface\'s own cut: nothing said');
  assert.match(fullAddress(base), /(^|&)print=pants(&|$)/);
  for (const name of ['linked', 'paired', 'chain', 'chain2', 'cross']) {
    const a = fullAddress({ ...base, print: { ...base.print, cut: name } });
    assert.equal(said(a), name);
    assert.equal(lookOf('#' + a, m, opts).cut, name, `read back (${a})`);
  }
  assert.equal(said(fullAddress({ ...base, print: { ...base.print, kind: 'chain', cut: 'linked' } })), null, 'under another print the address does not say it');
  assert.equal(lookOf('#k=ooo&print=pants', m, opts).cut, '', 'an address that names none');
  for (const bad of ['Linked', 'x', '../etc', 'a b', '1chain', 'averyveryverylongname']) assert.equal(lookOf('#k=ooo&print=pants&cut=' + encodeURIComponent(bad), m, opts).cut, '', `not a cut's name: ${bad}`);
});

test('the page: the Pants in the list beside Quotient, their slider like the Jets\', and the layer drawn in tiles of both kinds', () => {
  const html = read('src/page.template.html'), page = pageSrc(), ui = uiSrc(), css = read('src/page.css');
  const opts = [...html.matchAll(/class="print-opt"[^>]*data-print="([a-z]+)"/g)].map((x) => x[1]);
  assert.ok(opts.indexOf('pants') > opts.indexOf('quotient'), 'the Pants stand after Quotient (with the Pinwheels and the Checkerboard between them, since Fri 1 Jan 2027)');
  assert.match(html, /data-print="pants"[^>]*>(?:(?!<\/button>)[\s\S])*class="print-name">Pants</, 'by one word');
  assert.match(html, /<div class="print-visc" id="print-cut" hidden>/, 'their slider is a line of the list, as the Jets\' are, and not there until the Pants are on');
  assert.match(html, /<input type="range" id="cut-range" min="0" max="0" step="1" value="0" list="cut-stops" aria-label="Cut into pairs of pants" title="Cut" disabled>/);
  assert.match(html, /<label class="print-visc-lab" for="cut-range" title="Cut"><svg[\s\S]*?<\/svg><span class="jsr">Cut<\/span><\/label>/, 'an icon, with its word for a reader of the screen');
  assert.match(ui, /hearHand\(list, cutRangeEl, printCutEl, tuneCut\);/, 'two fingers on a trackpad slide it (principle 2)');
  assert.match(ui, /const hidden = !names \|\| names\.length < 2;/, 'a surface with one cut has no slider: nothing to press that does nothing (principle 6)');
  assert.match(ui, /cutRangeEl\.addEventListener\('change', \(\) => address\(\)\);/, 'and the address has it when the hand lets go (principle 5)');
  for (const sig of ['23i', '3333', 'x2222', '333', '532', '22i', '7.']) { const m = makeModel(parseSignature(sig)); assert.equal(noPrintOn(m, 'pants'), !hasPants(m), `${sig}: not listed where a surface has no pairs of pants`); }
  assert.match(page, /print\.cut = look && look\.cut \? look\.cut : 'own';/, 'another surface opens in its own cut; an address says otherwise');
  assert.equal(createPageAsk({ print: { kind: 'pants' }, choice: { marksHis: null } }, { fluidHasPiece: () => false }).marksOn(), false, 'the Pants open without the group\'s marks');
  assert.match(read('src/disc.js'), /const k = back && t\.par \? t\.y \+ back : t\.y;/, 'a back tile takes the entry of its own kind');
  assert.match(read('src/page-scene.js'), /printOf\(m, starts, kind, kind === 'pants' \? \{ cut: print\.cut \} : null\)/);
  assert.match(css, /\.print-menu:has\(> \.print-opt\[data-print="pants"\]\[hidden\]\) \.print-opt\[data-print="wheels"\]/, 'on a phone the Pinwheels and Draw share their line again where the Pants are not listed');
});

test('Klein\'s surface as the page opens it: 21 closed curves of the shortest length and none shorter, in four pairs of pants cut along six of them', () => {
  const m = decode(KLEIN);
  assert.ok(m && m.kind === 'H' && m.st.pants.length === 4 && Object.keys(m.st.cuts).length === 6);
  for (const c of Object.values(m.st.cuts)) assert.ok(Math.abs(c.len - 3.93595) < 1e-9 && Math.abs(c.tw - 0.375) < 1e-9, 'six cuts of one length, each twisted by 3/8 as this page counts a twist (1/8 from where the encyclopedia counts it)');
  // every closed geodesic's lifts cross the tiles of a fundamental piece in stretches that add up to its length: so,
  // tile by tile, stretch / length summed over the lines of one length counts the geodesics of that length
  const stretch = (n, N) => {
    const z = Math.sqrt(1 + n[2] * n[2]), p0 = [n[0] * n[2] / z, n[1] * n[2] / z, z];
    const u = [n[1] * p0[2] - n[2] * p0[1], n[2] * p0[0] - n[0] * p0[2], -(n[0] * p0[1] - n[1] * p0[0])];
    let lo = -60, hi = 60, share = 1;
    for (const k of N) {
      const a = mdot(p0, k), b = mdot(u, k);
      // (a line that IS a side, one of the six cuts: half in each of the two tiles. One that only runs near a side, as
      // the address's rounding leaves a few, is cut by it like any other)
      if (Math.abs(a) < 1e-10 && Math.abs(b) < 1e-10) { share = 0.5; continue; }
      if (Math.abs(b) <= Math.abs(a)) { if (a > 0) return 0; continue; }
      const s0 = Math.atanh(-a / b);
      if (b > 0) hi = Math.min(hi, s0); else lo = Math.max(lo, s0);
      if (hi <= lo) return 0;
    }
    return share * Math.max(0, hi - lo);
  };
  const axisOf = (g) => {
    const tr = g[0] + g[4] + g[8];
    if (det(g) < 0 || !(tr > 3 + 1e-7)) return null;
    const h = inv(g), n = [-(g[5] - h[5] + g[7] - h[7]), g[2] - h[2] + g[6] - h[6], g[3] - h[3] - g[1] + h[1]], q = Math.sqrt(mdot(n, n));
    if (!(q > 1e-9)) return null;
    let ln = n.map((x) => x / q);
    if (ln[2] < 0 || (ln[2] === 0 && (ln[0] < 0 || (ln[0] === 0 && ln[1] < 0)))) ln = ln.map((x) => -x);
    return { n: ln, len: Math.acosh((tr - 1) / 2) };
  };
  const count = new Map();
  for (let y = 0; y < 4; y++) {
    const st = cloneState(m.st); st.root = y; st.view = I3.slice();
    const g = geometry(st), H = g.hex[y], tiles = tilesWithin(g, Math.cosh(9.2));
    for (const par of [0, 1]) {
      const B = par ? H.refl[0] : I3, Bi = inv(B), N = H.sides.map((s) => apply(B, s.n)), lines = [];
      for (const t of tiles) {
        if (t.y !== y || t.par !== par) continue;
        const ax = axisOf(mul(t.M, Bi));
        if (!ax || ax.len > 4.6) continue;
        // (one line is found twice, from a motion and from its inverse: each line once. Its normal is known up to its
        // sign, and a line through the tile's own middle has no third number to settle the sign by)
        const off = (q, k) => Math.abs(q.n[0] - k * ax.n[0]) + Math.abs(q.n[1] - k * ax.n[1]) + Math.abs(q.n[2] - k * ax.n[2]);
        const had = lines.find((q) => Math.min(off(q, 1), off(q, -1)) < 1e-5 * (1 + Math.abs(ax.n[2])));
        if (!had) lines.push(ax); else if (ax.len < had.len - 1e-9) had.len = ax.len;
      }
      for (const ax of lines) { const key = ax.len.toFixed(3); count.set(key, (count.get(key) || 0) + stretch(ax.n, N) / ax.len); }
    }
  }
  const lens = [...count.entries()].filter(([, n]) => n > 0.2).map(([len, n]) => [Number(len), n]).sort((a, b) => a[0] - b[0]);
  assert.equal(lens.length, 1, `one length under 4.6 (${lens.map(([l, n]) => l + ' x ' + n.toFixed(2)).join(', ')})`);
  assert.ok(Math.abs(lens[0][0] - 3.93595) < 1e-3, `the shortest closed curve is ${lens[0][0]} long: Klein's 3.93594624883 as an address rounds it`);
  assert.ok(Math.abs(lens[0][1] - 21) < 0.02, `and there are ${lens[0][1].toFixed(3)} of that length: Klein's 21`);
  // its own cut is the figure's (any two pairs of pants share one cut), `linked` comes out as that cut again, and the slider has others
  const names = pantsCutNames(m);
  assert.ok(names[0] === 'own' && !names.includes('linked') && names.length >= 2, `its cuts: ${names.join(', ')}`);
  assert.equal(pantsOf(m, 'own').length, 8);
});

test('clipCuff keeps colinear boundary cuffs intact under rounding perturbation (n-1219-202057)', () => {
  const m = decode('k=ooo&p=aAd.bBe.cCf.def&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/3.6_0_0/3.6_0_0/3.6_0_0');
  const g = m.geo, H = g.hex[0], v = H.verts;
  const normals = H.sides.map((s) => {
    const a = v[s.from], b = v[(s.from + 1) % v.length];
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])];
    const len = Math.sqrt(Math.max(1e-30, mdot(n, n)));
    const u = n.map((x) => x / len);
    return mdot(H.centre, u) > 0 ? u.map((x) => -x) : u;
  });
  // Perturb a boundary cuff endpoint outward by ~5e-10 along the outward normal (V8/ARM64 rounding range)
  const a0 = v[0], b0 = v[1], n0 = normals[0];
  const perturb = (p, eps) => {
    const q = [p[0] + eps * n0[0], p[1] + eps * n0[1], p[2] + eps * n0[2]];
    const l = Math.sqrt(q[2] * q[2] - q[0] * q[0] - q[1] * q[1]);
    return [q[0] / l, q[1] / l, q[2] / l];
  };
  const seg = clipCuff(perturb(a0, 5e-10), perturb(b0, -5e-10), normals);
  assert.ok(seg && Math.abs(dist(seg[0], seg[1]) - dist(a0, b0)) < 1e-4, `colinear cuff kept whole (got ${seg ? dist(seg[0], seg[1]).toFixed(4) : null}, want ${dist(a0, b0).toFixed(4)})`);
  const segOut = clipCuff(perturb(a0, 6e-10), perturb(b0, 6e-10), normals);
  assert.ok(segOut && Math.abs(dist(segOut[0], segOut[1]) - dist(a0, b0)) < 1e-4, 'slightly outside colinear cuff kept whole');
  // A truly outside reflected segment is still rejected.
  const far = clipCuff(apply(H.refl[2], v[3]), apply(H.refl[2], v[4]), normals);
  assert.equal(far, null, 'reflected outside segment rejected');
});

test('multi-pants ready-made cuts leave zero missing cuff stretches across the catalog (n-1219-202057)', () => {
  const segDist = (p, a, b) => {
    const cx = a[1] * b[2] - a[2] * b[1], cy = a[2] * b[0] - a[0] * b[2], cz = -(a[0] * b[1] - a[1] * b[0]);
    const nl = Math.sqrt(Math.max(1e-30, cx * cx + cy * cy - cz * cz));
    if (!(nl > 1e-12)) return Math.min(dist(p, a), dist(p, b));
    const n = [cx / nl, cy / nl, cz / nl], s = mdot(p, n);
    const fx = p[0] - s * n[0], fy = p[1] - s * n[1], fz = p[2] - s * n[2];
    const fl = Math.sqrt(Math.max(1e-30, fz * fz - fx * fx - fy * fy));
    const f = [fx / fl, fy / fl, fz / fl], dab = dist(a, b);
    if (dist(f, a) <= dab + 1e-6 && dist(f, b) <= dab + 1e-6) return Math.asinh(Math.abs(s));
    return Math.min(dist(p, a), dist(p, b));
  };
  let swept = 0;
  for (const spec of ['oo', 'ooo', 'oooo', 'ooooo', '22222', '3333', 'o33', '2∞∞∞', 'o∞∞∞', '∗2223']) {
    const m = makeModel(spec), g = m.geo, P = m.st.pants.length;
    const names = pantsCutNames(m).slice(1);
    if (!names.length) continue;
    const tiles = tilesWithin(g, Math.cosh(3.8));
    for (const name of names) {
      const out = pantsOf(m, name), stA = pantsCutState(m, name), gA = geometry(stA);
      const segs = [];
      for (const t of tiles) {
        const k = t.y + t.par * P, C = g.C[t.y];
        for (const s of out[k]) if (s.look === 'plain') segs.push([apply(t.M, apply(C, s[0])), apply(t.M, apply(C, s[s.length - 1]))]);
      }
      let miss = 0, tot = 0;
      for (const t of tilesWithin(gA, Math.cosh(2.2))) {
        const H = gA.hex[t.y];
        for (const sd of H.sides) {
          if (sd.cuff === undefined) continue;
          const a = apply(t.M, H.verts[sd.from]), b = apply(t.M, H.verts[(sd.from + 1) % H.verts.length]);
          const d = dist(a, b), sh = Math.sinh(d);
          if (!(sh > 1e-9)) continue;
          for (let j = 1; j <= 19; j++) {
            const u = j / 20, w0 = Math.sinh((1 - u) * d) / sh, w1 = Math.sinh(u * d) / sh;
            const p = [w0 * a[0] + w1 * b[0], w0 * a[1] + w1 * b[1], w0 * a[2] + w1 * b[2]];
            if (Math.hypot(p[0] / (1 + p[2]), p[1] / (1 + p[2])) > 0.8) continue;
            tot++;
            let best = Infinity;
            for (const [sa, sb] of segs) { const dd = segDist(p, sa, sb); if (dd < best) best = dd; if (best < 1e-3) break; }
            if (best > 5e-3) miss++;
          }
        }
      }
      assert.equal(miss, 0, `${spec} ${name}: ${miss}/${tot} cuff sample points missing`);
      swept++;
    }
  }
  assert.ok(swept >= 20, `swept ${swept} multi-pants cut configurations`);
});
