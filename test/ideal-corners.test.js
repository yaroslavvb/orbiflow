// ideal-corners.test.js — a corner of a mirror at infinity: an ∞ after a ∗ (his ask, Tue 1 Dec 2026: "follow this
// advice of Neon to implement * infintiy combinations ... in the visualizer").
// A crown is built as the double of its region across the mirror, and a corner of order ∞ is a cusp of that double:
// the surfaces themselves were there as soon as the page's reader let them in. What these tests hold is what is
// drawn at such a corner (the mirror's lines that run to it, the print between them, the collar that stops before
// it), what is refused and why, and that a Cut, a slider, a tap and the picture's wall know the corner.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, apply, inv, dist, mdot, mcross, unitLn, fromDisc, reflect, rot, tx, horoDist, footOn, toOrigin, ORIGIN, TAU } from '../src/hyp.js';
import { defaultState, geometry, checkState, pieces, reroot, keyOf, cusped } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { TileSet } from '../src/tile-set.js';
import { cut } from '../src/carve.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, setLen, setTw, encode, decode, sigText, sigToken, shift, settle, fence, cuspDepth, CUSP_DEPTH_MAX } from '../src/model.js';
import { friezeOf, FRIEZES } from '../src/signature.js';
import { scene, rims, pick, neckDepth, FAR, CUSP_DEEP, FUNNEL_DEEP, NECK_SHARE, OVERLAP } from '../src/pattern.js';
import { kaleidoPolys, CORNER_SIZE } from '../src/commas.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { rng } from './support.js';

const INF = Infinity;
const IDEAL = [[[2, 2], 0, [[INF]]], [[2, 3], 0, [[INF]]], [[3, 3], 0, [[2, INF]]], [[3, 3], 0, [[INF, INF]]], [[], 1, [[INF]]], [[INF, INF], 0, [[INF]]], [[2], 0, [[INF], [INF]]], [[2, 2], 0, [[INF, INF, INF]]], [[2, 2, 2], 0, [[INF]]], [[2, 3], 0, [[INF], []]]];
const ord = (o) => (o === INF ? '∞' : String(o));
const nameOf = ([orders, H, mirrors]) => 'o'.repeat(H) + orders.map(ord).join('') + mirrors.map((c) => '*' + c.map(ord).join('')).join('');
/** The copy of a corner at infinity whose horocycle of length 1 is the largest in the picture. */
const bigTip = (sc) => sc.tips.slice().sort((a, b) => a.X[2] - b.X[2])[0];
/** Where a point lies by a horocycle (in the frame T on it, heading along it, its ideal point on the right): how far along, and how far out. */
const alongOf = (T, p) => { const q = apply(inv(T), p); return { s: q[0] / (q[1] + q[2]), h: Math.log(q[1] + q[2]) }; };
/** Stand the picture's middle `depth` inside the horocycle of length 1 of the nearest copy of a corner at infinity. */
function toCorner(m, depth = 0) {
  const X = bigTip(scene(m, 5)).X, phi = Math.atan2(X[1], X[0]);
  shift(m, mul(mul(rot(phi), tx(-(Math.log(X[2]) + depth))), rot(-phi)));
  settle(m);
  return m;
}

test('an ∞ after a ∗ is a corner at infinity: read as ∞ or i, written with ∞, with i in an address; what is flat or too small is refused with its reason', () => {
  assert.deepEqual(parseSignature('22*∞'), { orders: [2, 2], handles: 0, mirrors: [[INF]] });
  assert.deepEqual(parseSignature('22*i'), { orders: [2, 2], handles: 0, mirrors: [[INF]] });
  assert.deepEqual(parseSignature('o ∗ ∞'), { orders: [], handles: 1, mirrors: [[INF]] });
  assert.deepEqual(parseSignature('33*2I'), { orders: [3, 3], handles: 0, mirrors: [[2, INF]] });
  assert.deepEqual(parseSignature('i3*i*'), { orders: [INF, 3], handles: 0, mirrors: [[INF], []] });
  for (const [text, want] of [['22*∞', '22*∞'], ['23*i', '23*∞'], ['o*i', 'o*∞'], ['33*2i', '33*2∞'], ['33*ii', '33*∞∞'], ['2*i*i', '2*∞*∞'], ['ii*i', '∞∞*∞'], ['22*iii', '22*∞∞∞']]) {
    const r = parseSignature(text);
    assert.ok(r.orders, text + ': ' + r.error);
    assert.equal(sigText(makeModel(r)), want);
  }
  // Extended support: 2*∞ and *∞∞ are flat friezes; 3*∞, *23∞, 2*∞∞, ∞*∞, *∞∞∞ are hyperbolic mirror doubles!
  assert.equal(makeModel(parseSignature('2*∞')).kind, 'E');
  assert.equal(makeModel(parseSignature('*∞∞')).kind, 'E');
  for (const text of ['3*∞', '*23∞', '2*∞∞', '∞*∞', '*∞∞∞']) {
    const mH = makeModel(parseSignature(text));
    assert.equal(mH.kind, 'H', text);
    assert.ok(mH.st.mirrorDouble, text + ' uses mirrorDouble');
  }
  // All seven friezes parse cleanly, build Euclidean models, and match friezeOf / FRIEZES
  for (const [text, key] of [['∞∞', 'ii'], ['ii', 'ii'], ['∞×', 'ix'], ['ix', 'ix'], ['∞*', 'i*'], ['i∗', 'i*'], ['*∞∞', '*ii'], ['∗ii', '*ii'], ['22∞', '22i'], ['2i2', '22i'], ['i22', '22i'], ['2*∞', '2*i'], ['2∗i', '2*i'], ['*22∞', '*22i'], ['∗2i2', '*22i'], ['*i22', '*22i']]) {
    const r = parseSignature(text);
    assert.ok(r.orders && r.frieze === key && r.kind === 'E', `${text}: ${JSON.stringify(r)}`);
    assert.equal(makeModel(r).kind, 'E');
    assert.equal(friezeOf(text), key);
    assert.ok(FRIEZES[key]);
  }
  assert.equal(Object.keys(FRIEZES).length, 7);
  // and nothing else is: what is hyperbolic, what has no ∞, what is flat with no end at infinity
  for (const text of ['22*∞', '23∞', '2∞∞', '∞∞∞', '2222', '22*', '*2222', '**', 'o', '3*∞', '*23∞', '∞*∞', '2*∞∞', '22∞∞', '*222∞', 'x', '2x', '', '∞']) assert.equal(friezeOf(text), null, text);
  assert.equal(makeModel(parseSignature('22*')).kind, 'E', 'without the corner 22* is flat still');
  // names, and the address
  const m = makeModel(parseSignature('33*2∞'));
  assert.deepEqual(featuresOf(m).map((x) => x.name + ':' + x.kind), ['P3:cone', 'Q3:cone', '∗2∞:crown']);
  assert.deepEqual(cutsOf(m).find((c) => c.crown !== undefined).corners, [2, INF]);
  assert.equal(sigToken(m), '33*2i');
  const neck = cutsOf(m).find((c) => c.crown !== undefined).id;
  setTw(m, neck, 0.21); setLen(m, neck, 3.3);
  const addr = encode(m);
  assert.match(addr, /^k=33\*2i&/);
  assert.ok(!/∞/.test(addr), 'no ∞ in an address');
  const back = decode(addr);
  assert.equal(encode(back), addr);
  assert.equal(sigText(back), '33*2∞');
  assert.equal(encode(decode(addr.replace('33*2i', '33*2∞'))), addr, 'an address typed with ∞ itself is read as well');
  // a surface has a cusp if a cone point or a corner is at infinity
  assert.ok(cusped(m.st) && cusped(makeModel(parseSignature('23∞')).st) && !cusped(makeModel(parseSignature('33*23')).st));
});

test('surfaces with a corner at infinity tile the plane once, whatever their numbers', () => {
  const R = rng(31);
  for (const sig of IDEAL) {
    const [orders, H, mirrors] = sig;
    for (let trial = 0; trial < 3; trial++) {
      const st = defaultState(orders, H, mirrors);
      if (trial) for (const c of Object.values(st.cuts)) { c.len = 1 + 3 * R(); if (c.mir === undefined && c.arc === undefined) c.tw = R() - 0.5; }
      reroot(st);
      assert.equal(checkState(st), null, nameOf(sig));
      assert.ok(cusped(st), nameOf(sig));
      const geo = geometry(st);
      for (let q = 0; q < 30; q++) {
        const r = 0.9 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        const here = locate(geo, x);
        assert.ok(here, `${nameOf(sig)} trial ${trial}: a point lies in no tile`);
        let count = 0, edge = false;
        const seen = new TileSet(), todo = [here];
        seen.add(here.y, here.par, apply(here.M, geo.hex[here.y].centre));
        while (todo.length && seen.n < 400) {
          const t = todo.pop(), Hx = geo.hex[t.y], loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of Hx.sides) if (s.chord === undefined) m = Math.max(m, mdot(loc, s.n));
          if (!Hx.flat) { if (m < -1e-7 * x[2]) count++; else if (m < 1e-7 * x[2]) edge = true; }
          if (m > 1.5) continue;                                          // (far from x: nothing beyond it holds x)
          for (const nb of geo.nb[t.y][t.par]) { const u = { y: nb.y, par: nb.par, M: mul(t.M, nb.M) }; if (seen.add(u.y, u.par, apply(u.M, geo.hex[u.y].centre))) todo.push(u); }
        }
        if (!edge) assert.equal(count, 1, `${nameOf(sig)} trial ${trial}: a point lies in ${count} tiles`);
      }
    }
  }
});

test('a crown whose one corner is at infinity has no number of its own: its mirror stands d off its neck, sinh(ℓ/2) sinh d = 1', () => {
  // (Neon's formula: the crown's region is two Lambert quadrilaterals with an ideal vertex, back to back)
  for (const text of ['33*∞', '22*∞', 'o*∞']) {
    for (const L of [0.9, 1.7, 2.4, 3.6, 5.5]) {
      const m = makeModel(parseSignature(text)), neck = cutsOf(m).find((c) => c.crown !== undefined).id;
      assert.ok(Object.values(m.st.cuts).every((c) => c.arc === undefined), text + ': no arc is held still behind the neck');
      setLen(m, neck, L);
      // (the neck is brought to the middle, and its mirror with it. Until Sun 27 Dec 2026 a Length held its own cut's line where that was: slider-hold.js)
      const necksOf = (sc) => sc.lines.filter((l) => String(l.c) === String(neck)), { n: near } = necksOf(scene(m, 5)).reduce((a, b) => (Math.abs(b.n[2]) < Math.abs(a.n[2]) ? b : a));
      shift(m, toOrigin(footOn(ORIGIN, near)));
      const len = cutsOf(m).find((c) => c.id === neck).len, sc = scene(m, 5), want = Math.asinh(1 / Math.sinh(len / 2));
      assert.ok(Math.abs(len - L) < 1e-12);
      const necks = necksOf(sc);
      let n = 0;
      for (const [a, b, spread] of sc.segs) {
        if (Math.min(a[2], b[2]) > Math.cosh(2.6)) continue;
        assert.ok(spread > 0, 'a stretch that runs to the corner says how crowded it is there');
        const ns = unitLn(mcross(a, b));
        let best = Infinity;
        for (const l of necks) { const c = Math.abs(mdot(ns, l.n)); if (c > 1) best = Math.min(best, Math.acosh(c)); }
        assert.ok(Math.abs(best - want) < 1e-8, `${text}, neck ${L}: the mirror stands ${best} off the neck, not ${want}`);
        n++;
      }
      assert.ok(n >= 2, `${text}, neck ${L}: stretches of the mirror near the middle`);
    }
  }
});

test('the mirror runs to a corner at infinity: its lines there stand half a unit apart on the corner\'s horocycle, end beyond the rim, and say how crowded they are', () => {
  for (const text of ['22*∞', '33*2∞', '33*∞∞', 'o*∞', '2*∞*∞', '∞∞*∞']) {
    // (the picture stands on the corner's horocycle of length 1)
    const m = toCorner(makeModel(parseSignature(text))), sc = scene(m, 5), tip = bigTip(sc), X = tip.X;
    assert.ok(sc.tips.length >= 3 && Math.abs(X[2] - 1) < 1e-6, text + ': corners at infinity in the picture');
    // every stretch with an end at infinity ends far beyond the rim of the picture, and has its spread
    for (const [a, b, spread] of sc.segs) if (spread !== undefined) assert.ok(Math.max(a[2], b[2]) > Math.cosh(FAR - 0.1) && spread > 0, text);
    // the lines that run to this copy of the corner: each by where it crosses the horocycle, counted from the middle
    // of the picture in the half plane where the corner is at infinity and the middle at height 1
    const fan = [];
    for (const [a, b, spread] of sc.segs) {
      if (spread === undefined) continue;
      const [near, far] = horoDist(a, X) > horoDist(b, X) ? [a, b] : [b, a];
      if (!(horoDist(far, X) < -2)) continue;                             // (its far end is not at this corner)
      const n = unitLn(mcross(near, X));
      if (Math.abs(mdot(n, far)) > 1e-6 * far[2]) continue;
      fan.push({ s: -n[2], spread, both: Math.min(a[2], b[2]) > Math.cosh(FAR - 0.1) });
    }
    fan.sort((p, q) => p.s - q.s);
    const lines = fan.filter((p, i) => i === 0 || p.s - fan[i - 1].s > 1e-7).filter((p) => Math.abs(p.s) < 3);
    assert.ok(lines.length >= 4, `${text}: ${lines.length} lines to the nearest corner`);
    const rho = (s) => s / (1 + Math.sqrt(1 + s * s)), near0 = (s) => (X[2] / 2) / (Math.sqrt(1 + s * s) * (1 + Math.sqrt(1 + s * s)));
    for (let i = 0; i + 1 < lines.length; i++) {
      const p = lines[i], q = lines[i + 1];
      assert.ok(Math.abs(q.s - p.s - X[2] / 2) < 1e-7 * (1 + X[2]), `${text}: two lines to one corner stand ${(q.s - p.s) / X[2]} of its horocycle apart, not a half`);
      // the spread of a line: how far it and the next one are apart in the disc where they come nearest the middle
      if (!p.both) assert.ok(Math.abs(p.spread - near0(p.s)) < 1e-9, text);
      else assert.ok(p.spread <= near0(p.s) + 1e-9, text);
      if (p.s * q.s > 0) { const gap = rho(q.s) - rho(p.s); assert.ok(gap >= Math.min(near0(p.s), near0(q.s)) - 1e-9 && gap <= Math.max(near0(p.s), near0(q.s)) + 1e-9, text); }
    }
  }
});

test('a stretch names the corners it runs to, and in the disc the room between two lines to a corner goes by the distance from the corner\'s place on the rim alone', () => {
  // What the page's drawing of these lines rests on (disc.js): next to one another they are -<p, X> / 2 apart at p,
  // which the disc shows 1 / (1 + z) as large, and that is X[2] r^2 / 4, r the distance in the disc from p to the
  // corner's place on the rim. So the ink of the crowd can go by r; and no line has anywhere more than four times
  // its spread to itself, so one with too little need not be drawn.
  const r = rng(77);
  for (const text of ['22*∞', '33*2∞', '33*∞∞', 'o*∞']) {
    for (const stand of [0, 1]) {
      const m = makeModel(parseSignature(text));
      if (stand) toCorner(m, 1.2);
      const sc = scene(m, 5);
      let n = 0, two = 0;
      for (const [a, b, spread, tips] of sc.segs) {
        if (spread === undefined) { assert.equal(tips, undefined, text + ': a stretch between two corners that are points names none'); continue; }
        assert.ok(tips.length === 1 || tips.length === 2, text);
        for (const T of tips) {
          assert.ok(T[2] > 0 && Math.abs(mdot(T, T)) < 1e-9 * T[2] * T[2], text + ': a corner at infinity is given as a null vector');
          assert.ok(sc.tips.some((q) => Math.abs(q.X[0] - T[0]) + Math.abs(q.X[1] - T[1]) + Math.abs(q.X[2] - T[2]) < 1e-6 * T[2]), text + ': and is one of the picture\'s corners');
        }
        // (an end that runs to the corner X stands FAR inside its horocycle through the picture's middle, or deeper;
        // two corners: in the order of the stretch's ends; one: an end of the stretch is there)
        const deep = (p, T) => -mdot(p, T) / T[2], there = Math.exp(-FAR) * 1.01;                // (so far out, a number of four figures)
        if (tips.length === 2) { two++; assert.ok(deep(a, tips[0]) <= there && deep(b, tips[1]) <= there && deep(a, tips[1]) > 1 && deep(b, tips[0]) > 1, text + ': the first corner is at the first end'); }
        else assert.ok(Math.min(deep(a, tips[0]), deep(b, tips[0])) <= there, text + ': the stretch runs to its corner');
        for (let k = 0; k < 6; k++) {
          // (a point of the stretch, and the room there among the lines of each of its corners)
          const t = k < 5 ? (k + 0.5) / 5 : r(), q = [(1 - t) * a[0] + t * b[0], (1 - t) * a[1] + t * b[1], (1 - t) * a[2] + t * b[2]], w = Math.sqrt(-mdot(q, q)), p = [q[0] / w, q[1] / w, q[2] / w];
          let room = Infinity;
          for (const T of tips) {
            const gap = -mdot(p, T) / 2 / (1 + p[2]), dx = p[0] / (1 + p[2]) - T[0] / T[2], dy = p[1] / (1 + p[2]) - T[1] / T[2], byPlace = (T[2] * (dx * dx + dy * dy)) / 4;
            assert.ok(Math.abs(gap - byPlace) < 1e-9 * Math.max(1, gap), `${text}: the room ${gap} is not ${byPlace}`);
            room = Math.min(room, gap);
          }
          assert.ok(room <= 4 * spread * (1 + 1e-9), `${text}: ${room} to itself, with a spread of ${spread}`);
          n++;
        }
      }
      assert.ok(n >= 60, `${text}: ${n} points looked at`);
      if (text === '33*∞∞') assert.ok(two >= 2, text + ': stretches between two corners at infinity');
    }
  }
});

test('the pattern is reflected in every stretch of a mirror that runs to a corner at infinity', () => {
  for (const text of ['22*∞', '33*2∞', '23*∞∞', '∞3*∞']) {
    const m = makeModel(parseSignature(text)), sc = scene(m, 5.6);
    assert.ok(sc.segs.length >= 2 && sc.corners.some((c) => c.ideal), text);
    let checked = 0;
    for (const [a, b] of sc.segs) {
      const n = unitLn(mcross(a, b)), Rf = reflect(n);
      if (Math.abs(n[2]) > Math.sinh(1.6)) continue;                      // (a line that passes near the middle)
      assert.ok(Math.abs(mdot(n, a)) < 1e-7 * a[2] && Math.abs(mdot(n, b)) < 1e-7 * b[2]);
      for (const c of sc.cones) {
        const q = apply(Rf, c.p);
        if (c.p[2] > Math.cosh(2.6) || q[2] > Math.cosh(4.8)) continue;
        assert.ok(sc.cones.some((d) => d.f === c.f && dist(d.p, q) < 1e-5), `${text}: a copy of cone point ${c.f} has no image in a stretch of the mirror`);
        checked++;
      }
      if (checked > 60) break;
    }
    assert.ok(checked >= 1, text);
  }
});

test('the print of a corner at infinity: two commas along the horocycle, mirror images, one for each strip between two of the mirror\'s lines', () => {
  const polys = kaleidoPolys(INF, CORNER_SIZE), ID = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  assert.equal(polys.length, 2);
  // in the frame on the horocycle of length 1 at a line's foot: the first comma keeps to the strip ahead (0 to 1/2
  // along), the second is its mirror image in the line, and both lie outside that horocycle, clear of the corner
  for (const v of polys[0]) { const { s, h } = alongOf(ID, v); assert.ok(s > 0.01 && s < 0.49 && h > 0.02 && h < 0.6, `a point of the comma at ${s} along, ${h} out`); }
  assert.equal(polys[1].length, polys[0].length);
  polys[0].forEach((v, i) => assert.ok(Math.abs(polys[1][i][0] + v[0]) < 1e-12 && Math.abs(polys[1][i][1] - v[1]) < 1e-12 && Math.abs(polys[1][i][2] - v[2]) < 1e-12));
  for (const text of ['22*∞', '33*2∞', '33*∞∞', 'o*∞', '2*∞*∞']) {
    const m = toCorner(makeModel(parseSignature(text))), sc = scene(m, 5.2), tip = bigTip(sc), X = tip.X;
    // the frames at this copy of the corner: on its horocycle of length 1, one for every second line, so a unit apart
    const here = sc.corners.filter((c) => c.ideal && c.k === tip.k && Math.abs(horoDist(c.p, X)) < 1e-7);
    assert.ok(here.length >= 3, text);
    const T0 = here.slice().sort((a, b) => a.p[2] - b.p[2])[0].T, at = here.map((c) => alongOf(T0, c.p).s).sort((a, b) => a - b);
    for (let i = 0; i < at.length; i++) {
      assert.ok(Math.abs(at[i] - Math.round(at[i])) < 1e-6, `${text}: a frame stands ${at[i]} along the horocycle from another`);
      if (i) assert.equal(Math.round(at[i]) - Math.round(at[i - 1]), 1, `${text}: no frame is listed twice, none is left out`);
    }
    // every frame heads along the horocycle with the corner on its right, and none is a mirror image
    for (const c of here) { const d = alongOf(c.T, apply(c.T, [Math.sinh(0.1), 0, Math.cosh(0.1)])), det3 = c.T[0] * (c.T[4] * c.T[8] - c.T[5] * c.T[7]) - c.T[1] * (c.T[3] * c.T[8] - c.T[5] * c.T[6]) + c.T[2] * (c.T[3] * c.T[7] - c.T[4] * c.T[6]); assert.ok(d.s > 0 && Math.abs(horoDist(apply(c.T, [0, Math.sinh(-1), Math.cosh(1)]), X) + 1) < 1e-6); assert.ok(det3 !== 0); }
    // the commas, each by the middle of its outline: no two at one place, and the mirror image of each in every
    // stretch of mirror nearby is a comma too
    const marks = [];
    for (const c of sc.corners) if (c.ideal) for (const poly of polys) { const q = [0, 0, 0]; for (const v of poly) { const w = apply(c.T, v); q[0] += w[0]; q[1] += w[1]; q[2] += w[2]; } const z = Math.sqrt(q[2] * q[2] - q[0] * q[0] - q[1] * q[1]); marks.push({ k: c.k, p: [q[0] / z, q[1] / z, q[2] / z] }); }
    const close = marks.filter((mk) => mk.p[2] < Math.cosh(3));
    for (let i = 0; i < close.length; i++) for (let j = i + 1; j < close.length; j++) assert.ok(dist(close[i].p, close[j].p) > 1e-6, text + ': two commas at one place');
    let images = 0;
    for (const [a, b] of sc.segs) {
      const n = unitLn(mcross(a, b)), Rf = reflect(n);
      if (Math.abs(n[2]) > Math.sinh(1.0)) continue;
      for (const mk of marks) {
        if (mk.p[2] > Math.cosh(2.2)) continue;
        const q = apply(Rf, mk.p);
        if (q[2] > Math.cosh(3.6)) continue;
        assert.ok(marks.some((o) => o.k === mk.k && dist(o.p, q) < 1e-6), `${text}: a comma has no mirror image in a stretch of the mirror`);
        images++;
      }
    }
    assert.ok(images >= 4, text);
    // no comma lies across a line of the mirror
    let beside = 0;
    for (const c of sc.corners) {
      if (!c.ideal || c.p[2] > Math.cosh(2.5)) continue;
      for (const poly of polys) {
        const pts = poly.map((v) => apply(c.T, v));
        for (const [a, b] of sc.segs) {
          const n = unitLn(mcross(a, b)), d0 = Math.asinh(mdot(pts[0], n));
          if (Math.abs(d0) > 1.2) continue;
          // (only where the comma lies beside the stretch itself, not beside the line it is a part of)
          const sd = mdot(pts[0], n), f = [pts[0][0] - sd * n[0], pts[0][1] - sd * n[1], pts[0][2] - sd * n[2]], z = Math.sqrt(-mdot(f, f)), foot = [f[0] / z, f[1] / z, f[2] / z], len = dist(a, b);
          if (!(dist(foot, a) <= len + 1e-9 && dist(foot, b) <= len + 1e-9)) continue;
          for (const q of pts) assert.ok(Math.sign(mdot(q, n)) === Math.sign(d0), text + ': a comma lies across a line of the mirror');
          beside++;
        }
      }
    }
    assert.ok(beside >= 2, text);
  }
});

test('the print of a corner is the same wherever the picture stands: of a corner at infinity, and of a crown\'s single corner', () => {
  // (In the top pair of pants of a collar the seams are no mirrors: a frame taken from a tile of odd parity there gave
  // the mirror image of the print. A crown with one corner has no other pair of pants, and its corner's commas
  // changed hands as the picture was dragged: on 33*2 at 21 of 56 places, on o*2 at 28 of 57.)
  for (const text of ['33*2', '22*3', 'o*2', '33*3', '22*∞', '33*∞', 'o*∞', '33*2∞']) {
    const m = makeModel(parseSignature(text)), k = m.st.corners.length - 1, polys = kaleidoPolys(m.st.corners[k], CORNER_SIZE);
    const sc0 = scene(m, 4.6);
    let c0 = null;
    for (const c of sc0.corners) if (c.k === k && (!c0 || c.p[2] < c0.p[2])) c0 = c;
    const mark0 = apply(c0.T, polys[0][3]);
    let seed = 11;
    const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let looks = 0, V = [1, 0, 0, 0, 1, 0, 0, 0, 1];                       // (the motion the picture has been moved by since the start)
    for (let step = 0; step < 60; step++) {
      const S = mul(mul(rot(TAU * R()), tx(0.5 + 0.9 * R())), rot(TAU * R()));
      shift(m, S); settle(m); V = mul(S, V);
      const want = apply(V, mark0);
      if (want[2] > Math.cosh(3.4)) { shift(m, inv(V)); settle(m); V = [1, 0, 0, 0, 1, 0, 0, 0, 1]; continue; }      // (too far: back to the start)
      const sc = scene(m, 6.2);
      // the marked point of the first comma's outline is a point of the print still
      let best = Infinity;
      for (const c of sc.corners) if (c.k === k && dist(c.p, want) < 2.5) for (const poly of polys) for (const q of poly) best = Math.min(best, dist(apply(c.T, q), want));
      // (the other print, its mirror image, would be off by a tenth; forty moves add up to a few millionths)
      assert.ok(best < 1e-4, `${text}, after ${step + 1} moves: the corner's print is another one (${best} off)`);
      looks++;
    }
    assert.ok(looks >= 15, `${text}: looked ${looks} times`);
  }
});

test('22*∞, the crown\'s neck through both cone points: each cone point has its ring, the crown\'s rim keeps to the neck, and nothing comes and goes under a slider', () => {
  // 22*∞: the neck is the segment between the two cone points of order 2, there and back, so the crown lies on both
  // sides of it. Until Wed 2 Dec 2026 the crown was measured from that neck: the cone points on it had no rim at
  // all, and the crown's own rim kept to 0.84 of the way to the mirror, turning back before the corner (where the
  // mirror is infinitely far) at the horocycle a cusp is measured by. His question that day, of 22*22: "why does the
  // Voronoi diagram have everything the same color, is it a bug?" Now the crown is measured from the curve d within
  // its collar, d = 0.84 of the way to the mirror where it comes nearest and ln 2 at most (collars-h.js, neckDepth):
  // a cone point's cell reaches d along the neck (or to the next cone point) and d / 2 across it, and the crown's
  // rim stays between that curve and the neck, nowhere near the corner.
  for (const L of [1.2, 2.4, 4]) {
    const m = makeModel(parseSignature('22*∞')), neck = cutsOf(m).find((c) => c.crown !== undefined).id;
    setLen(m, neck, L);
    const y = m.st.pants.findIndex((p) => p.some((e) => e.twin)), H = m.geo.hex[y], i = m.st.pants[y].findIndex((e) => !e.twin && e.c !== undefined), j = m.st.pants[y].findIndex((e) => e.k !== undefined);
    const off = Math.log(Math.abs(mdot(H.end[i].n, H.end[j].X)));         // (from the neck to the corner's horocycle of length 1)
    assert.ok(Math.abs(off - Math.log(4 / Math.tanh(L / 2))) < 1e-9, 'the neck stands ln(4 coth(ℓ/2)) off that horocycle');
    // (the mirror stands w off the neck where it comes nearest, sinh(ℓ/2) sinh w = 1: the test above)
    const d = Math.min(FUNNEL_DEEP, NECK_SHARE * Math.asinh(1 / Math.sinh(L / 2)));
    assert.ok(Math.abs(neckDepth(m, neck) - d) < 1e-9, `neck ${L}: measured from ${neckDepth(m, neck)} within the collar, not ${d}`);
    assert.ok(d < off + CUSP_DEEP, `neck ${L}: that curve keeps short of the corner's horocycle`);
    const cone = [], crown = [];
    for (let s = 0; s <= 40; s++) {
      setTw(m, neck, -0.5 + s / 40);
      // the cells as measured: nothing held back, nothing pushed out, no corner rounded
      const cells = rims(m, {}, 1, { raw: true, own: 1 }), rays = rims(m, {}, 1, { raw: true, own: 1, make: (info) => info.rs });
      for (const f of [0, 1]) {
        const rs = rays['f' + f], n = rs.length;
        assert.ok(Math.abs(rs[0] - Math.min(d, L / 4)) < 1e-9 && Math.abs(rs[n / 2] - rs[0]) < 1e-9, `neck ${L}, twist ${-0.5 + s / 40}: along the neck the cell of cone point ${f} reaches ${rs[0]}, not ${Math.min(d, L / 4)}`);
        assert.ok(Math.abs(rs[n / 4] - d / 2) < 1e-9 && Math.abs(rs[(3 * n) / 4] - d / 2) < 1e-9, `neck ${L}, twist ${-0.5 + s / 40}: across the neck the cell of cone point ${f} reaches ${rs[n / 4]}, not ${d / 2}`);
      }
      // (the crown's rim dips to half way between its curve and a cone point, and comes back to the neck between two of them)
      assert.ok(Math.abs(cells['c' + neck].reach - d / 2) < 1e-9, `neck ${L}, twist ${-0.5 + s / 40}: the crown's rim stands ${cells['c' + neck].reach} off its neck at most, not ${d / 2}`);
      const got = rims(m, {});
      cone.push(got.f0.reach, got.f1.reach); crown.push(got['c' + neck].reach);
    }
    assert.ok(Math.min(...cone) > 0.4 * d && Math.max(...cone) - Math.min(...cone) < 1e-6, `neck ${L}: the cone points' rings reach ${Math.min(...cone)} .. ${Math.max(...cone)} as the Twist moves`);
    assert.ok(Math.max(...crown) < d && Math.max(...crown) - Math.min(...crown) < 1e-6, `neck ${L}: the crown's rim reaches ${Math.min(...crown)} .. ${Math.max(...crown)} as the Twist moves`);
  }
  // and as the neck's Length moves, hundredth by hundredth, no rim moves by more than a little
  for (const text of ['22*∞', '22*3']) {
    const m = makeModel(parseSignature(text)), neck = cutsOf(m).find((c) => c.crown !== undefined).id;
    let last = null;
    for (let s = 0; s <= 40; s++) {
      setLen(m, neck, 5 + 0.01 * s);
      const got = rims(m, {}), now = [got.f0.reach, got.f1.reach, got['c' + neck].reach];
      if (last) now.forEach((r, q) => assert.ok(Math.abs(r - last[q]) < 0.01, `${text}, neck ${5 + 0.01 * s}: a rim's reach jumps from ${last[q]} to ${r}`));
      last = now;
    }
  }
});

test('a Cut on a surface with a corner at infinity: round any two features, without moving the pattern; cut down to pants, the address brings the shape back', () => {
  for (const sig of [[[2, 2, 2], 0, [[INF]]], [[2], 1, [[INF]]], [[2, 3], 0, [[INF], []]], [[3, 3], 0, [[INF], [INF]]], [[2, 2, 2, 2], 0, [[INF, INF]]], [[INF, INF, INF], 0, [[INF]]], [[2, 2], 0, [[2, INF, 3], []]]]) {
    const [orders, H, mirrors] = sig, st = reroot(defaultState(orders, H, mirrors)), ends = pieces(st).list.find((p) => !p.collar).ends, collars = pieces(st).list.filter((p) => p.collar).length;
    assert.ok(ends.length >= 4, nameOf(sig));
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const r = cut(st, ends[i], ends[j]);
      assert.equal(checkState(r.st), null, `${nameOf(sig)} ${keyOf(ends[i])} ${keyOf(ends[j])}`);
      if (r.fresh) assert.ok(r.slip < 1e-6, `${nameOf(sig)} ${keyOf(ends[i])} ${keyOf(ends[j])}: the pattern slips by ${r.slip}`);
      assert.equal(pieces(r.st).list.filter((p) => !p.collar).length, 2);
      assert.equal(pieces(r.st).list.filter((p) => p.collar).length, collars, 'the collars are as they were');
    }
    const m = makeModel({ orders, handles: H, mirrors });
    for (let g = 0; g < 12; g++) { const open = piecesOf(m).find((p) => p.ends.length > 3); if (!open) break; doCut(m, open.ends[open.ends.length - 1], open.ends[open.ends.length - 2]); }
    assert.ok(piecesOf(m).every((p) => p.ends.length === 3), nameOf(sig) + ': cut down to pairs of pants');
    let k = 0;
    for (const c of cutsOf(m)) { k++; setLen(m, c.id, 1.3 + 0.37 * k); if (c.mir === undefined) setTw(m, c.id, 0.11 * k - 0.3); }
    assert.equal(checkState(m.st), null, nameOf(sig));
    const addr = encode(m), back = decode(addr);
    assert.equal(encode(back), addr);
    assert.equal(sigText(back), nameOf(sig));
    const sc = scene(back, 5.2);
    assert.ok(sc.tips.length >= 1 && sc.corners.some((c) => c.ideal) && sc.segs.length >= 2, nameOf(sig) + ': the corner is in the picture');
  }
});

test('the middle of the picture goes no deeper into a corner at infinity than into a cusp, and a tap inside its horocycle finds it', () => {
  const m = makeModel(parseSignature('33*∞'));
  // towards the nearest copy of the corner, 0.7 at a time: the depth is read without moving anything
  const view0 = m.st.view.join();
  assert.ok(cuspDepth(m) < CUSP_DEPTH_MAX && m.st.view.join() === view0);
  let deepest = -Infinity;
  for (let s = 0; s < 12; s++) {
    const X = bigTip(scene(m, 4)).X, phi = Math.atan2(X[1], X[0]);
    shift(m, mul(mul(rot(phi), tx(-0.7)), rot(-phi)));
    deepest = Math.max(deepest, cuspDepth(m));
    // (the page does not make a step that ends deeper than it may; the older guard slides the picture back out)
    if (cuspDepth(m) > CUSP_DEPTH_MAX) { assert.ok(fence(m), 'held'); assert.ok(Math.abs(cuspDepth(m) - CUSP_DEPTH_MAX) < 1e-6, 'back at the most it may be: ' + cuspDepth(m)); }
    assert.ok(m.st.view.every(Number.isFinite));
  }
  assert.ok(deepest > CUSP_DEPTH_MAX, 'the corner was reached: ' + deepest);
  // the depth is the one by the corner's horocycle of length 1, the very one the picture lists the corner by
  const sc = scene(m, 4), tip = bigTip(sc);
  assert.ok(Math.abs(-Math.log(tip.X[2]) - cuspDepth(m)) < 1e-9);
  // a tap: the page lists a corner at infinity with the cusps, under its crown's corner
  const m2 = makeModel(parseSignature('33*2∞')), sc2 = scene(m2, 4), t2 = bigTip(sc2), listed = { ...sc2, cones: [], ideal: sc2.tips.map((c) => ({ f: 100 + c.k, X: c.X })) };
  // (the point of the horocycle nearest the middle, and from there `depth` on towards the corner)
  const at = (depth) => { const X = t2.X, k = 1 / X[2], b = (1 - k * k) / 2, a = [b * X[0], b * X[1], k + b * X[2]], e = Math.exp(-depth), sh = Math.sinh(depth); return [e * a[0] + sh * X[0], e * a[1] + sh * X[1], e * a[2] + sh * X[2]]; };
  assert.ok(Math.abs(horoDist(at(0), t2.X)) < 1e-9 && Math.abs(horoDist(at(1), t2.X) + 1) < 1e-9);
  assert.deepEqual(pick(m2, listed, at(1.5), 0.42, 0.1), { f: 100 + t2.k });
  assert.deepEqual(pick(m2, listed, at(-0.2), 0.42, 0.1), { f: 100 + t2.k });
  assert.equal(pick(m2, { ...listed, lines: [] }, at(-0.6), 0.42, 0.1), null, 'well outside it: not the corner');
  assert.equal(t2.k, 1, 'of 33*2∞ the corner at infinity is the second');
});

test('on the figure a corner at infinity is an open end of the crown\'s cup (his note of Fri 11 Dec 2026, 20:43): the crown\'s end says which corners, and there is room for it', () => {
  const viewOf = (mm) => ({ orders: mm.st.orders, pieces: piecesOf(mm), cuts: cutsOf(mm) });
  const crownOf = (text) => { const mm = makeModel(parseSignature(text)), P = pose(build(viewOf(mm)), viewOf(mm)); return { P, e: P.pieces.flatMap((p) => p.ends).find((q) => q.kind === 'crown') }; };
  assert.deepEqual(crownOf('22*∞').e.corners, [INF]);
  assert.deepEqual(crownOf('33*2∞').e.corners, [2, INF]);
  assert.deepEqual(crownOf('o*∞∞').e.corners, [INF, INF]);
  // the open end runs on past the cup's rim: the figure is given the room
  assert.ok(crownOf('22*∞').P.radius > crownOf('22*3').P.radius + 0.05, 'the picture is drawn a little smaller, so that the open end is in it');
  assert.ok(Math.abs(crownOf('22*3').P.radius - crownOf('22*4').P.radius) < 1e-9, 'a corner one can reach asks for none');
});
