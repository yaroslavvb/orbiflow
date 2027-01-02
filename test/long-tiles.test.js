// The walks over the tiles where a cut has left long thin ones (src/tree.js, `long`; tile-set.js, knownWithin): every place of the picture in one tile, each tile once in every list that a print, the
// marks, the Jets and the fluid's piece are made from, and the picture's own tile found from a tree that stands far off. The cut that these begin with is one that oooo offers as it opens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, decode, doCut, encode, featuresOf, makeModel, pan, setLen, settle, shift } from '../src/model.js';
import { cuttablePieces } from '../src/pants-cuts.js';
import { landmarks } from '../src/carve.js';
import { geometry, reroot } from '../src/tree.js';
import { I3, ORIGIN, apply, dist, inv, matDiff, mdot, mul, tx } from '../src/hyp.js';
import { hexagon } from '../src/pants.js';
import { TileSet } from '../src/tile-set.js';
import { tileHere, locate } from '../src/tile-locate.js';
import { tilesNear, tilesWithin, tilesAroundPoint } from '../src/tile-walk.js';
import { createIncrementalTiler, makeAhead } from '../src/tiler.js';
import { createKeptStars } from '../src/stars-kept.js';
import { createKeptMarks } from '../src/marks-kept.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { jetFrames } from '../src/jets.js';

const R = 4.2;
/** oooo after its cut about o₁⁺ and o₃⁺, 11.87 long. */
const longCut = () => { const m = makeModel('oooo'); doCut(m, { c: 1, s: 1 }, { c: 3, s: 1 }); return m; };
/** Lengths set by hand on the hidden cuts of a surface, or on `some` of them, as a cut leaves them that is made after others (`asOpened`: tree.js, LONG). */
const drawnOut = (name, len, some = Infinity) => {
  const m = makeModel(name);
  for (const c of Object.values(m.st.cuts).filter((c) => !c.vis).slice(0, some)) { c.len = len; c.tw = 0.31; }
  m.st.asOpened = false;
  m.geo = geometry(m.st);
  return m;
};
let seed = 11;
const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
/** Of 400 places of the picture within `reach`: how many lie in none of the tiles, and how many in more than one. */
function places(geo, tiles, reach) {
  const told = tiles.map((t) => ({ hc: geo.hc[t.y], back: inv(t.Mc || mul(t.M, geo.C[t.y])) }));
  let none = 0, more = 0;
  for (let i = 0; i < 400; i++) {
    const z = 1 + lot() * (Math.cosh(reach) - 1), s = Math.sqrt(z * z - 1), w = 2 * Math.PI * lot(), p = [s * Math.cos(w), s * Math.sin(w), z];
    const holds = told.filter(({ hc, back }) => { const v = apply(back, p); return hc.sides.every((sd) => mdot(v, sd.n) < -1e-6); }).length;
    if (!holds) none++; else if (holds > 1) more++;
  }
  return { none, more };
}
/** How many of a list stand on another of it. */
const twice = (list, at) => list.filter((a, i) => list.slice(0, i).some((b) => (a.f ?? a.c) === (b.f ?? b.c) && Math.hypot(...at(a).map((x, k) => x - at(b)[k])) < 1e-3 * Math.hypot(...at(a)))).length;
/** How many tiles, points and lines the walks of `fn` took, each walk for itself: the most of them, and what fn gave. */
function counted(fn) {
  const P = TileSet.prototype, { addIdxXYZ, clear } = P, now = new Map();
  let most = 0;
  P.clear = function (...a) { now.delete(this); return clear.apply(this, a); };
  P.addIdxXYZ = function (...a) { const took = addIdxXYZ.apply(this, a); if (took) { const n = (now.get(this) || 0) + 1; now.set(this, n); most = Math.max(most, n); } return took; };
  try { return { gave: fn(), most }; } finally { P.addIdxXYZ = addIdxXYZ; P.clear = clear; }
}

test('a hexagon with long sides closes: its third end leaves on the seam that began it, at right angles', () => {
  // (found from the two seams alone, which run on beside each other for 6 and farther, it was a billionth off with two sides 11 long and a thousandth with two of 16: every step from tile to tile was told by it)
  const ENDS = [{ cone: 2 }, { cone: 3 }, { cuff: 2 }, { cuff: 7.16 }, { cuff: 12.65 }, { cuff: 16 }];
  let worst = 0, told = '';
  for (const a of ENDS) for (const b of ENDS.filter((e) => e.cuff)) for (const c of ENDS.filter((e) => e.cuff)) {
    const { w, end } = hexagon([a, b, c], true), off = Math.max(Math.abs(mdot(w[1], end[2].b)), Math.abs(mdot(w[1], end[2].n)));
    if (off > worst) { worst = off; told = JSON.stringify([a, b, c]); }
  }
  assert.ok(worst < 1e-6, `${worst.toExponential(1)} off: ${told}`);
});

test('a step to the next tile and the way back come to nothing, however long the cut between them is', () => {
  for (const [name, len] of [['oooo', 14.5], ['ooox', 14.5], ['oooo', 5]]) {
    const { geo } = drawnOut(name, len);
    let worst = 0;
    geo.nb.forEach((both, y) => both.forEach((steps, par) => {
      for (const r of steps) worst = Math.max(worst, Math.min(...geo.nb[r.y][r.par].filter((q) => q.y === y && q.par === par).map((q) => matDiff(mul(r.Mc, q.Mc), I3))));
    }));
    assert.ok(worst < 1e-5, `${name}, hidden cuts ${len} long: ${worst.toExponential(1)}`);
  }
});

test('every place of the picture lies in one tile, and no tile is in a list twice', () => {
  // (until Sat 26 Dec 2026 the tiles were walked again and again, up to 60,000 of them, and each line of the pattern was a fan of its copies. The second surface is as cuts leave it that are made after others)
  for (const [name, m] of [['oooo', longCut()], ['333333333333', drawnOut('333333333333', 14, 3)]]) {
    const tiler = createIncrementalTiler(), stars = createKeptStars(), marks = createKeptMarks(), feats = featuresOf(m).map((f, i) => ({ ...f, i })), featAt = new Map(feats.map((f) => [f.key, f]));
    for (let k = 0; k <= 40; k++) {
      if (k) { pan(m, [0, 0], [0.13 * Math.cos(1 + k / 9), 0.13 * Math.sin(1 + k / 9)]); settle(m); }
      const { geo } = m, kept = tiler.update(geo, R).tiles, set = stars(m, { cull: null, R, leastPx: 0, farther: 0 }), group = marks(m, { rBase: 6.2 }, feats, featAt);
      if (k % 20) continue;
      const near = tilesNear(geo, R), said = `${name}, after ${k} steps of a slide`;
      for (const [what, list, reach] of [['tilesNear', near, R - 0.1], ['the tiler', kept, R - 0.1], ['the tiler ahead of the hand', makeAhead(geo, R).list, R], ['tilesAroundPoint', tilesAroundPoint(geo, ORIGIN, R, 2000), R - 0.1]]) assert.deepEqual(places(geo, list, reach), { none: 0, more: 0 }, `${what}, ${said}`);
      assert.equal(places(geo, tilesWithin(geo, Math.cosh(5)), 5).more, 0, `tilesWithin, ${said}`);
      assert.deepEqual([kept.length, set.n], [near.length, near.length], `the tiler's and the Stars', ${said}`);
      assert.ok(group.lines.length + group.cones.length > 100, `the group's marks, ${said}`);
      assert.equal(twice(group.lines, (l) => l.n) + twice(group.cones, (c) => c.p), 0, `the group's marks, ${said}`);
    }
  }
});

test('a surface that nobody has cut is told as it always was, by its name and by its link, and from its first cut on with care', () => {
  // (twenty cone points of order 2 have a hidden cut 8.28 long as they open. The offsets of a link with Time + Color hang on which of two walls of the fluid's piece comes first, and there the last digit says so)
  for (const name of ['2'.repeat(20), '333333333333', 'oooo']) {
    const m = makeModel(name), link = decode(encode(m));
    assert.ok(!m.geo.long && !link.geo.long, name);
    assert.ok(name !== '2'.repeat(20) || Math.max(...Object.values(m.st.cuts).map((c) => c.len)) > 8, name);
    // (a cut that is there already is only shown)
    if (name !== 'oooo') { doCut(m, { f: 0 }, { f: 1 }); assert.ok(!m.geo.long && !decode(encode(m)).geo.long, `${name}, a cut shown`); }
    doCut(m, ...(name === 'oooo' ? [{ c: 1, s: 1 }, { c: 3, s: 1 }] : [{ f: 2 }, { f: 7 }]));
    assert.ok(m.geo.long && decode(encode(m)).geo.long, `${name}, cut`);
  }
});

test('and so where the hidden cuts are longer than any that is shown', () => {
  // (a cut leaves them up to 14 long, and not all of them; on main the tiles of these came to 60,000 from 13 on)
  for (const [name, len, some] of [['oooo', 14], ['oooo', 17, 2], ['ooox', 14]]) {
    const { geo } = drawnOut(name, len, some), near = tilesNear(geo, R);
    assert.deepEqual(places(geo, near, R - 0.1), { none: 0, more: 0 }, `${name}, hidden cuts ${len} long: ${near.length} tiles`);
  }
});

test('and out to the rim of the page\'s picture, where a tile is come to by a way that led farther out', () => {
  // (four cuts on the twelve cone points of order 3. A tile four to six out came out a thousandth beside itself so, and from there on all was walked twice, three times, and without end)
  const { geo } = decode('k=333333333333&p=f10-f11-c1.f4-f2-c2.f6-c2-c3.f5-c3-c5.c5-c4-f3.f0-f8-c6.c6-c4-c7.c1-c7-c8.f1-c8-c9.c9-f7-f9&c=4.41349_-0.1518_0/6.90358_-0.15072_1/10.77004_0.15977_2/7.3657_0.40176_0/9.49245_0.23131_3/9.05991_0.25_4/12.38152_-0.06188_0/12.30046_-0.24433_0/6.90358_0.22412_0&v=8_-0.9761378062_4.4679812195_-1.8718637938');
  const near = tilesNear(geo, 6.6), { tiles } = createIncrementalTiler().update(geo, 6.6);
  assert.ok(near.length < 5000, `${near.length} tiles`);
  assert.equal(tiles.length, near.length);
  assert.deepEqual(places(geo, near, 6.4), { none: 0, more: 0 });
});

test('a set that matches loosely does so to the whole of it, in the middle of the disc as by its rim, and lets go of a place again', () => {
  // (its cells were as fine as those of a set that matches to a millionth, and it looks one cell on and no farther: near the middle a hundred-thousandth was all)
  const at = (d, w) => [Math.sinh(d) * Math.cos(w), Math.sinh(d) * Math.sin(w), Math.cosh(d)], set = new TileSet(64);
  for (const loose of [1e-3, 0]) for (const d of [0.3, 1.4, 3.7, 6.6, 9]) for (let w = 0.1; w < 6; w += 0.7) {
    set.clear(loose);
    const near = (loose || 1e-6) * 1.5, p = at(d, w), says = `${loose}, ${d} off, ${w.toFixed(1)}`;
    assert.ok(set.addIdxXYZ(3, 1, ...p, 1e-6, 7), says);
    assert.ok(!set.add(3, 1, at(d + near, w)) && !set.add(3, 1, at(d, w + near / Math.sinh(d))), `${says}: the same place`);
    assert.ok(set.add(3, 1, at(d + 4 * near, w)) && set.add(3, 0, p) && set.add(2, 1, p), `${says}: another place, and another tile`);
    assert.ok(set.deleteAt(3, 1, ...p, 7) && set.findIdxXYZ(3, 1, ...p) < 0, `${says}: taken out`);
  }
});

test('the walks of the Jets and of the fluid\'s piece end as well', () => {
  const m = longCut(), piece = counted(() => buildFluidDomain(m)), twelve = drawnOut('333333333333', 14, 3), its = buildFluidDomain(twelve);
  assert.ok(piece.most < 20000, `the piece: ${piece.most}`);
  for (const [name, on, of] of [['oooo', m, piece.gave], ['333333333333', twelve, its]]) { const { most } = counted(() => jetFrames(on, of)); assert.ok(most < 4000, `the Jets, ${name}: ${most}`); }
});

test('the tile in the middle of the picture is found from a tree that stands far off, and the tree is stood there without moving the picture', () => {
  // (as after a cut, whose first new pants may lie 7 from the middle. By the frames of the hexagons, whose origins lie up to 4 off them, each step of the way cost five digits)
  // (a little aside from where it opens, which is on the very line between two tiles: there either of them is the one in the middle)
  const m = longCut(); shift(m, tx(0.1));
  const { st, geo } = m, here = tileHere(geo), was = mul(here.M, geo.C[here.y]);
  const far = tilesNear(geo, 6.9).filter((t) => !t.par && Math.abs(t.M[8]) > 600).map((t) => ({ ...t, Mc: t.Mc || mul(t.M, geo.C[t.y]) }));
  assert.ok(far.length > 20, `${far.length} tiles so far off`);
  for (const t of far.filter((_, i) => i % Math.ceil(far.length / 40) === 0)) {
    const off = { ...st, cuts: st.cuts, root: t.y, view: mul(t.Mc, geo.Ci[t.y]) }, g = geometry(off), found = locate(g, ORIGIN);
    assert.ok(found && found.y === here.y && found.par === here.par && matDiff(mul(found.M, g.C[found.y]), was) < 1e-4, `from ${t.y}, ${Math.acosh(t.M[8]).toFixed(1)} off: ${found ? matDiff(mul(found.M, g.C[found.y]), was) : 'none'}`);
    reroot(off, g);
    const after = geometry(off), now = tileHere(after) || locate(after, ORIGIN);
    assert.ok(matDiff(mul(now.M, after.C[now.y]), was) < 1e-4, `stood anew from ${t.y}: ${matDiff(mul(now.M, after.C[now.y]), was)}`);
  }
});

test('a Length beside a long cut leaves the middle of the picture where it is, and a slider that is taken back brings back what was there', () => {
  // (the page held the line of the slider's own cut, and that may be 11 off the middle: all that was in sight flew away by whole units at a hundredth of the slider. And of the strokes on surfaces that were cut two to four
  // times 1 in 140 never brought the picture back)
  const cases = [];
  for (const name of ['oooo', 'ooo']) for (const ends of cuttablePieces(makeModel(name).st)) for (let i = 0; i < ends.length; i++) for (let k = i + 1; k < ends.length; k++) for (const slides of [0, 3, 6]) {
    const m = makeModel(name);
    doCut(m, ends[i], ends[k]);
    for (let s = 0; s < slides; s++) { const w = 2 * Math.PI * lot(), h = 0.2 + 0.6 * lot(); pan(m, [0, 0], [h * Math.cos(w), h * Math.sin(w)]); settle(m); }
    cases.push([`${name} cut about ${JSON.stringify(ends[i])} and ${JSON.stringify(ends[k])}, slid ${slides} times`, m]);
  }
  const twice = makeModel('ooox');
  doCut(twice, { c: 3, s: 0 }, { c: 1, s: 1 }); doCut(twice, { c: 2, s: 1 }, { c: 4 });
  cases.push(['ooox cut twice', twice]);
  let sliders = 0;
  for (const [told, m] of cases.filter(([, m]) => m.geo.long)) {
    const near = landmarks(m.st, m.geo, 2.5).slice(0, 8);
    if (!near.length) continue;
    const off = () => { const now = landmarks(m.st, geometry(m.st), 3.6, 4.5); return Math.max(...near.map(({ tag, p }) => Math.min(...now.filter((q) => q.tag === tag).map((q) => dist(p, q.p))))); };
    for (const { id, len } of cutsOf(m)) {
      const says = `${told}, the Length of ${id}`, far = len < 5 ? 1.4 : 4.5 - len;     // (a long one goes down to 4.5, where nothing may be long any more)
      setLen(m, id, len + 0.01 * Math.sign(far));
      assert.ok(!(off() > 0.05), `${says}: what is in sight went ${off()} at the first hundredth`);
      for (let k = 1; k <= 40; k++) setLen(m, id, k === 40 ? len : len + far * Math.sin((Math.PI * k) / 40) * (len < 5 && k > 20 ? -1 : 1));
      assert.ok(off() < 1e-4, `${says}: ${off()} off as the slider is back`);
      sliders++;
    }
  }
  assert.ok(sliders > 250, `${sliders} sliders`);
});
