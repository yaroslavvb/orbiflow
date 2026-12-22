import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf } from '../src/weave.js';
import { setTw, setLen, refresh } from '../src/model.js';
import { tilesNear } from '../src/tile-walk.js';
import { mul, apply, mdot } from '../src/hyp.js';
import { rng } from './support.js';
import { model, copy, withCuts, shaken, lengths, inSight, setAll, numbersOf } from './_weave-helpers.js';

test('the corners of the sliders (every Length at 0.6, 2.5 or 7, every Twist at an end or in between): a search is as quick as anywhere, gives nothing up and runs into no cap', (t) => {
  const LENS = [0.6, 2.5, 7], TWS = [[0, 0, 0, 0, 0, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [-0.5, 0.5, -0.5, 0.5, -0.5, 0.5], [0.37, -0.21, 0.11, -0.43, 0.29, 0.05]];
  let cases = 0, slowest = 0, where = '', round = 0, rough = 0;
  for (const [sig, cuts] of [['3333', 0], ['2345', 1], ['23456', 2], ['o33', 1], ['oo', 0], ['33ii', 1], ['333*', 1], ['333*4', 0], ['22*3', 0], ['22*i', 0], ['oo33', 0], ['22**', 0], ['***', 0], ['2*2*2', 0], ['o*', 0], ['iiii', 1], ['22223', 1]]) {
    const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), n = LENS.length ** ids.length * TWS.length, step = Math.max(1, n / 16);
    for (let q = 0; q < n; q += step) {
      const code = Math.floor(q), tw = TWS[code % TWS.length];
      let c = Math.floor(code / TWS.length);
      const m = setAll(m0, ids, ids.map(() => { const v = LENS[c % LENS.length]; c = Math.floor(c / LENS.length); return v; }), ids.map((id, j) => tw[j % 6]));
      const name = `${sig} at ${ids.map((id) => m.st.cuts[id].len + '/' + m.st.cuts[id].tw).join(' ')}`;
      const t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.equal(W.walk.dropped, 0, name + ': motions given up');
      assert.ok(W.capped === null || W.capped === 'length', name + ': capped, ' + W.capped);
      assert.ok(W.walk.round < 1500, name + ': ' + W.walk.round + ' tiles round one tile');
      assert.ok(ms < 500, name + ': a search took ' + ms.toFixed(0) + ' ms');
      const V = weave(m, W);
      assert.ok(V.classes.every((x, k) => !x.lost && x.len === W.classes[k].len && x.n.every((v, i) => v === W.classes[k].n[i])), name + ': a refresh at the same numbers');
      cases++; round = Math.max(round, W.walk.round); rough = Math.max(rough, W.walk.rough);
      if (ms > slowest) { slowest = ms; where = name; }
    }
  }
  t.diagnostic(`${cases} corners: the slowest search ${slowest.toFixed(1)} ms (${where}); ${round} tiles round one tile at most; geometry's steps exact to ${rough.toExponential(1)} at worst`);
  assert.ok(cases > 150);
});

test('far beyond the sliders (a cut 11 or 13 long, or 0.05) geometry\'s steps are rough: a search still ends at once, and says how rough they were', (t) => {
  let cases = 0, slowest = 0, where = '', roughest = 0, cut = 0;
  for (const [sig, cuts] of [['3333', 0], ['2345', 1], ['o33', 0], ['oo', 0], ['333*', 1], ['22*3', 0], ['23456', 2], ['33ii', 1], ['22*i', 0]]) {
    const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), calm = weave(m0).walk.rough;
    assert.ok(calm < 1e-11, sig + ' as it starts: exact to ' + calm.toExponential(1));
    for (const id of ids) for (const len of [0.05, 11, 13]) for (const tw of [0, 0.37]) {
      const m = copy(m0);
      setLen(m, id, len, true); if (m.st.cuts[id].mir === undefined) setTw(m, id, tw, true); refresh(m);
      const name = `${sig}, cut ${id} at ${len}/${tw}`, t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.ok(ms < 2000, name + ': a search took ' + ms.toFixed(0) + ' ms');
      assert.ok([null, 'length', 'tiles', 'classes'].includes(W.capped), name);
      assert.ok(Number.isFinite(W.walk.rough) && W.walk.rough >= 0, name);
      assert.ok(W.classes.every((c, k) => c.len > 0 && (k === 0 || c.len >= W.classes[k - 1].len)), name + ': ' + lengths(W));
      const V = weave(m, W), lines = linesOf(m, V, tilesNear(m.geo, 2, { max: 3000 }), 2);
      assert.equal(V.classes.length, W.classes.length, name);
      assert.ok(lines.every((l) => l.n.every(Number.isFinite) && V.classes[l.k]), name);
      cases++; roughest = Math.max(roughest, W.walk.rough);
      if (W.capped === 'tiles' || W.capped === 'classes') cut++;
      if (ms > slowest) { slowest = ms; where = name; }
    }
  }
  t.diagnostic(`${cases} states: the slowest search ${slowest.toFixed(0)} ms (${where}); cut short in ${cut}; geometry's steps exact to ${roughest.toExponential(1)} at worst`);
  { const m = model('3333'); setLen(m, 1, 13, true); setTw(m, 1, 0, true); refresh(m); const W = weave(m); assert.ok(Math.abs(W.lmin - 0.1553) < 1e-3 && W.classes.filter((c) => c.len < 1.01 * W.lmin).length === 1, lengths(W)); }
  { const m = withCuts(model('33ii')); setLen(m, 1, 12, true); setTw(m, 1, 0.37, true); refresh(m); const W = weave(m, null, { simple: false }); assert.ok(W.lmin > 3 && W.walk.dropped === 0, lengths(W)); }
  { const m = model('22*3'); setLen(m, 1, 13, true); refresh(m); const W = weave(m), exact = 2 * Math.asinh(Math.cos(Math.PI / 6) / Math.sinh(6.5)); assert.ok(W.capped === null && W.walk.passes >= 2 && W.walk.L < 0.05 && Math.abs(W.lmin / exact - 1) < 0.05 && W.classes[0].glide, `${W.capped}, ${W.walk.passes} passes to ${W.walk.L}: ${W.lmin} for ${exact}`); }
});

test('numbers that make no sense together (a cut 0.05 long beside one 13 long): a search is cut short and says so, in a fraction of a second, and so are the lines of a picture', (t) => {
  let slowest = 0, where = '', n = 0;
  for (const [sig, cuts, lens] of [['333*4', 0, [0.05, 13]], ['333*4', 0, [13, 0.05]], ['oo33', 0, [13, 0.05, 13, 0.05, 0.05]], ['o33', 1, [13, 0.05]], ['22**', 0, [0.05, 10, 13]], ['***', 0, [13, 0.05, 0.05]], ['oo', 0, [13, 13, 0.05]], ['22223', 1, [13, 0.05]]]) {
    for (const tw of [0, 0.5, -0.21]) {
      const m0 = withCuts(model(sig), cuts), ids = numbersOf(m0), m = setAll(m0, ids, ids.map((id, j) => lens[j % lens.length]), ids.map((id, j) => (j % 2 ? -tw : tw)));
      const name = `${sig} at ${ids.map((id) => m.st.cuts[id].len + '/' + m.st.cuts[id].tw).join(' ')}`, t0 = performance.now(), W = weave(m), ms = performance.now() - t0;
      assert.ok(ms < 3000, name + ': a search took ' + ms.toFixed(0) + ' ms');
      assert.ok([null, 'length', 'tiles', 'classes'].includes(W.capped) && W.classes.length <= 240, name);
      const V = weave(m, W);
      assert.equal(V.classes.length, W.classes.length, name);
      n++;
      if (ms > slowest) { slowest = ms; where = `${name}: ${W.classes.length} kept, ${W.capped === null ? 'whole' : 'cut short (' + W.capped + ')'}, steps exact to ${W.walk.rough.toExponential(1)}`; }
    }
  }
  t.diagnostic(`${n} states: the slowest search ${slowest.toFixed(0)} ms (${where})`);
  const m = model('3333'), W = weave(m);
  for (const [R, copies, by, why] of [[4, 100, 2e-6, 'one line over and over'], [6.6, 100, 3e-5, 'too many lines']]) {
    const honest = tilesNear(m.geo, R), whole = linesOf(m, W, honest, R), doubled = [];
    assert.ok(!whole.capped && whole.length > 150, `${whole.length} lines within ${R}`);
    for (let k = 0; k < copies; k++) { const c = Math.cos(by * k), sn = Math.sin(by * k), turn = [c, -sn, 0, sn, c, 0, 0, 0, 1]; for (const tile of honest) doubled.push({ y: tile.y, par: tile.par, M: mul(turn, tile.M) }); }
    const t0 = performance.now(), many = linesOf(m, W, doubled, R), ms = performance.now() - t0;
    assert.equal(many.capped, true, why);
    assert.ok(many.length <= 150000 + 400 && many.length < copies * whole.length && ms < 1500, `${why}: ${many.length} lines in ${ms.toFixed(0)} ms`);
    t.diagnostic(`${why}: ${honest.length} tiles within ${R}, each ${copies} times over, turned by ${by} more each time: ${many.length} lines for the picture's ${whole.length}, marked as cut short, in ${ms.toFixed(0)} ms`);
  }
});

test('no class goes deeper into a cusp than its horocycle of length sech(len / 2): what tells a class from a motion that keeps the cusp', (t) => {
  let pairs = 0, least = Infinity, where = '';
  for (const sig of ['23i', '33ii', 'iiii', '22*i', 'o3i', '3ii*']) {
    const R = rng(77);
    for (let k = 0; k < 2; k++) {
      const m = k ? shaken(withCuts(model(sig), k), R) : model(sig), geo = m.geo, W = weave(m, null, { simple: false, CUT: 8, MARGIN: 0, LMAX: 6.2 }), seen = new Map();
      assert.ok(W.classes.length > 5, sig);
      for (const c of W.classes) {
        const key = c.base.y + '.' + c.base.par;
        if (!seen.has(key)) {
          const list = [];
          for (const tile of tilesNear(geo, 3.5, { from: { y: c.base.y, par: c.base.par, M: geo.Ci[c.base.y] }, max: 4000 })) for (const e of geo.hc[tile.y].end) if (e.kind === 'cusp') list.push(apply(tile.Mc || mul(tile.M, geo.C[tile.y]), e.X));
          seen.set(key, list);
        }
        for (const X of seen.get(key)) {
          const level = Math.abs(mdot(c.n, X)), ratio = level * Math.cosh(c.len / 2);
          pairs++;
          if (ratio < least) { least = ratio; where = `${sig}: a class ${c.len.toFixed(4)} long goes down to the horocycle of length ${level.toFixed(4)}, sech ${(1 / Math.cosh(c.len / 2)).toFixed(4)}`; }
          assert.ok(ratio > 1 - 1e-6, `${sig}: a class ${c.len.toFixed(4)} long at the horocycle of length ${level.toFixed(5)}`);
          if (c.len < 1) assert.ok(level > 0.85, sig + ': a short class inside a cusp\'s horoball');
        }
      }
    }
  }
  t.diagnostic(`${pairs} pairs of a class and a cusp point: the least level * cosh(len / 2) is ${least.toFixed(4)} (${where})`);
  assert.ok(pairs > 20000 && least < 1.2);
});

test('speed: a search in tens of milliseconds, a refresh and the lines of a picture in a few', (t) => {
  const ms = (f, n) => { f(); const t0 = performance.now(); for (let i = 0; i < n; i++) f(); return (performance.now() - t0) / n; };
  for (const sig of ['3333', '2345', '23456', 'o33', 'oo', '333*4', '2222', '555555']) {
    const m = model(sig), W = weave(m);
    const search = ms(() => weave(m), 5), again = ms(() => weave(m, W), 20);
    const tiles = m.kind === 'H' ? tilesNear(m.geo, 6.6) : null, lines = linesOf(m, W, tiles, 6.6), draw = ms(() => linesOf(m, W, tiles, 6.6), 5);
    const near = m.kind === 'H' ? linesOf(m, W, tilesNear(m.geo, 4), 4).length : linesOf(m, W, null, 4).length;
    t.diagnostic(`${sig}: search ${search.toFixed(1)} ms (to ${W.walk.L.toFixed(2)}, ${W.walk.tiles} tiles in ${W.walk.passes} passes), refresh ${again.toFixed(3)} ms, ${W.classes.length} classes kept (${inSight(W).length} in sight), linesOf(6.6) ${draw.toFixed(2)} ms for ${lines.length} lines over ${tiles ? tiles.length : 0} tiles (${near} lines within 4)`);
    assert.ok(search < 600, sig + ': a search took ' + search.toFixed(0) + ' ms');
    assert.ok(again < 15, sig + ': a refresh took ' + again.toFixed(1) + ' ms');
    assert.ok(draw < 80, sig + ': the lines took ' + draw.toFixed(1) + ' ms');
  }
});
