// weave.test.js — the weave (src/weave.js): a band along every short simple closed geodesic. The classes are the
// surface's own (no cut changes them), the lines are the picture's own (wherever it is walked from), and nothing
// jumps while a slider moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf, bandOf, motionOf, kindOf, CUT, FADE0, MARGIN, W0, LMAX } from '../src/weave.js';
import { cutsOf, piecesOf, doCut, setTw, setLen, refresh, shift } from '../src/model.js';
import { geometry, stepOf } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesNear } from '../src/tile-walk.js';
import { modelOf } from '../src/flat.js';
import { mul, inv, apply, mdot, reflect, matDiff, unitPt } from '../src/hyp.js';
import { rng } from './support.js';
import {
  FIRST, SECOND, model, copy, nameOf, withCuts, shaken, picture, sameLine, lacking, twice, census, sameLengths, lengths, inSight,
} from './_weave-helpers.js';

// ---------------------------------------------------------------------------------------------------------------
// the classes

test('3333 as it starts: two simple classes 2 acosh 2 long, two 2 acosh 3.5 long, and the four in between are not simple', () => {
  // The double of the square with corners pi / 3: its side d has cosh d = 3, its diagonal cosh d = 5, and the closed
  // geodesic round two cone points of order 3 that stand d apart has cosh(l / 2) = -1/4 + 3/4 cosh d. Round two
  // neighbours: 2 acosh 2 = 2.634, the cuts PQ|RS and QR|SP. The third way to part the four, PR|QS, has no curve of
  // that length: its two shortest (the square's diagonals, slopes 1 and -1) are 2 acosh 3.5 = 3.850 long.
  const m = model('3333'), W = weave(m), side = 2 * Math.acosh(2), diag = 2 * Math.acosh(3.5);
  assert.equal(W.kind, 'H');
  assert.equal(W.capped, null);
  assert.equal(W.fresh, true);
  assert.equal(W.stale, 0);
  assert.ok(Math.abs(W.lmin - side) < 1e-9, 'lmin ' + W.lmin);
  assert.ok(sameLengths(W.classes.map((c) => c.len), [side, side, diag, diag], 1e-9), lengths(W));
  assert.ok(W.classes.every((c) => c.simple && !c.glide && !c.mirror && !c.born && !c.lost));
  // (the cut the surface starts with, hidden, is one of the two shortest)
  assert.deepEqual(W.classes.filter((c) => c.cut !== undefined).map((c) => [c.cut, c.len.toFixed(6)]), [[1, side.toFixed(6)]]);
  // the classes that are not simple, asked for: four figures of eight, cosh(l / 2) = 1/4 + 3/4 * 3, between the two pairs
  const all = weave(m, null, { simple: false }), eight = 2 * Math.acosh(2.5);
  assert.ok(sameLengths(all.classes.slice(0, 8).map((c) => c.len), [side, side, eight, eight, eight, eight, diag, diag], 1e-9), lengths(all));
  assert.deepEqual(all.classes.slice(0, 8).map((c) => c.simple), [true, true, false, false, false, false, true, true]);
});

test('lengths known otherwise: the sphere with four cusps, a handle\'s two curves, 2345', () => {
  // four cusps, the double of the ideal square: opposite sides stand acosh 3 apart, and the curve round two cusps is twice that
  const cusps = weave(model('iiii'));
  assert.ok(sameLengths(cusps.classes.slice(0, 2).map((c) => c.len), [2 * Math.acosh(3), 2 * Math.acosh(3)], 1e-9), lengths(cusps));
  assert.ok(cusps.classes.every((c) => c.simple));
  // o33: the waist, and the curve once through the handle: with no twist it is the common perpendicular of the waist's
  // two sides in their pair of pants, cosh d = (cosh(c / 2) + cosh^2(w / 2)) / sinh^2(w / 2)
  const m = model('o33'), W = weave(m), w = m.st.cuts[1].len, c = m.st.cuts[2].len;
  assert.equal(m.st.cuts[1].tw, 0);
  const through = Math.acosh((Math.cosh(c / 2) + Math.cosh(w / 2) ** 2) / Math.sinh(w / 2) ** 2);
  assert.ok(Math.abs(W.classes[0].len - w) < 1e-9 && W.classes[0].cut === 1, lengths(W));
  assert.ok(Math.abs(W.classes[1].len - through) < 1e-9, lengths(W) + ' against ' + through);
  assert.ok(W.classes.some((x) => x.cut === 2 && Math.abs(x.len - c) < 1e-9));
  // 2345: its hidden cut is the shortest, and the next is 2.623 (as the first search of these classes found it)
  const m2 = model('2345'), W2 = weave(m2);
  assert.ok(Math.abs(W2.classes[0].len - m2.st.cuts[1].len) < 1e-9 && W2.classes[0].cut === 1);
  assert.ok(Math.abs(W2.classes[0].len - 2.5357) < 1e-4 && Math.abs(W2.classes[1].len - 2.623) < 1e-3, lengths(W2));
});

test('every cut of a surface, shown or hidden, is one of its classes, and says which', () => {
  const R = rng(5);
  for (const sig of ['3333', '23456', 'o33', 'oo', '333*', '33*23', '333*4', '22*3', '33ii', '22223', FIRST]) {
    const m = shaken(model(sig), R, 0.5), W = weave(m, null, { CUT: 6, MARGIN: 0, LMAX: 7.5 });
    for (const [id, cut] of Object.entries(m.st.cuts)) {
      if (cut.len > Math.min(W.walk.L, (W.cut + W.MARGIN) * W.lmin) * (1 - 1e-6)) continue;
      const c = W.classes.find((x) => x.cut === Number(id));
      assert.ok(c && Math.abs(c.len - cut.len) < 1e-8, `${nameOf(sig)}: the cut ${id}, ${cut.len.toFixed(4)} long, among ${lengths(W)}`);
      assert.equal(c.mirror, cut.mir !== undefined, `${nameOf(sig)}: the cut ${id} is ${cut.mir !== undefined ? 'a' : 'no'} mirror`);
    }
  }
});

test('a class is kept by a word: read again, the word gives a motion that slides along the class\'s line by its length', () => {
  const R = rng(7);
  let n = 0, longest = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', 'o*2', '22223']) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const W = weave(m, null, { simple: false });
      assert.equal(W.walk.dropped, 0, sig + ': a word that did not read back');
      for (const c of W.classes) {
        const g = motionOf(m, c);
        assert.ok(g, sig + ': the word of ' + c.key + ' closes');
        // the line is kept (a glide turns it over), and a point of it is moved by the length
        const s = c.glide ? -1 : 1, gn = apply(g, c.n), p = unitPt([c.n[2] * c.n[0], c.n[2] * c.n[1], 1 + c.n[2] * c.n[2]]);
        assert.ok(Math.hypot(gn[0] - s * c.n[0], gn[1] - s * c.n[1], gn[2] - s * c.n[2]) < 1e-7 * (1 + Math.abs(c.n[2])), `${sig}: the motion of ${c.key} keeps its line`);
        assert.ok(Math.abs(Math.acosh(Math.max(1, -mdot(p, apply(g, p)))) - c.len) < 1e-6, `${sig}: the motion of ${c.key} slides by ${c.len}`);
        // and the line is one of the class's chords of its own tile
        const list = c.chords.get(kindOf(m, c.base.y, c.base.par));
        assert.ok(list && list.some((ch) => sameLine(ch.n, c.n, 1e-7)), `${sig}: the line of ${c.key} is a chord of its tile`);
        n++; longest = Math.max(longest, c.word.length);
      }
    }
  }
  assert.ok(n > 300);
  if (process.env.SHOW) console.log('words read back:', n, 'the longest of', longest, 'steps');
});

test('tree.js stepOf: every neighbour geometry lists is made again from its name, and no two neighbours of a tile share a name', () => {
  const R = rng(11);
  let n = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', 'o*2', '22223', FIRST, SECOND]) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo;
      for (let y = 0; y < m.st.pants.length; y++) for (const par of [0, 1]) {
        const names = new Set();
        for (const r of geo.nb[y][par]) {
          const name = JSON.stringify(r.via), s = stepOf(geo, y, par, r.via);
          assert.ok(!names.has(name), `${nameOf(sig)}: two neighbours of (${y}, ${par}) are named ${name}`);
          names.add(name);
          assert.ok(s.y === r.y && s.par === r.par, `${nameOf(sig)}: ${name} from (${y}, ${par}) leads to (${r.y}, ${r.par})`);
          assert.ok(matDiff(s.M, r.M) <= 1e-12 * (1 + Math.abs(r.M[8])) && matDiff(s.Mc, r.Mc) <= 1e-12 * (1 + Math.abs(r.Mc[8])), `${nameOf(sig)}: ${name} from (${y}, ${par}) is the same motion`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 500, n + ' neighbours');
});

test('every class is a motion of the pattern: it carries a tile and the tiles round it onto tiles of their kind (mirrors, crowns and cusps too)', () => {
  // (the tile under the place where a tile's centre lands must be that tile's kind, and stand as the motion says:
  // frame on frame, or turned over in its own mirror where the tile is a collar's top pants)
  const R = rng(13);
  let n = 0;
  for (const sig of ['3333', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', 'o*2', '2*2*2', '33*222', '33*2i', '33ii', '22223']) {
    for (const m of [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo, st = m.st, W = weave(m, null, { simple: false });
      const top = st.pants.map((pp) => !!pp[1].twin);
      for (const c of W.classes.slice(0, 24)) {
        const g = motionOf(m, c), from = { y: c.base.y, par: c.base.par, M: geo.Ci[c.base.y] };
        const around = [{ y: c.base.y, par: c.base.par, Mc: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, ...geo.nb[c.base.y][c.base.par]];
        for (const t of around) {
          if (geo.hex[t.y].flat) continue;
          const X = mul(g, t.Mc), u = locate(geo, [X[2], X[5], X[8]], from, 60000);
          assert.ok(u, `${sig}: a tile where the tile (${t.y}, ${t.par}) lands under the class ${c.key}`);
          const U = mul(u.M, geo.C[u.y]), F = top[t.y] ? reflect(apply(geo.Ci[t.y], [1, 0, 0])) : null;
          assert.equal(kindOf(m, u.y, u.par), kindOf(m, t.y, t.par), `${sig}: the class ${c.key} carries (${t.y}, ${t.par}) onto (${u.y}, ${u.par})`);
          const off = Math.min(matDiff(X, U), F ? matDiff(X, mul(U, F)) : Infinity) / Math.max(1, Math.abs(X[8]));
          assert.ok(off < 1e-7, `${sig}: the class ${c.key} carries (${t.y}, ${t.par}) onto a tile ${off.toExponential(1)} off`);
          n++;
        }
      }
    }
  }
  assert.ok(n > 1500);
});

test('simple or not is read off the lines: a simple class has no two chords in one kind of tile that cross, and the others have', () => {
  for (const sig of ['3333', '2345', 'o33', '333*', '33*23', '22*3', '33ii']) {
    const W = weave(model(sig), null, { simple: false });
    for (const c of W.classes) {
      let cross = false;
      for (const list of c.chords.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (Math.abs(mdot(list[a].n, list[b].n)) < 1 - 1e-9) cross = true;
      assert.equal(c.simple, !cross, `${sig}: ${c.key}`);
    }
  }
  // a sphere with three features has no simple closed geodesic: nothing is looked for, and nothing is drawn
  for (const sig of ['237', '23i', '334']) {
    const m = model(sig), W = weave(m);
    assert.deepEqual([W.classes.length, W.lmin, W.capped, W.walk.tiles], [0, null, null, 0], sig);
    assert.deepEqual(linesOf(m, W, tilesNear(m.geo, 3), 3), []);
    assert.deepEqual(bandOf(W, 0), { half: 0, t: 0 });
    assert.equal(weave(m, W).classes.length, 0);
    // (its closed geodesics are there, and none is simple)
    const all = weave(m, null, { simple: false });
    assert.ok(all.classes.length >= 2 && all.classes.every((c) => !c.simple), sig + ': ' + lengths(all));
  }
});

// ---------------------------------------------------------------------------------------------------------------
// the surface's own: no cut changes the classes, nor a line of the picture

/** Every pair of ends of the first piece that can still be cut. */
function pairsOf(m) {
  const open = piecesOf(m).find((p) => p.ends.length >= 4), out = [];
  if (open) for (let i = 0; i < open.ends.length; i++) for (let j = i + 1; j < open.ends.length; j++) out.push([open.ends[i], open.ends[j]]);
  return out;
}

test('a Cut changes neither the classes nor one line of the picture: the same lengths, simple or not, and the same lines, whichever two features are cut round', () => {
  const R = rng(17), RAD = 3.4;
  let cuts = 0, second = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '333*4', '33ii', '2222']) {
    for (const m of [model(sig), shaken(model(sig), R, 0.6)]) {
      for (const opts of [{}, { simple: false }]) {
        const W = weave(m, null, opts), a = census(W), before = picture(m, W, RAD);
        assert.ok(W.capped === null || W.capped === 'length', nameOf(sig) + ': ' + W.capped);
        assert.ok(before.length > 10, nameOf(sig) + ': ' + before.length + ' lines');
        let made = 0;
        for (const [x, y] of pairsOf(m)) {
          const c = copy(m);
          try { doCut(c, x, y); } catch { continue; }                      // (too long a cut, or none there: the shape is as it is)
          const V = weave(c, null, opts), b = census(V), after = picture(c, V, RAD), what = `${nameOf(sig)}, cut round ${JSON.stringify(x)} and ${JSON.stringify(y)}`;
          assert.ok(sameLengths(a.simple, b.simple) && sameLengths(a.other, b.other), `${what}: ${lengths(W)} before, ${lengths(V)} after`);
          assert.equal(lacking(c, before, after, RAD - 0.01, 1e-6) + lacking(c, after, before, RAD - 0.01, 1e-6), 0, `${what}: a line of the picture came or went`);
          // the cut is now one of the classes, by its number
          const id = cutsOf(c).at(-1).id, cls = V.classes.find((q) => q.cut === id);
          if (c.kind === 'H' && c.st.cuts[id].len <= (V.cut + V.MARGIN) * V.lmin * (1 - 1e-6)) assert.ok(cls && Math.abs(cls.len - c.st.cuts[id].len) < 1e-7, `${what}: the new cut is a class`);
          cuts++; made++;
          // and a second cut after it, where there is room for one
          if (made === 1 && !opts.simple) for (const [x2, y2] of pairsOf(c).slice(0, 3)) {
            const d = copy(c);
            try { doCut(d, x2, y2); } catch { continue; }
            const U = weave(d, null, opts), e = census(U);
            assert.ok(sameLengths(a.simple, e.simple), `${what}, then another: ${lengths(W)} before, ${lengths(U)} after`);
            assert.equal(lacking(d, before, picture(d, U, RAD), RAD - 0.01, 1e-6), 0, `${what}, then another: a line of the picture went`);
            second++;
          }
          if (made >= 4) break;
        }
        assert.ok(made >= 1, nameOf(sig) + ': no cut could be made');
      }
    }
  }
  if (process.env.SHOW) console.log('cuts compared:', cuts, 'and second cuts:', second);
  assert.ok(cuts >= 60 && second >= 6);
});

test('surfaces with three features have no cut to make: 22*3, 33*23 and 22*∞ have classes all the same (through the cone points of order 2, square to the mirror)', () => {
  for (const sig of ['22*3', '33*23', '22*i']) {
    const m = model(sig), W = weave(m);
    assert.equal(pairsOf(m).length, 0, sig);
    assert.ok(W.classes.length >= 2 && W.lmin > 0, sig + ': ' + lengths(W));
  }
  // 22*3: the shortest are glides, from a cone point of order 2 to the mirror and back (the half turn, then the mirror)
  const W = weave(model('22*3'));
  assert.ok(W.classes[0].glide && W.classes[0].simple);
  // a class along a mirror is no glide (of the two motions that slide along a mirror the plain one is kept), and
  // where there is no mirror there are no glides
  for (const sig of ['333*', 'o*', '***', '22**', '33*222', '2*2*2']) {
    const Wm = weave(model(sig), null, { simple: false });
    if (sig !== '2*2*2') assert.ok(Wm.classes.some((c) => c.mirror), sig + ' has a class along a mirror');
    for (const c of Wm.classes) if (c.mirror) assert.ok(!c.glide, sig + ': the class along a mirror, ' + c.len.toFixed(3) + ' long, is a glide');
  }
  for (const sig of ['3333', 'o33', '33ii']) assert.ok(weave(model(sig), null, { simple: false }).classes.every((c) => !c.glide && !c.mirror), sig);
  // 33*23: the neck, and the arc inside the collar, from mirror to mirror and back
  const V = weave(model('33*23'));
  assert.deepEqual(V.classes.map((c) => c.cut).sort(), [1, 2]);
});

test('22*3 against a closed formula: from a cone point of order 2 square to the mirror and back, wherever the Twist puts the cone points on the neck', (t) => {
  // The neck is l long, the mirror's corner has the angle pi/3. The neck's point opposite the corner is b from the
  // mirror, sinh b = cos(pi/6) / sinh(l/2) (a quadrilateral with three right angles); a point of the neck s further
  // along is asinh(sinh b cosh s) from it; the point under the corner has two ways down to the mirror, asinh(sinh(c) / 2)
  // long each, where c, its distance from the corner, has tanh c = cosh(l/2) tanh b. The two cone points sit half the
  // neck apart: at those two points at Twist 0 and 0.5, a quarter of the neck either side of the first at Twist 0.25.
  let worst = 0, n = 0;
  for (const l of [0.6, 1, 1.7, 2.5, 4, 5.5, 7]) {
    const b = Math.asinh(Math.cos(Math.PI / 6) / Math.sinh(l / 2)), c = Math.atanh(Math.cosh(l / 2) * Math.tanh(b));
    const near = 2 * b, far = 2 * Math.asinh(Math.sinh(c) / 2), quarter = 2 * Math.asinh(Math.sinh(b) * Math.cosh(l / 4));
    for (const tw of [0, 0.25, 0.5, -0.5, -0.25]) {
      const m = model('22*3');
      setLen(m, 1, l, true); setTw(m, 1, tw, true); refresh(m);
      const W = weave(m, null, { simple: false, CUT: 400, MARGIN: 0, LMAX: 4 }), got = W.classes.filter((x) => x.glide && x.simple).map((x) => x.len);
      const want = Math.abs(tw) === 0.25 ? [quarter, quarter] : [near, far, far].sort((x, y) => x - y), name = `22*3, the neck ${l} long, Twist ${tw}`;
      assert.ok(got.length >= want.length, name + ': ' + lengths(W));
      for (let i = 0; i < want.length; i++) { const e = Math.abs(got[i] - want[i]); if (e > worst) worst = e; assert.ok(e < 1e-9, `${name}: ${got[i]} for ${want[i]}`); n++; }
      // (the neck itself, there and back between the two cone points, is the class of its cut)
      if (l < 3.9) assert.ok(W.classes.some((x) => x.cut === 1 && x.simple && !x.glide && Math.abs(x.len - l) < 1e-9), name + ': the neck');
    }
  }
  t.diagnostic(`${n} lengths, the neck from 0.6 to 7 long: off the formula by ${worst.toExponential(1)} at most`);
});

// ---------------------------------------------------------------------------------------------------------------
// the picture's own: the same lines however the picture is walked, each once

test('the picture: the same lines whichever tile the walk sets out from and whichever pair of pants the page stands on; none twice; none missing', () => {
  const R = rng(19), RAD = 3.6;
  let total = 0;
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*', '22*3', '33*23', '333*4', '22*i', '33ii', '2*2*2', '22223', SECOND]) {
    for (const m of sig === SECOND ? [model(sig)] : [model(sig), shaken(model(sig), R)]) {
      const geo = m.geo, W = weave(m), tiles = tilesNear(geo, RAD), A = picture(m, W, RAD, tiles), name = nameOf(sig);
      assert.ok(A.length > 5, name + ': ' + A.length + ' lines');
      assert.equal(twice(A), 0, name + ': a line is listed twice');
      total += A.length;
      // every line is a chord of the tiles it crosses, and every chord of a tile near the middle is listed: the slow way
      const slow = [];
      for (const t of tilesNear(geo, RAD + 0.2)) {
        const kind = kindOf(m, t.y, t.par);
        W.classes.forEach((c, k) => {
          if (!(bandOf(W, k).half > 0) || !c.chords.get(kind)) return;
          for (const ch of c.chords.get(kind)) { const n = apply(t.Mc, ch.n); if (Math.asinh(Math.abs(n[2])) <= RAD && !slow.some((l) => l.k === k && sameLine(l.n, n, 1e-6))) slow.push({ n, len: c.len, k }); }
        });
      }
      assert.equal(lacking(m, slow, A, RAD - 1e-6) + lacking(m, A, slow, RAD - 1e-6), 0, `${name}: ${A.length} lines listed, ${slow.length} the slow way`);
      // walked from another tile
      for (const q of [7, 23, 61]) {
        const from = tiles[q % tiles.length], B = picture(m, W, RAD, tilesNear(geo, RAD, { from: { y: from.y, par: from.par, M: from.M } }));
        assert.equal(twice(B), 0, name + ': a line is listed twice, walked from another tile');
        assert.equal(lacking(m, A, B, RAD - 1e-6) + lacking(m, B, A, RAD - 1e-6), 0, `${name}: walked from the tile ${q}, ${B.length} lines for ${A.length}`);
      }
      // stood on another pair of pants: the same picture, other tables
      for (let y = 0; y < m.st.pants.length; y++) {
        if (y === m.st.root || !geo.M[y]) continue;
        const st = { ...structuredClone(m.st), root: y, view: geo.M[y].slice() }, m2 = { kind: 'H', st, geo: geometry(st) };
        const B = picture(m2, W, RAD);
        assert.equal(lacking(m, A, B, RAD - 1e-6, 1e-6) + lacking(m, B, A, RAD - 1e-6, 1e-6), 0, `${name}: stood on the pants ${y}, ${B.length} lines for ${A.length}`);
        break;
      }
    }
  }
  if (process.env.SHOW) console.log('lines compared:', total);
});

test('the picture moved by a motion of the pattern is the same picture: the lines lie on themselves', () => {
  const R = rng(23), RAD = 3.2;
  let moved = 0;
  for (const sig of ['3333', '2345', 'o33', '333*', '22*3', '33*23', '333*4', '33ii']) {
    const m = shaken(model(sig), R), W = weave(m), tiles = tilesNear(m.geo, RAD), A = picture(m, W, RAD, tiles);
    for (const c of W.classes.slice(0, 3)) {
      // the class's own motion, as the picture sees it from a tile of the kind the word starts at
      const t = tiles.find((q) => q.y === c.base.y && q.par === c.base.par);
      if (!t) continue;
      const G = mul(mul(t.Mc, motionOf(m, c)), inv(t.Mc)), m2 = copy(m);
      shift(m2, G);
      const B = picture(m2, W, RAD);
      assert.equal(lacking(m, A, B, RAD - 1e-6, 1e-6) + lacking(m, B, A, RAD - 1e-6, 1e-6), 0, `${sig}: moved along the class ${c.key}, ${B.length} lines for ${A.length}`);
      moved++;
    }
  }
  assert.ok(moved >= 16);
});

// ---------------------------------------------------------------------------------------------------------------
// the band

test('bandOf: full width up to FADE0 * lmin, none from CUT * lmin on, smooth in between; t runs from 0 at lmin to 1 at CUT * lmin', () => {
  const W = weave(model('3333'));
  assert.deepEqual([W.CUT, W.MARGIN, W.W0, W.cut, W.fade0], [CUT, MARGIN, W0, CUT, FADE0]);
  const at = (x) => bandOf({ ...W, classes: [{ len: x * W.lmin }] }, 0);
  assert.deepEqual(at(1), { half: W0, t: 0 });
  assert.ok(Math.abs(at(FADE0).half - W0) < 1e-15);
  assert.ok(at(CUT).half < 1e-15);
  assert.equal(at(CUT + 0.1).half, 0);
  assert.ok(Math.abs(at((FADE0 + CUT) / 2).half - W0 / 2) < 1e-12);
  assert.ok(Math.abs(at(CUT).t - 1) < 1e-12 && at(CUT + 0.1).t === 1 && Math.abs(at(1.45).t - 0.5) < 1e-12);
  // no step anywhere, and no faster than 1.5 W0 over the fading stretch
  let worst = 0;
  for (let x = 1, prev = at(1); x <= CUT + 0.1; x += 1e-3) { const b = at(x); assert.ok(b.half <= prev.half + 1e-15 && b.t >= prev.t - 1e-15); worst = Math.max(worst, prev.half - b.half); prev = b; }
  assert.ok(worst <= 1.5 * W0 * 1e-3 / (CUT - FADE0) * 1.001, 'the steepest step ' + worst);
  // a class that is lost, or none: no band
  assert.deepEqual(bandOf({ ...W, classes: [{ len: W.lmin, lost: true }] }, 0), { half: 0, t: 0 });
  assert.deepEqual(bandOf(W, 99), { half: 0, t: 0 });
  // the shortest class is at full width, the classes kept beyond CUT have none
  const V = weave(model('o33'));
  assert.equal(bandOf(V, 0).half, W0);
  assert.ok(V.classes.some((c, k) => c.len > CUT * V.lmin && bandOf(V, k).half === 0), 'o33 keeps classes beyond what is in sight: ' + lengths(V));
  assert.ok(V.classes.every((c) => c.len <= (CUT + MARGIN) * V.lmin * (1 + 1e-6)));
});

test('a search that comes late says what it found late: born, to be faded in; the others keep their names', () => {
  // 3333, its cut twisted from -0.5 to -0.25 with no search on the way: far beyond what W.stale allows
  const m = withCuts(model('3333')), id = cutsOf(m)[0].id;
  setTw(m, id, -0.5);
  let W = weave(m);
  const names = new Set(W.classes.map((c) => c.key));
  for (let i = 1; i <= 50; i++) { setTw(m, id, -0.5 + i * 0.005); W = weave(m, W); }
  assert.ok(W.stale > 4, 'stale ' + W.stale);
  assert.deepEqual(new Set(W.classes.map((c) => c.key)), names);
  const F = weave(m), late = inSight(F).length - inSight(W).length;
  assert.ok(late >= 1, `in sight: ${inSight(W).length} kept, ${inSight(F).length} anew`);
  const N = weave(m, null, { was: W });
  assert.equal(N.fresh, true);
  assert.equal(N.stale, 0);
  assert.ok(sameLengths(inSight(N).map((q) => q.c.len), inSight(F).map((q) => q.c.len), 1e-9));
  const born = N.classes.filter((c) => c.born);
  assert.equal(born.length, late, 'born: ' + born.map((c) => c.len.toFixed(4)).join(' '));
  for (const c of born) assert.ok(!names.has(c.key) && !W.classes.some((w) => Math.abs(w.len - c.len) < 1e-9 && w.key === c.key));
  // the classes it knew keep their names, whatever word the new search wrote for them
  for (const q of inSight(W)) assert.ok(N.classes.some((c) => c.key === q.c.key && Math.abs(c.len - q.c.len) < 1e-9 && !c.born), 'the class ' + q.c.key + ' keeps its name');
  // a refresh carries the mark on, and the next search takes it off
  setTw(m, id, -0.249);
  const N2 = weave(m, N);
  assert.deepEqual(N2.classes.map((c) => c.born), N.classes.map((c) => c.born));
  assert.ok(weave(m, null, { was: N2 }).classes.every((c) => !c.born));
  // weave(m, prev, { full: true }) is the same search
  assert.deepEqual(weave(m, N2, { full: true }).classes.map((c) => c.key).sort(), weave(m, null, { was: N2 }).classes.map((c) => c.key).sort());
});

test('several sliders moved at once, at random: while W.stale is under 1 the kept weave shows what a new search shows', (t) => {
  const R = rng(29);
  let trials = 0, most = 0;
  for (const sig of ['3333', '2345', 'o33', '23456', '333*4', '22*3', FIRST]) {
    const m0 = shaken(withCuts(model(sig), sig === FIRST ? 0 : 1), R, 0.5), W0_ = weave(m0);
    for (let k = 0; k < 12; k++) {
      // a random direction over every number of the surface; go along it as far as the weave stays fresh
      const m = copy(m0), dir = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([id, c]) => ({ id, dl: (R() - 0.5) * 0.5, dt: c.mir === undefined ? (R() - 0.5) * 0.25 : 0, len: c.len, tw: c.tw }));
      let W = W0_, last = null;
      for (let s = 1; s <= 40; s++) {
        for (const d of dir) { setLen(m, d.id, d.len + (d.dl * s) / 40, true); setTw(m, d.id, d.tw + (d.dt * s) / 40, true); }
        refresh(m);
        const V = weave(m, W);
        if (V.stale >= 1) break;
        W = V; last = s;
      }
      if (last === null) continue;
      for (const d of dir) { setLen(m, d.id, d.len + (d.dl * last) / 40, true); setTw(m, d.id, d.tw + (d.dt * last) / 40, true); }
      refresh(m);
      const F = weave(m), x = inSight(W).map((q) => q.c.len).sort((p, q) => p - q), y = inSight(F).map((q) => q.c.len).sort((p, q) => p - q);
      assert.ok(sameLengths(x, y, 1e-9), `${nameOf(sig)}, trial ${k}, stale ${W.stale.toFixed(2)}: in sight, kept ${x.map((v) => v.toFixed(4)).join(' ')}; anew ${y.map((v) => v.toFixed(4)).join(' ')}`);
      trials++; most = Math.max(most, W.stale);
    }
  }
  t.diagnostic(`${trials} random moves of every number at once, up to stale ${most.toFixed(2)}`);
  assert.ok(trials >= 60);
});

// ---------------------------------------------------------------------------------------------------------------
// where less is shown than the rule asks

test('a surface whose shortest class is long: the search stops at LMAX, and what is in sight ends at LMAX - MARGIN * lmin, moving with lmin', () => {
  // 555555 as it starts: lmin 4.336, and (CUT + MARGIN) * lmin is 9.1, beyond LMAX
  const m = model('555555'), W = weave(m);
  assert.ok(W.lmin * (CUT + MARGIN) > LMAX);
  assert.equal(W.capped, 'length');
  assert.ok(Math.abs(W.cut - (LMAX / W.lmin - MARGIN)) < 1e-12 && W.cut < CUT && W.fade0 < FADE0 && W.fade0 > 1);
  assert.ok(Math.abs(W.walk.L - LMAX) < 1e-9);
  assert.ok(W.classes.every((c) => c.len <= LMAX * (1 + 1e-6)));
  assert.ok(W.classes.every((c, k) => (bandOf(W, k).half > 0) === (c.len < W.cut * W.lmin)));
  // the same rule under a refresh: the CUT in force follows lmin, with no search
  const id = Object.keys(m.st.cuts)[0];
  setLen(m, id, m.st.cuts[id].len * 0.97);
  const V = weave(m, W);
  assert.equal(V.fresh, false);
  assert.ok(Math.abs(V.cut - Math.min(CUT, LMAX / V.lmin - MARGIN)) < 1e-12);
  // asked for with a lower LMAX, any surface shows it: 3333 with LMAX 5
  const m3 = model('3333'), W3 = weave(m3, null, { LMAX: 5 });
  assert.equal(W3.capped, 'length');
  assert.ok(Math.abs(W3.cut - (5 / W3.lmin - MARGIN)) < 1e-12);
  assert.ok(sameLengths(W3.classes.map((c) => c.len), [2 * Math.acosh(2), 2 * Math.acosh(2), 2 * Math.acosh(3.5), 2 * Math.acosh(3.5)], 1e-9));
  // (and the options stay with the weave: a refresh, and a search that is given the weave before, keep LMAX 5)
  assert.equal(weave(m3, W3).opt.LMAX, 5);
  assert.equal(weave(m3, null, { was: W3 }).opt.LMAX, 5);
});

test('caps that are no rule of the surface say so: more classes than maxClasses, more tiles than maxTiles', () => {
  const m = model('23456'), W = weave(m);
  assert.equal(W.capped, null);
  const few = weave(m, null, { maxClasses: 3 });
  assert.equal(few.capped, 'classes');
  assert.equal(few.classes.length, 3);
  assert.ok(sameLengths(few.classes.map((c) => c.len), W.classes.slice(0, 3).map((c) => c.len), 1e-9));
  assert.ok(few.cut < CUT && few.classes.every((c, k) => c.len <= (few.cut + MARGIN) * few.lmin * (1 + 1e-9) || bandOf(few, k).half === 0));
  const tiny = weave(m, null, { maxTiles: 40 });
  assert.equal(tiny.capped, 'tiles');
});

// ---------------------------------------------------------------------------------------------------------------
// 2222

test('2222: the classes are the primitive vectors of the lattice, their lines run through the cone points, one through each', () => {
  const R = rng(31), RAD = 5;
  for (let k = 0; k < 6; k++) {
    const m = k === 0 ? model('2222') : shaken(model('2222'), R), W = weave(m), f = modelOf(m.st);
    assert.equal(W.kind, 'E');
    assert.deepEqual([W.stale, W.capped, W.fresh], [0, null, true]);
    // (a W made from another keeps its options, as in the hyperbolic plane: its width, its lines half way)
    { const wide = weave(m, null, { W0: 0.055, between: true }); assert.deepEqual([weave(m, wide).W0, weave(m, null, { was: wide }).W0, weave(m, wide).opt.between, weave(m, wide, { W0: 0.04 }).W0, W.W0], [0.055, 0.055, true, 0.04, W0]); }
    // every class is a v1 + b v2 with a, b coprime; the shortest is lmin; all up to (CUT + MARGIN) * lmin are there
    const byHand = [];
    for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) {
      const g = (x, y) => (y ? g(y, x % y) : Math.abs(x));
      if ((a > 0 || (a === 0 && b > 0)) && g(a, b) === 1) byHand.push(Math.hypot(a * f.v1[0] + b * f.v2[0], a * f.v1[1] + b * f.v2[1]));
    }
    byHand.sort((p, q) => p - q);
    assert.ok(Math.abs(W.lmin - byHand[0]) < 1e-12);
    assert.ok(sameLengths(census(W).simple, byHand.filter((v) => v <= (CUT + MARGIN) * W.lmin * (1 - 1e-6)), 1e-9), lengths(W));
    for (const c of W.classes) { const [a, b] = c.key.split(',').map(Number); assert.ok(Math.abs(Math.hypot(a * f.v1[0] + b * f.v2[0], a * f.v1[1] + b * f.v2[1]) - c.len) < 1e-12); }
    assert.equal(W.classes.find((c) => c.cut === 1).key, '1,0');
    // the lines, in the picture: each runs through a cone point, and through each cone point near the middle runs one of each class in sight
    const lines = linesOf(m, W, null, RAD), cones = [];
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) for (const p of f.pts) { const q = apply(m.st.view, [p[0] + i * f.v1[0] + j * f.v2[0], p[1] + i * f.v1[1] + j * f.v2[1], 1]); if (Math.hypot(q[0], q[1]) < RAD + 3) cones.push(q); }
    const off = (l, q) => Math.abs(-l.t[1] * (q[0] - l.p[0]) + l.t[0] * (q[1] - l.p[1]));
    for (const l of lines) {
      assert.ok(Math.abs(Math.hypot(l.t[0], l.t[1]) - 1) < 1e-12 && Math.hypot(l.p[0], l.p[1]) <= RAD + 1e-9 && Math.abs(l.p[0] * l.t[0] + l.p[1] * l.t[1]) < 1e-9, 'a line is given by the foot of the middle on it and a unit direction');
      assert.ok(cones.some((q) => off(l, q) < 1e-9), 'a line of the class ' + W.classes[l.k].key + ' runs through a cone point');
    }
    const sight = inSight(W).length;
    for (const q of cones) if (Math.hypot(q[0], q[1]) < RAD - 2) assert.equal(lines.filter((l) => off(l, q) < 1e-9).length, sight, 'one line of each class through a cone point');
    assert.equal(twice(picture(m, W, RAD)), 0);
    // with `between`: the same lines, each moved half way to the next (where the page draws the cut of 2222)
    const B = weave(m, null, { between: true }), mid = linesOf(m, B, null, RAD);
    for (const l of mid.slice(0, 40)) {
      const near = cones.map((q) => off(l, q)).sort((p, q) => p - q)[0], step = W.D / (2 * B.classes[l.k].len);
      assert.ok(Math.abs(near - step / 2) < 1e-9, 'a line between the rows is half a step from the nearest cone point');
    }
    // a refresh is the same list under the same names
  assert.deepEqual(weave(m, W).classes.map((c) => c.key), W.classes.map((c) => c.key));
  }
});
