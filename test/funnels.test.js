// funnels.test.js — open funnels as an input (his ask, Wed 2 Dec 2026: "Find way to incorporate specifying open
// funnels … as a valid input"). A funnel is typed f among the cone points: 22f, 23f, of, fff. It is an end where the
// surface flares out to infinity beyond a closed geodesic, its cuff: a cut with one side, a length and no twist,
// there from the start, and a feature like a cone point. Nothing is reflected in the cuff, and beyond it there is no
// tile: the plane is not covered, and the middle of the picture may stand where no tile is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mdot, mul, rot, tx, fromDisc, dist, det, matDiff, ORIGIN, TAU } from '../src/hyp.js';
import { defaultState, geometry, checkState, reroot, funnelAt, isFunnel, funnelled, FUNNEL0, isHyperbolic, cloneState, closedLines, alongFunnel } from '../src/tree.js';
import { locate, tileHere } from '../src/tile-locate.js';
import { tilesWithin } from '../src/tile-walk.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, doJoin, setLen, setTw, encode, decode, viewToken, sigText, sigToken, sigOf, funnelsOf, shift, fence, funnelDepth, placed, FUNNEL_DEPTH_MAX, canCutM } from '../src/model.js';
import { scene, rims, pick, RMAX, FUNNEL_DEEP } from '../src/pattern.js';
import { rippleStep, printOf, CELL_PRINTS } from '../src/prints.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { BELL, BELL_A } from '../src/figure-sizes.js';
import { weave } from '../src/weave.js';
import { rng } from './support.js';

const SIGS = ['22f', '23f', '2if', 'fff', 'of', '2ff', '222f', '33ff', '2222f', 'o2f', 'off', '2f*', '2f*23', 'i2ff', '23456f'];
const modelOf = (text) => makeModel(parseSignature(text));
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('signatures with funnels: an f among the cone points; what cannot be built is refused, each with its reason', () => {
  assert.deepEqual(parseSignature('22f'), { orders: [2, 2], handles: 0, mirrors: [], funnels: 1 });
  assert.deepEqual(parseSignature('fff'), { orders: [], handles: 0, mirrors: [], funnels: 3 });
  assert.deepEqual(parseSignature('o F'), { orders: [], handles: 1, mirrors: [], funnels: 1 });
  assert.deepEqual(parseSignature('2f3f'), { orders: [2, 3], handles: 0, mirrors: [], funnels: 2 });
  assert.deepEqual(parseSignature('2f*23'), { orders: [2], handles: 0, mirrors: [[2, 3]], funnels: 1 });
  assert.deepEqual(parseSignature('2if'), { orders: [2, Infinity], handles: 0, mirrors: [], funnels: 1 });
  // (inf is still infinity: the word is read before the letter)
  assert.deepEqual(parseSignature('2 inf 3'), { orders: [2, Infinity, 3], handles: 0, mirrors: [] });
  // (a surface with no funnel is reported as it always was)
  assert.deepEqual(parseSignature('o33'), { orders: [3, 3], handles: 1, mirrors: [] });
  // ff is now a supported elementary hyperbolic 2-funnel cylinder; genuine invalid funnels (2f, f, 23*f) stay refused
  assert.equal(makeModel(parseSignature('ff')).st.elementary, 'ff');
  assert.ok(parseSignature('2f').error);
  assert.ok(parseSignature('f').error);
  assert.match(parseSignature('23*f').error, /before the first \*/);
  for (const text of SIGS) {
    const sig = parseSignature(text);
    assert.ok(!sig.error, text + ': ' + sig.error);
    const m = makeModel(sig);
    assert.equal(sigText(m), text.replace(/i/g, '∞'), text);
    assert.equal(sigToken(m), text, text + ': its token in an address');
    assert.deepEqual(sigOf(m), sig, text);
    assert.equal(funnelsOf(m), sig.funnels);
  }
  // with a funnel the features need not add up to a hyperbolic area: the funnel has all the area one wants
  // (a funnel is counted among the surface's borders: 22 with one border is flat if the border is a mirror, and a surface if it is a funnel)
  assert.ok(isHyperbolic([2, 2], 0, 1, 1) && !isHyperbolic([2, 2], 0, 1) && isHyperbolic([], 0, 3, 3) && !isHyperbolic([2], 0, 1, 1));
});

test('a funnel is a feature and a cut with one side: named f, there from the start, with a length and no twist', () => {
  for (const text of SIGS) {
    const m = modelOf(text), F = featuresOf(m), fs = F.filter((x) => x.kind === 'funnel'), n = funnelsOf(m);
    assert.equal(checkState(m.st), null, text);
    assert.ok(funnelled(m.st));
    assert.equal(fs.length, n, text);
    assert.deepEqual(fs.map((x) => x.name), n > 1 ? ['f₁', 'f₂', 'f₃'].slice(0, n) : ['f'], text);
    for (const x of fs) {
      const c = m.st.cuts[x.cut];
      assert.ok(isFunnel(m.st, x.cut) && c.open === 1 && c.mir !== undefined && c.tw === 0 && c.len === FUNNEL0 && c.vis, text);
      assert.equal(x.key, 'c' + x.cut);
    }
    // (a mirror beside a funnel keeps its own name and is no funnel)
    for (const x of F) if (x.kind === 'mirror' || x.kind === 'crown') assert.ok(!isFunnel(m.st, x.cut), text);
    assert.equal(cutsOf(m).filter((c) => c.open).length, n);
    assert.equal(F.length, new Set(F.map((x) => x.key)).size);
  }
  // a surface with no funnel knows of none
  const plain = modelOf('333*');
  assert.ok(!funnelled(plain.st) && funnelsOf(plain) === 0 && plain.geo.open === null);
  assert.equal(funnelAt(plain.geo, fromDisc(0.3, 0.2)), null);
});

test('nothing is glued across a cuff: no tile has a neighbour there, and beyond it no tile lies', () => {
  const R = rng(5);
  for (const text of SIGS) {
    for (let trial = 0; trial < 2; trial++) {
      const m = modelOf(text);
      if (trial) { for (const c of Object.keys(m.st.cuts)) { setLen(m, c, 0.9 + 3 * R(), true); if (m.st.cuts[c].mir === undefined && m.st.cuts[c].crown === undefined) setTw(m, c, 0.9 * (R() - 0.5), true); } reroot(m.st); m.geo = geometry(m.st); }
      const { st, geo } = m, name = text + (trial ? ' (moved)' : '');
      assert.equal(checkState(st), null, name);
      assert.ok(geo.open && geo.open.some(Boolean), name);
      st.pants.forEach((p, y) => p.forEach((e, i) => {
        const open = e.c !== undefined && !e.twin && isFunnel(st, e.c);
        assert.equal(!!(geo.open[y] && geo.open[y].includes(i)), open, name);
        if (open) for (const par of [0, 1]) assert.ok(!geo.nb[y][par].some((q) => q.via && q.via.mirror !== undefined && String(q.via.mirror) === String(e.c)), name + ': a neighbour across a cuff');
      }));
      // every tile within reach lies on the pattern's side of every copy of every cuff
      const tiles = tilesWithin(geo, Math.cosh(4.2)), cuffs = [];
      for (const t of tiles) if (geo.open[t.y]) for (const i of geo.open[t.y]) cuffs.push(apply(t.M, geo.hex[t.y].end[i].n));
      assert.ok(cuffs.length > 0, name);
      for (const t of tiles) {
        const H = geo.hex[t.y];
        if (H.flat) continue;
        const c = apply(t.M, H.centre);
        // (a cuff's own tile is on its inner side, and so is every other tile: a cuff's line is crossed by none)
        let crossed = 0;
        for (const n of cuffs) if (mdot(c, n) < -1e-9) crossed++;
        assert.equal(crossed, 0, name + ': a tile beyond a cuff');
      }
    }
  }
});

test('a point of the plane lies in exactly one tile, or beyond a cuff in a funnel, never both; and which is told', () => {
  const R = rng(11);
  let inTile = 0, inFunnel = 0;
  for (const text of ['23f', 'fff', 'of', '222f', '33ff', '2f*', 'i2ff']) {
    const m = modelOf(text), { geo } = m, tiles = tilesWithin(geo, Math.cosh(5.6));
    for (let q = 0; q < 60; q++) {
      const r = 0.86 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
      let inside = 0, edge = false, beyond = 0, depth = 0;
      for (const t of tiles) {
        const H = geo.hex[t.y];
        if (H.flat) continue;
        const loc = apply(inv(t.M), x);
        let worst = -Infinity;
        for (const s of H.sides) worst = Math.max(worst, mdot(loc, s.n));
        if (worst < -1e-7) inside++; else if (worst < 1e-7) edge = true;
        if (geo.open[t.y]) for (const i of geo.open[t.y]) { const s = mdot(loc, H.end[i].n); if (s < -1e-7) { beyond++; depth = Math.max(depth, Math.asinh(-s)); } else if (s < 1e-7) edge = true; }
      }
      if (edge) continue;
      const t = locate(geo, x), fu = funnelAt(geo, x);
      if (beyond) {
        // (beyond one cuff only: two funnels do not meet)
        assert.equal(inside, 0, `${text}: a point beyond a cuff lies in ${inside} tiles`);
        assert.ok(beyond >= 1 && !t && fu, `${text}: in a funnel, and told so`);
        assert.ok(near(fu.depth, depth, 1e-7), `${text}: ${fu.depth} deep, not ${depth}`);
        assert.ok(Math.abs(mdot(fu.foot, fu.n)) < 1e-7 * fu.foot[2] && near(dist(x, fu.foot), depth, 1e-6), `${text}: its foot on the cuff, as far off as it is deep`);
        assert.ok(isFunnel(m.st, m.st.pants[fu.t.y][fu.i].c));
        inFunnel++;
      } else {
        assert.equal(inside, 1, `${text}: a point of the pattern lies in ${inside} tiles`);
        assert.ok(t && !fu, `${text}: on a tile, and in no funnel`);
        inTile++;
      }
    }
  }
  assert.ok(inTile > 60 && inFunnel > 60, `${inTile} on tiles, ${inFunnel} in funnels`);
});

test('22f: two cone points of order 2 and a funnel. The cuff is the segment between the two, there and back, and all the rest is funnel', () => {
  const m = modelOf('22f'), { geo } = m, sc = scene(m, 4);
  assert.equal(checkState(m.st), null);
  // the cone points stand along one line, half the cuff apart
  const ps = sc.cones.map((c) => c.p), l = sc.funnels[0].n;
  assert.equal(sc.funnels.length, 2, 'the line with each of its sides');
  assert.ok(matDiff([...sc.funnels[0].n, 0, 0, 0, 0, 0, 0], [...sc.funnels[1].n.map((v) => -v), 0, 0, 0, 0, 0, 0]) < 1e-9, 'one the other turned over');
  for (const p of ps) assert.ok(Math.abs(mdot(p, l)) < 1e-9 * p[2], 'on the line');
  const along = ps.map((p) => Math.asinh(p[0] * l[1] - p[1] * l[0])).sort((a, b) => a - b);
  for (let i = 1; i < along.length; i++) assert.ok(near(along[i] - along[i - 1], FUNNEL0 / 2, 1e-7), 'half the cuff from one to the next: ' + (along[i] - along[i - 1]));
  // a point off the line is in the funnel, as deep as it is far from the line; on either side
  const R = rng(3);
  for (let q = 0; q < 40; q++) {
    const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a)), h = Math.asinh(mdot(x, l));
    if (Math.abs(h) < 1e-3) continue;
    const fu = funnelAt(geo, x);
    assert.ok(!locate(geo, x) && fu && near(fu.depth, Math.abs(h), 1e-7), `at ${h.toFixed(3)} off the line: ${fu && fu.depth}`);
  }
  // as it opens the middle stands on the line: in no tile, at depth 0, and that is a place to stand
  assert.equal(tileHere(geo), null);
  assert.ok(placed(m) && near(funnelDepth(m), 0, 1e-9) && fence(m) === null);
});

test('the middle of the picture may stand in a funnel: the page stands on the tile at its foot, and nothing moves', () => {
  const R = rng(17);
  for (const text of ['23f', 'fff', '222f', 'of', '22f', '33ff', 'i2ff']) {
    const m = modelOf(text);
    for (let trial = 0; trial < 6; trial++) {
      const a = TAU * R(), d = 0.4 + 1.6 * R();
      shift(m, mul(mul(rot(a), tx(d)), rot(-a)));
      fence(m);
      const st0 = cloneState(m.st), sc0 = scene(m, 3.2);
      reroot(m.st, m.geo); m.geo = geometry(m.st);
      assert.equal(checkState(m.st), null, text);
      assert.ok(m.st.view.every(Number.isFinite) && placed(m), `${text}: a place to stand`);
      // standing on another tile shows the same picture
      const sc1 = scene(m, 3.2);
      for (const c of sc0.cones) if (c.p[2] < Math.cosh(2.6)) assert.ok(sc1.cones.some((q) => q.f === c.f && dist(q.p, c.p) < 1e-6), `${text}: a cone point moved when the page chose its tile`);
      for (const l of sc0.funnels) if (Math.abs(l.n[2]) < Math.sinh(2)) assert.ok(sc1.funnels.some((q) => q.c === l.c && Math.hypot(q.n[0] - l.n[0], q.n[1] - l.n[1], q.n[2] - l.n[2]) < 1e-6), `${text}: a cuff moved`);
      assert.equal(st0.pants.length, m.st.pants.length);
      // and the view stays small: the tile stood on is the one at the middle's foot, or the middle's own
      const fu = funnelAt(m.geo), here = tileHere(m.geo);
      assert.ok(!!fu !== !!here, `${text}: on a tile or in a funnel`);
      // (two reckonings of one depth, from two tiles: equal to the rounding of the two ways there. A surface with a
      // funnel opens on a closed geodesic, slid and turned by amounts of no special kind, since Sat 5 Dec 2026
      // (tree.js, funnelView), and the two differ by up to 2e-12 where they differed by 1e-13 before)
      if (fu) assert.ok(fu.depth <= FUNNEL_DEPTH_MAX + 1e-9 && near(funnelDepth(m), fu.depth, 1e-9));
      else assert.equal(funnelDepth(m), -Infinity);
    }
  }
});

test('the middle goes no deeper into a funnel than it may: the rest of a slide runs along the cuff', () => {
  for (const text of ['23f', 'fff', '22f', '222f']) {
    const m = modelOf(text);
    // towards the nearest copy of a cuff, in steps of 0.6 (the pattern goes the other way)
    const l = scene(m, 3).funnels.slice().sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]))[0], phi = Math.atan2(-l.n[1], -l.n[0]);
    let last = -Infinity, held = 0;
    for (let k = 0; k < 30; k++) {
      shift(m, mul(mul(rot(phi), tx(-0.6)), rot(-phi)));
      const C = fence(m), d = funnelDepth(m);
      assert.ok(m.st.view.every(Number.isFinite) && placed(m), `${text}: step ${k}`);
      assert.ok(d <= FUNNEL_DEPTH_MAX + 1e-9, `${text}: step ${k}: ${d} deep`);
      if (C) held++;
      last = d;
    }
    assert.ok(held > 20 && near(last, FUNNEL_DEPTH_MAX, 1e-9), `${text}: held at the fence (${held} times), ${last} deep`);
    // aslant at the fence: the depth stays, the picture runs on along the cuff
    const before = m.st.view.slice();
    for (let k = 0; k < 8; k++) {
      const n = scene(m, 3).funnels.find((q) => q.n[2] > 0).n, a = Math.atan2(-n[1], -n[0]) + 1;
      shift(m, mul(mul(rot(a), tx(-0.5)), rot(-a)));
      assert.ok(fence(m), `${text}: held again`);
      assert.ok(near(funnelDepth(m), FUNNEL_DEPTH_MAX, 1e-6), `${text}: at the fence: ` + funnelDepth(m));
    }
    assert.ok(matDiff(before, m.st.view) > 0.3, `${text}: slid along`);
    // the page's own rerooting keeps the place
    const d0 = funnelDepth(m);
    reroot(m.st, m.geo); m.geo = geometry(m.st);
    assert.ok(near(funnelDepth(m), d0, 1e-7) && checkState(m.st) === null, text);
    // and an address that would stand the picture deep in a funnel stands it at the fence
    const deep = decode(`k=${text}&v=0_${(phi + Math.PI).toFixed(6)}_9_0`);
    assert.ok(deep && deep.st.view.every(Number.isFinite) && placed(deep), text + ': a deep address');
    assert.ok(funnelDepth(deep) <= FUNNEL_DEPTH_MAX + 1e-6, `${text}: opened ${funnelDepth(deep)} deep`);
  }
});

test('an address with funnels brings the same surface back: shape, cuts, and the place in a funnel', () => {
  const R = rng(23);
  for (const text of SIGS) {
    const m = modelOf(text);
    assert.match(encode(m), new RegExp('^k=' + text.replace('*', '\\*').replace(/\*/g, '%2A|\\*') ), text);
    for (const c of Object.keys(m.st.cuts)) setLen(m, c, 1 + 3 * R());
    // cut down to pairs of pants, a cuff taking part like any feature
    let cuts = 0;
    for (let guard = 0; guard < 8; guard++) {
      const open = piecesOf(m).find((p) => p.ends.length >= 4);
      if (!open) break;
      const fi = open.ends.findIndex((e) => e.c !== undefined && isFunnel(m.st, e.c)), a = fi >= 0 ? fi : 0, b = (a + 1) % open.ends.length;
      if (!canCutM(m, open.ends[a], open.ends[b])) break;
      doCut(m, open.ends[a], open.ends[b]); cuts++;
      assert.equal(checkState(m.st), null, text + ': after a cut');
    }
    const a = TAU * R();
    shift(m, mul(mul(rot(a), tx(0.9)), rot(-a))); fence(m);
    // (the page's address: the shape, and where the picture stands)
    const addr = encode(m) + '&v=' + viewToken(m), back = decode(addr);
    assert.ok(back, text + ': ' + addr);
    assert.equal(encode(back), encode(m), text);
    assert.equal(sigText(back), sigText(m));
    assert.equal(checkState(back.st), null);
    // (an address keeps five places of a length)
    // (a cut is known by the number it was made under, which the page shows: the state's own names for its cuts are counted afresh)
    const byBorn = (mm) => cutsOf(mm).slice().sort((x, y) => x.born - y.born), was = byBorn(m), now = byBorn(back);
    assert.deepEqual(now.map((c) => [c.born, !!c.open]), was.map((c) => [c.born, !!c.open]), text);
    for (let i = 0; i < was.length; i++) assert.ok(near(now[i].len, was[i].len, 1e-5) && near(now[i].tw, was[i].tw, 1e-5), `${text}: cut ${was[i].born}`);
    // (to the five places an address keeps of a length)
    assert.ok(near(funnelDepth(back), funnelDepth(m), 2e-4) || (funnelDepth(back) === funnelDepth(m)), `${text}: the place: ${funnelDepth(m)} deep, and ${funnelDepth(back)} when the address is opened`);
    const s0 = scene(m, 2.6), s1 = scene(back, 2.6);
    for (const c of s0.cones) if (c.p[2] < Math.cosh(2)) assert.ok(s1.cones.some((q) => q.f === c.f && dist(q.p, c.p) < 2e-4), text + ': the picture');
    if (text === '2222f' || text === '23456f') assert.ok(cuts >= 2, text + ': cut down to pants');
  }
  // a cuff is never joined away: it has no Join
  const m = modelOf('222f');
  const open = piecesOf(m)[0];
  doCut(m, open.ends[0], open.ends[1]);
  const made = cutsOf(m).find((c) => !c.open);
  doJoin(m, made.id);
  assert.equal(cutsOf(m).length, 1);
  assert.ok(cutsOf(m)[0].open && checkState(m.st) === null);
});

/**
 * A rim as points of the picture: laid at the copy of its feature nearest the middle (the copy of a cuff: the one whose
 * frame is no mirror image). Given `was`, the rim as laid before a change, it is laid at the copy that stands where that
 * one stood instead: a cone point's copy nearest its place, a cuff's nearest its line (along which its frame may have
 * moved). (`out.at` is where the copy stands, `out.line` the line of a cuff's.)
 */
function laid(m, key, rim, sc, was = null) {
  const cone = key[0] === 'f';
  // (a cuff's copies on its old line, and of those the one whose frame stands nearest where its frame stood: the rim
  // runs one turn of the cuff from its frame)
  const far = !was ? (r) => r.p[2] : cone ? (r) => dist(r.p, was.at) : (r) => (Math.abs(mdot(r.p, was.line)) > 1e-6 ? 1e6 : 0) + dist(r.p, was.at);
  const nearest = (list, ok) => { let b = null; for (const r of list) if (ok(r) && (!b || far(r) < far(b))) b = r; return b; };
  const hit = cone ? nearest(sc.cones, (c) => 'f' + c.f === key) : /[-+]$/.test(key) ? nearest(sc.rows, (r) => 'c' + r.c + (r.s ? '+' : '-') === key) : nearest(sc.edges, (r) => 'c' + r.c === key && det(r.F) > 0);
  const T = cone ? hit.T : hit.F;
  const out = rim.pts.map((q) => apply(T, q));
  out.T = T;
  out.at = hit.p;
  out.line = cone ? null : [T[1], T[4], T[7]];
  return out;
}
/** How far everything stands from the point y of the picture, as the cells count it: a cone point by the distance, a funnel from the curve FUNNEL_DEEP beyond its cuff. Sorted. */
function measures(sc, y) {
  const out = [];
  for (const c of sc.cones) out.push(dist(c.p, y));
  for (const l of sc.funnels) out.push(Math.asinh(mdot(y, l.n)) + FUNNEL_DEEP);
  return out.sort((a, b) => a - b);
}

test('the cells of a surface with funnels: a rim for every feature, each point of it as near to its feature as to the next', () => {
  let rays = 0, tight = 0;
  for (const text of ['23f', 'fff', '222f', '33ff', '2222f', '22f']) {
    const m = modelOf(text), F = featuresOf(m), got = rims(m, {}, 1, { raw: true, own: 1 }), sc = scene(m, 7.4);
    for (const x of F) {
      const rim = got[x.key];
      assert.ok(rim && rim.pts.length >= 20 && rim.pts.every((q) => q.every(Number.isFinite)), `${text}: ${x.name} has a rim`);
      assert.equal(rim.open, x.kind !== 'cone', `${text}: ${x.name}`);
      if (x.kind === 'funnel') {
        // measured from the curve FUNNEL_DEEP beyond the cuff: a point off[k] from it stands off[k] - FUNNEL_DEEP above the cuff, and the rim runs one turn
        assert.equal(rim.deep, FUNNEL_DEEP);
        const n = rim.pts.length - 1, len = m.st.cuts[x.cut].len;
        for (let k = 0; k <= n; k += 4) assert.ok(near(Math.asinh(rim.pts[k][1]), rim.off[k % n] - FUNNEL_DEEP, 1e-9), `${text}: ${x.name}: point ${k}`);
        assert.ok(dist(apply(tx(len), rim.pts[0]), rim.pts[n]) < 1e-9, `${text}: ${x.name}: a turn of ${len}`);
        assert.ok(rim.off.every((d) => d > 1e-3), `${text}: ${x.name}: nowhere pinched onto the curve it is measured from`);
      }
      const line = laid(m, x.key, rim, sc), n = rim.open ? line.length - 1 : line.length;
      for (let k = 0; k < n; k += 3) {
        const ms = measures(sc, line[k]);
        // (the nearest thing is the feature itself; held back by the walk's reach, the next is farther still)
        assert.ok(ms[0] > 1e-3 && ms[0] <= RMAX + 1e-6, `${text}: ${x.name}: ray ${k}: ${ms[0]} off`);
        if (ms[0] < RMAX - 1e-4) { assert.ok(Math.abs(ms[1] - ms[0]) < 2e-6, `${text}: ${x.name}: ray ${k}: the rim is ${ms[0].toFixed(6)} from its feature, and the next thing ${ms[1].toFixed(6)} from it`); tight++; }
        else assert.ok(ms[1] >= ms[0] - 1e-6, `${text}: ${x.name}: ray ${k}`);
        rays++;
      }
    }
    // with no tile dropped from the walk the rims are the same
    const all = rims(m, {}, 1, { raw: true, own: 1, everything: true });
    for (const x of F) for (let k = 0; k < got[x.key].pts.length; k += 5) assert.ok(dist(got[x.key].pts[k], all[x.key].pts[k]) < 1e-9, `${text}: ${x.name}: measured, not searched for`);
  }
  assert.ok(rays > 500 && tight > 0.8 * rays, `${rays} rays tried, ${tight} of them up against a neighbour`);
});

/** Every rim as numbers that do not depend on how it is laid. */
function profiles(m) {
  const got = rims(m, {}), out = {};
  for (const x of featuresOf(m)) { const rim = got[x.key]; out[x.key] = rim.off ? Array.from(rim.off) : [rim.reach, rim.pts.length]; }
  return out;
}

test('no cell jumps as a cuff is made longer or shorter, or a cut beside it turned: over the whole run of every slider', () => {
  const apart = (M, A, B = null) => { let worst = 0, where = ''; for (const key of Object.keys(M)) { if (!A[key] || A[key].length !== M[key].length) return { d: Infinity, where: key }; let d = 0; for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k]))); if (d > worst) { worst = d; where = key; } } return { d: worst, where }; };
  const jumps = (addr, set, lo, hi, steps, tol = 0.03) => {
    const shape = (v) => { const m = decode(addr); set(m, v); return profiles(m); }, found = [];
    const check = (va, A, vb, B, depth) => {
      const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
      if (off.d <= tol / 2) return;
      if (vb - va < 1e-6 || depth > 22) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
      check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
    };
    let va = lo, A = shape(lo);
    for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
    return found;
  };
  for (const text of ['22f', '23f', 'fff', '222f']) {
    const m = modelOf(text);
    if (text === '222f') { const p = piecesOf(m)[0]; doCut(m, p.ends[0], p.ends[1]); }
    const addr = encode(m);
    for (const c of cutsOf(m)) {
      assert.deepEqual(jumps(addr, (mm, v) => setLen(mm, c.id, v), 0.6, 7, 10), [], `${text}: Length of the cut ${c.id}`);
      if (!c.open) assert.deepEqual(jumps(addr, (mm, v) => setTw(mm, c.id, v), -0.5, 0.5, 8), [], `${text}: Twist of the cut ${c.id}`);
    }
  }
});

test('a Cut does not move the cells of a surface with funnels: every rim is the same curve after it', () => {
  const off = (x, line) => { let d = Infinity; for (let i = 0; i < line.length; i++) { d = Math.min(d, dist(x, line[i])); const b = line[(i + 1) % line.length], mid = [line[i][0] + b[0], line[i][1] + b[1], line[i][2] + b[2]], l = Math.sqrt(mid[2] * mid[2] - mid[0] * mid[0] - mid[1] * mid[1]); d = Math.min(d, dist(x, [mid[0] / l, mid[1] / l, mid[2] / l])); } return d; };
  for (const text of ['222f', '33ff', '2222f']) {
    const m = modelOf(text), before = rims(m), sc0 = scene(m, 7.2), F = featuresOf(m);
    const lines0 = Object.fromEntries(F.map((x) => [x.key, laid(m, x.key, before[x.key], sc0)]));
    const open = piecesOf(m).find((p) => p.ends.length >= 4), fi = open.ends.findIndex((e) => e.c !== undefined);
    doCut(m, open.ends[fi], open.ends[(fi + 1) % open.ends.length]);
    const after = rims(m), sc1 = scene(m, 7.2);
    for (const x of F) {
      // (a rim after the cut is laid at the copy that stands where its copy did before: on 2222f two copies of P2
      // stand 3.6 apart at one distance from the middle, the same to 3e-14, and so do two of the funnel's cuff; which
      // of them came out the nearer after the cut was a matter of the last digits of the new view)
      const was = lines0[x.key], now = laid(m, x.key, after[x.key], sc1, was);
      let worst = 0, tried = 0;
      // (a cuff's rim is counted from another point of its cuff after the cut: the same curve, other corners; a turn on or back it is the same)
      for (let i = 0; i < now.length; i += 2) { const d = off(now[i], was); if (x.kind !== 'cone' && d > 0.1) continue; worst = Math.max(worst, d); tried++; }
      assert.ok(tried > 5 && worst < 0.06, `${text}: ${x.name}: its rim moved by ${worst.toFixed(3)} (${tried} points)`);
    }
  }
});

test('the other prints have their cells too: pebbles, rings and ripples of a surface with funnels, 22f among them', () => {
  for (const text of ['22f', '23f', 'fff', '222f']) {
    const m = modelOf(text);
    assert.ok(rippleStep(m) > 0.05 && Number.isFinite(rippleStep(m)), `${text}: the ripples' step ${rippleStep(m)}`);
    for (const kind of CELL_PRINTS) {
      const got = printOf(m, {}, kind);
      for (const x of featuresOf(m)) assert.ok(got[x.key], `${text}: ${kind}: ${x.name}`);
      assert.ok(JSON.stringify(got, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? 'BAD' : ArrayBuffer.isView(v) ? Array.from(v) : v)).indexOf('BAD') < 0, `${text}: ${kind}: every number finite`);
    }
  }
});

test('the picture lists each cuff with its side, and a tap in a funnel chooses it', () => {
  for (const text of ['23f', 'fff', '222f', 'of']) {
    const m = modelOf(text), sc = scene(m, 4.6);
    assert.ok(sc.funnels.length >= funnelsOf(m), text);
    for (const l of sc.funnels) {
      assert.ok(near(mdot(l.n, l.n), 1, 1e-7 * (1 + l.n[2] * l.n[2])) && isFunnel(m.st, l.c), text);
      // towards the pattern: every cone point and every tile's middle lies on its side
      for (const c of sc.cones) assert.ok(mdot(c.p, l.n) > -1e-7 * c.p[2], text + ': a cone point beyond a cuff');
    }
    // one entry for a line and side
    for (let i = 0; i < sc.funnels.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(...sc.funnels[i].n.map((v, k) => v - sc.funnels[j].n[k])) > 1e-6, text + ': a cuff listed twice');
    // a tap well inside a funnel chooses it; a tap on the pattern far from every cuff does not
    const l = sc.funnels.slice().sort((a, b) => Math.abs(a.n[2]) - Math.abs(b.n[2]))[0];
    const foot = [l.n[2] * l.n[0], l.n[2] * l.n[1], 1 + l.n[2] * l.n[2]].map((v) => v / Math.sqrt(1 + l.n[2] * l.n[2]));
    const inFunnel = [0, 1, 2].map((k) => foot[k] * Math.cosh(0.8) - l.n[k] * Math.sinh(0.8));
    const hit = pick(m, sc, inFunnel, 0.2, 0.15);
    assert.ok(hit && String(hit.c) === String(l.c), `${text}: a tap 0.8 deep in a funnel: ${JSON.stringify(hit)}`);
  }
});

test('on the figure a funnel is a bell: the neck of a mirror, flared open, and no pane of glass', () => {
  assert.ok(near(BELL.wide, Math.sqrt(1 + 1 / (BELL_A * BELL_A)), 1e-9) && BELL.len > 1.4 && BELL.len < 2 && BELL.rings.length >= 12);
  // (it is the surface of revolution of a true funnel: its rings widen all the way, and the last stands upright)
  for (let i = 1; i < BELL.rings.length; i++) assert.ok(BELL.rings[i].B > BELL.rings[i - 1].B && BELL.rings[i].A > BELL.rings[i - 1].A);
  assert.ok(near(BELL.rings[0].B, 1, 1e-12) && near(BELL.rings[0].A, 0, 1e-12) && Math.abs(BELL.rings[BELL.rings.length - 1].nB) < 1e-6);
  const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  for (const text of ['22f', 'fff', '222f', 'of', '2f*']) {
    const m = modelOf(text), P = pose(build(viewOf(m)), viewOf(m));
    const ends = P.pieces.flatMap((p) => p.ends), bells = ends.filter((e) => e.flare);
    assert.equal(bells.length, funnelsOf(m), text);
    for (const e of bells) assert.ok(e.kind === 'mirror' && e.bell === BELL && e.rimC.every(Number.isFinite) && e.rimR > 0, text);
    for (const e of ends) if (e.kind === 'mirror' && !e.flare) assert.ok(!e.bell, text + ': a mirror keeps its glass');
  }
});

test('in the weave a cuff is a curve of its own, and no mirror: nothing is reflected in it', () => {
  const W = weave(modelOf('fff'), null, {});
  assert.equal(W.classes.length, 3);
  for (const c of W.classes) assert.ok(c.cut !== undefined && !c.mirror && near(c.len, FUNNEL0, 1e-6), JSON.stringify([c.len, c.cut, c.mirror]));
  // (beside a true mirror: the mirror is still one)
  const V = weave(modelOf('2f*'), null, {});
  const m2 = modelOf('2f*'), cuff = cutsOf(m2).find((c) => c.open).id, mir = cutsOf(m2).find((c) => !c.open).id;
  for (const c of V.classes) { if (String(c.cut) === String(cuff)) assert.ok(!c.mirror); if (String(c.cut) === String(mir)) assert.ok(c.mirror); }
});

// His note of Sat 5 Dec 2026, 10:53, of the torus with a funnel: "If I keep scrolling up, I hit the funnel and make it
// so that the default orientation is made so that I keep scrolling up forever without hitting this funnel edge".
// tree.js, funnelView.
test('the closed geodesics near the middle: lines of the plane with their two ends on the rim, each the axis of a motion of the pattern', () => {
  for (const text of ['of', 'fff', '23f', 'oof', '222f', '33ff', '2ff']) {
    const m = modelOf(text), lines = closedLines(m.geo, 6);
    assert.ok(lines.length >= 2, `${text}: ${lines.length} lines`);
    for (const l of lines) {
      assert.ok(l.len > 0 && Number.isFinite(l.len), `${text}: a length`);
      assert.ok(near(mdot(l.n, l.n), 1, 1e-9), `${text}: the line's vector has length 1`);
      // (an end is a point of the rim, written [cos, sin, 1], and lies on the line)
      for (const e of [l.to, l.from]) {
        assert.ok(near(e[2], 1, 1e-12) && near(e[0] * e[0] + e[1] * e[1], 1, 1e-7), `${text}: an end is on the rim (${e[0] * e[0] + e[1] * e[1]})`);
        assert.ok(Math.abs(mdot(e, l.n)) < 1e-6, `${text}: an end is on its line (${mdot(e, l.n)})`);
      }
      assert.ok(Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]) > 1e-3, `${text}: two ends`);
    }
    // (one line is listed once)
    const keys = new Set(lines.map((l) => [Math.atan2(l.to[1], l.to[0]), Math.atan2(l.from[1], l.from[0])].sort((a, b) => a - b).map((a) => a.toFixed(6)).join(':')));
    assert.equal(keys.size, lines.length, `${text}: no line twice`);
    // (a slide along a line by its length lays the pattern on itself: a point of the line slid so far along it is
    // the same point of the surface, so the tile that holds it is a copy of the tile that held it)
    const l = lines.reduce((a, b) => (b.len < a.len ? b : a));
    const foot = (() => { const c = mdot(ORIGIN, l.n); const p = [ORIGIN[0] - c * l.n[0], ORIGIN[1] - c * l.n[1], ORIGIN[2] - c * l.n[2]]; const q = Math.sqrt(-mdot(p, p)); return [p[0] / q, p[1] / q, p[2] / q]; })();
    assert.ok(Math.abs(mdot(foot, l.n)) < 1e-9);
    // (the direction along the line at the foot: towards `to`)
    const t = (() => { const e = l.to, c = -mdot(e, foot); const v = [e[0] - c * foot[0], e[1] - c * foot[1], e[2] - c * foot[2]]; const q = Math.sqrt(mdot(v, v)); return [v[0] / q, v[1] / q, v[2] / q]; })();
    const far = [Math.cosh(l.len) * foot[0] + Math.sinh(l.len) * t[0], Math.cosh(l.len) * foot[1] + Math.sinh(l.len) * t[1], Math.cosh(l.len) * foot[2] + Math.sinh(l.len) * t[2]];
    const a = locate(m.geo, foot), b = locate(m.geo, far);
    if (a && b) assert.equal(a.y, b.y, `${text}: the shortest line's length brings a point of it to its own copy`);
  }
});

test('a surface with a funnel and no cusp opens on its shortest closed geodesic that is no cuff, upright: an end straight up, the other straight down', () => {
  // (oof stood in this list until Sun 6 Dec 2026: it is built standing on its middle pair now and opens on the closed
  // geodesic through that pair's body, which is not its shortest: middle-pair.test.js)
  for (const text of ['of', 'fff', '23f', '222f', '33ff', '2ff', 'off', 'o2f', '2222f', 'o33f', 'ofx']) {
    const m = modelOf(text);
    assert.ok(m.st.view.every(Number.isFinite), text);
    const lines = closedLines(m.geo, 7);
    // (the middle of the picture is on a line: which)
    const on = lines.filter((l) => Math.abs(mdot(ORIGIN, l.n)) < 1e-9);
    assert.ok(on.length >= 1, `${text}: the middle is on a closed geodesic (the nearest is ${Math.min(...lines.map((l) => Math.abs(mdot(ORIGIN, l.n)))).toExponential(1)} off)`);
    const l = on.reduce((a, b) => (b.len < a.len ? b : a));
    const ends = [l.to, l.from].sort((a, b) => b[1] - a[1]);
    assert.ok(Math.abs(ends[0][0]) < 1e-9 && near(ends[0][1], 1, 1e-9), `${text}: an end straight up (${ends[0]})`);
    assert.ok(Math.abs(ends[1][0]) < 1e-9 && near(ends[1][1], -1, 1e-9), `${text}: the other straight down (${ends[1]})`);
    // (it is no cuff: there is pattern on both hands of it; and the middle stands on a tile, in no funnel)
    assert.equal(alongFunnel(m.geo, l), false, `${text}: not along a funnel`);
    assert.equal(funnelAt(m.geo), null, `${text}: the middle is in no funnel`);
    assert.equal(funnelDepth(m), -Infinity, text);
    // (the shortest of its kind that is seen from there)
    for (const k of closedLines(m.geo, 5.5)) if (!alongFunnel(m.geo, k)) assert.ok(k.len > l.len - 1e-6, `${text}: a shorter one, ${k.len} against ${l.len}`);
    // (a cuff is a closed geodesic too, and is told apart: the line of a funnel's edge has a funnel beside it)
    const cuffs = lines.filter((k) => alongFunnel(m.geo, k));
    for (const k of cuffs) assert.ok(Math.abs(mdot(ORIGIN, k.n)) > 1e-6, `${text}: the middle is on no cuff`);
  }
  // (going up along that line, and down, the middle never comes into a funnel: it is a closed geodesic of the surface)
  for (const text of ['of', '23f', 'fff']) {
    const m = modelOf(text);
    for (const sg of [1, -1]) for (let d = 0.25; d <= 12; d += 0.25) {
      const p = [0, sg * Math.sinh(d), Math.cosh(d)];
      assert.equal(funnelAt(m.geo, p), null, `${text}: ${sg > 0 ? 'up' : 'down'} by ${d}`);
    }
  }
});

test('a surface with a cusp, a tube, and a surface with a way up of its own stand as before: not put on a closed geodesic', () => {
  // (2if has a cusp and stands as the books draw it; 22f is a tube with two points on its one closed geodesic, the cuff)
  for (const text of ['2if', 'i2ff']) {
    const m = modelOf(text);
    const up = closedLines(m.geo, 6).filter((l) => Math.abs(mdot(ORIGIN, l.n)) < 1e-9 && Math.abs(l.to[0]) < 1e-9 && Math.abs(l.from[0]) < 1e-9);
    assert.equal(up.length, 0, `${text}: no closed geodesic upright through the middle`);
  }
});

test('A2: funnel tint shader uses separate aTint/vTint linear color so funnel fills match 2D sRGB without altering cuffs', async () => {
  const { readFileSync } = await import('node:fs');
  const layersSrc = readFileSync(new URL('../src/chain-gl-layers.js', import.meta.url), 'utf8');
  const shadersSrc = readFileSync(new URL('../src/chain-gl-shaders.js', import.meta.url), 'utf8');
  assert.ok(shadersSrc.includes('layout(location=4) in vec4 aTint;'), 'FUNNEL_VS declares aTint');
  assert.ok(shadersSrc.includes('in vec4 vTint;'), 'FUNNEL_FS reads vTint');
  assert.ok(shadersSrc.includes('float fillA = vTint.a * areaCov;'), 'FUNNEL_FS composites tint using vTint.rgb');
  assert.ok(layersSrc.includes('const tintC4 = sharpLinear ? toColor4Over('), 'drawFunnelTintLayer keeps full toColor4Over RGBA');
  assert.ok(layersSrc.includes('funnelBuf[o + 12] = tintC4[0];'), 'drawFunnelTintLayer writes tintC4[0..3] into aTint');
});

