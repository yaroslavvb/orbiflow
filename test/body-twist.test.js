// What the shape that is cut shows of a cut's Twist (body-twist.js): a thin line across the cut while the Twist is under the hand, and a bead on either rim. His note of Tue 1 Dec 2026: "the twist on
// the handle should be a slight diagonal line, similar to how the twist of o is done ..., it should only appear when I'm adjusting the twist". The bare figure has both; when the scissors came to cut
// the page's own closed shape in its place, both were lost until Thu 24 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inv } from '../src/hyp.js';
import { cutsOf, doCut, makeModel, setTw } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { createBodyFigure } from '../src/body-figure.js';
import { asItStands, inHexagons } from '../src/body-map.js';
import { sharesOf, twistsAt } from '../src/body-twist.js';
import { createFigureMesh } from '../src/gl3-figure.js';
import { kindOfCut } from '../src/cut-card.js';
import { precoded } from '../tools/jets-list.mjs';

const kept = new Map();
/** The figure of a surface with the scissors on, cut about the two ends of `ends` if there are any: { m, f, c }, c: its last cut. */
function at(sig, ends = null) {
  const key = `${sig} ${JSON.stringify(ends)}`;
  if (!kept.has(key)) {
    const m = makeModel(parseSignature(sig)), c = ends ? doCut(m, ...ends).id : null, f = createBodyFigure(m);
    f.cutAs(m); f.record(m); f.stand(1, 0); f.stand(1, 9999);
    kept.set(key, { m, f, c: m.kind === 'E' ? 1 : c ?? f.cut.cuts.at(-1) });
  }
  return kept.get(key);
}
const turned = ({ m, f, c }, tw, open = 1) => { if (m.kind === 'E') m.st.tw = tw; else setTw(m, c, tw); f.record(m); f.stand(open, 9999); return f.twists(c); };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), wrap = (x) => x - Math.round(x);
/** A handle's waist, on a ball and on smooth shapes; cuts between two pieces; the neck of a crown; a slit about two half-turns; and the flat pillow, cut level and across. The last three pass close by another end, but not where the line goes: it was a stub there. */
const ALL = [['o33'], ['oo'], ['ooo'], ['o22'], ['o**'], ['23*4'], ['3333', [{ f: 0 }, { f: 1 }]], ['33333', [{ f: 0 }, { f: 1 }]], ['22222', [{ f: 0 }, { f: 1 }]], ['2222', [{ f: 0 }, { f: 1 }]], ['2222', [{ f: 0 }, { f: 2 }]],
  ['23456', [{ f: 0 }, { f: 1 }]], ['ooo', [{ c: 1, s: 0 }, { c: 2, s: 0 }]], ['o22', [{ f: 0 }, { c: 1, s: 0 }]]];

/** How far round the cut a place of the closed shape is, in turns, by the points of its rim. */
function roundIt({ f, c }, x) {
  const { cut } = f, { rim } = cut.sides.find((s) => s.c === c && s.rim.length), p = rim.map((i) => [cut.X[3 * i], cut.X[3 * i + 1], cut.X[3 * i + 2]]), at = [0];
  p.forEach((q, k) => at.push(at[k] + far(q, p[(k + 1) % p.length])));
  let best = 0, least = Infinity;
  p.forEach((q, k) => { const r = p[(k + 1) % p.length], l = far(q, r), t = Math.max(0, Math.min(1, [0, 1, 2].reduce((s, i) => s + (x[i] - q[i]) * (r[i] - q[i]), 0) / (l * l || 1))), d = far(x, q.map((v, i) => v + t * (r[i] - v))); if (d < least) { least = d; best = (at[k] + t * l) / at.at(-1); } });
  return { turn: best, off: least };
}

test('the two beads meet at Twist 0 and stand off from each other by the Twist, each on its own rim', () => {
  for (const [sig, ends] of ALL) {
    const it = at(sig, ends), { size } = it.f, says = `${sig} ${JSON.stringify(ends)}`;
    // (closed, both rims are one line of the shape. How far apart they are is told by the way round the rim, on which a turn of the pattern is not everywhere as long: so by a turn and its opposite)
    const own = (tw) => { turned(it, tw, 1); const { cut } = it.f, b = it.f.cut.twists.beads(it.c, tw, it.m.kind === 'E' ? [0.5, 0.5] : sharesOf(asItStands(it.m).geo, it.c)); assert.equal(b.length, 2, says); return b.map(({ on: [i, j, t] }) => [0, 1, 2].map((k) => (1 - t) * cut.X[3 * i + k] + t * cut.X[3 * j + k])); };
    const met = own(0);
    assert.ok(far(...met) < 1e-3 * size, `${says}: they meet at Twist 0, ${far(...met) / size} apart`);
    const [a, b] = own(0.1), [c, d] = own(0.3);
    assert.ok(far(a, b) > 0.02 * size && far(c, d) > 1.5 * far(a, b), `${says}: ${far(a, b) / size} apart at 0.1, ${far(c, d) / size} at 0.3`);
    for (const x of [a, b, c, d]) assert.ok(roundIt(it, x).off < 0.01 * size, `${says}: on the rim`);
  }
});

test('a bead stays at one place of the pattern, as the print slides', () => {
  for (const [sig, ends] of ALL.filter(([s]) => s !== '2222' && s !== '22222')) {
    const it = at(sig, ends), { m, f, c } = it, seen = [];
    for (const tw of [0, 0.1, 0.3, -0.4]) {
      turned(it, tw);
      const { cut } = f, { geo } = asItStands(m), Q = inHexagons(cut, m), { hand, list } = cut.tiles;
      seen.push(cut.twists.beads(c, tw, sharesOf(geo, c)).map(({ s, on: [i, j, t] }) => {
        const side = cut.sides.find((x) => x.c === c && x.s === s), { K, len } = geo.hex[side.y].end[side.i], k = inv(K);
        const along = (v) => { const q = [Q[3 * v], Q[3 * v + 1], Q[3 * v + 2]]; return (Math.atanh((k[0] * q[0] + k[1] * q[1] + k[2] * q[2]) / (k[6] * q[0] + k[7] * q[1] + k[8] * q[2])) * (list[cut.tile[v]].par ? -hand : hand)) / len; };
        return along(i) + t * wrap(along(j) - along(i));
      }));
    }
    for (const two of seen) two.forEach((x, k) => assert.ok(Math.abs(wrap(x - seen[0][k])) < 2e-3, `${sig}: bead ${k} went ${wrap(x - seen[0][k])} of a turn over the print`));
  }
});

test('the line goes straight over the cut at Twist 0, and leans by the Twist, the way the print does', () => {
  for (const [sig, ends] of ALL) {
    const it = at(sig, ends), { size } = it.f, says = `${sig} ${JSON.stringify(ends)}`, of = (tw) => { turned(it, tw, 0); const { cut } = it.f, { lines } = twistsAt(cut.twists, cut, cut.X, [{ c: it.c, tw, shares: it.m.kind === 'E' ? [0.5, 0.5] : sharesOf(asItStands(it.m).geo, it.c), out: 1, line: true }]); assert.equal(lines.length, 2, `${says}: two halves`); return lines.map((l) => l.points); };
    const still = of(0), [up, down] = still;
    // closed, its halves meet on the cut, and go off from there square to it
    assert.ok(far(up[0], down[0]) < 0.02 * size, `${says}: the halves meet, ${far(up[0], down[0]) / size}`);
    for (const half of still) assert.ok(half.length > 24 && far(half[0], half.at(-1)) > 0.2 * size, `${says}: ${half.length} points, ${far(half[0], half.at(-1)) / size} long`);
    // (it is told in more steps the more it leans: an eighth of its way is compared. And one that leans may come to another cut before it is all told, and ends there)
    const go = (p) => { const v = p[Math.round((p.length - 1) / 8)].map((x, i) => x - p[0][i]), l = Math.hypot(...v); return v.map((x) => x / l); }, bend = (p, q) => Math.acos(Math.max(-1, Math.min(1, p.reduce((s, v, i) => s + v * q[i], 0))));
    // with the Twist each half goes off to its own side, the more the larger it is, and to the other side for a Twist the other way
    for (const k of [0, 1]) {
      const [a, b, c] = [0.1, 0.3, -0.3].map((tw) => go(of(tw)[k])), s = go(still[k]);
      assert.ok(bend(a, s) > 0.02 && bend(b, s) > 1.5 * bend(a, s) && bend(b, c) > Math.min(1.7, 1.4 * bend(b, s)), `${says}, half ${k}: it leans by ${[a, b, c].map((v) => bend(v, s).toFixed(3))}`);
      // (and it goes through one place of the cut all the while)
      assert.ok(far(of(0.3)[k][0], still[k][0]) < 1e-6 * size, `${says}: it goes through one place of the cut`);
    }
  }
});

test('it leans as the print does, and not against it: in the pattern of the Twist it is straighter than what goes straight out on the shape', () => {
  // (with the other sign it leaned just as much, and against every line of the print. Not asked of a cut of ooo between two handles: there the print itself goes aslant over the shape by a fifth of a turn)
  for (const [sig, ends] of ALL.filter(([s, e]) => s !== '2222' && s !== '22222' && !(s === 'ooo' && e))) {
    const it = at(sig, ends), { m, f, c } = it;
    for (const tw of [0.2, -0.2]) {
      turned(it, tw);
      const { cut } = f, { geo } = asItStands(m), Q = inHexagons(cut, m), { hand, list } = cut.tiles, shares = sharesOf(geo, c);
      /** How far a half goes along the cut, in turns of the pattern, from its first place to the last that is told in the same hexagon and as near to the cut as `reach`; and how far out that is. */
      const drift = (half, side) => {
        const { K, n, len } = geo.hex[side.y].end[side.i], k = inv(K), place = ({ tri, at: w }) => [0, 1, 2].map((q) => w.reduce((s, x, v) => s + x * Q[3 * cut.tri[3 * tri + v] + q], 0)), t = cut.triTile[half[0].tri];
        const own = half.filter((x) => cut.triTile[x.tri] === t).map(place).map((q) => { const l = Math.sqrt(q[2] ** 2 - q[0] ** 2 - q[1] ** 2), v = q.map((x) => x / l); return { along: (Math.atanh((k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) / (k[6] * v[0] + k[7] * v[1] + k[8] * v[2])) * (list[t].par ? -hand : hand)) / len, out: v[0] * n[0] + v[1] * n[1] - v[2] * n[2] }; });
        return own;
      };
      const leaning = cut.twists.line(c, tw, shares), straight = cut.twists.line(c, 0, shares), sides = [0, 1].map((s) => cut.sides.find((x) => x.c === c && x.s === s));
      for (const h of [0, 1]) {
        const a = drift(leaning[h], sides[h]), b = drift(straight[h], sides[h]), n = Math.min(a.length, b.length, 12) - 1;
        if (n < 4) continue;
        const [x, y] = [a, b].map((o) => { const i = o.findIndex((p) => p.out >= Math.min(a[n].out, b[n].out) - 1e-9); return Math.abs(o[i].along - o[0].along) / o[i].out; });
        assert.ok(x < 0.85 * y, `${sig} at ${tw}, half ${h}: the line goes ${x.toFixed(3)} along the cut for each step out of it, what goes straight out on the shape ${y.toFixed(3)}`);
      }
    }
  }
});

test('the line lies on the shape as it stands, from the rims of the open cut', () => {
  for (const [sig, ends] of ALL) {
    const it = at(sig, ends), { f, c } = it, tw = 0.3;
    turned(it, tw);
    const { cut } = f, halves = cut.twists.line(c, tw, [0.5, 0.5]);
    for (const half of halves) for (const { tri, at: w } of half) { assert.ok(tri >= 0 && 3 * tri < cut.tri.length); assert.ok(Math.min(...w) >= 0 && Math.abs(w[0] + w[1] + w[2] - 1) < 1e-9, `${sig}: ${w}`); }
    // (between two places of it there is no leap, where it goes over a sewn edge of the sheet neither)
    for (const { points } of f.twists(c).lines) points.forEach((p, k) => { if (k) assert.ok(far(p, points[k - 1]) < 0.12 * f.size, `${sig}: a leap of ${far(p, points[k - 1]) / f.size}`); });
  }
});

test('every kind of cut that has a Twist shows it on the shape: its beads, and the line while it is under the hand, go along with the slider', () => {
  // (his note of Sun 27 Dec 2026, 14:58, with the scissors on the flat torus: "There's nothing in the actual shape in the Fenchel-Nielsen cut that shows — there's nothing moving in this cut". Of the 21 surfaces
  // on the page's own lists that have a Twist it was the one with no shape to be cut on: body-torus.js. Here is the first of them for each kind of cut, for a hyperbolic one takes a second to make)
  const first = new Map(), turns = (c) => c.hasTwist === true || (c.hasTwist !== false && kindOfCut(c).twists && !c.elementary);
  for (const sig of [...precoded(), '*23*45']) {
    let m = null;
    try { m = makeModel(parseSignature(sig)); } catch { continue; }
    for (const c of cutsOf(m).filter(turns)) { const kind = `${m.kind} ${kindOfCut(c).label}`; if (!first.has(kind)) first.set(kind, [sig, c.id]); }
  }
  assert.deepEqual([...first].map(([kind, [sig]]) => `${kind}: ${sig}`), ['H handle: o33', 'H crown: 33*23', 'E handle: o', 'H neck: *23*45']);
  for (const [sig, c] of first.values()) {
    assert.ok(createBodyFigure(makeModel(parseSignature(sig))), `${sig}: the scissors have a shape to cut`);
    const it = { ...at(sig), c }, { size } = it.f, seen = [0.1, 0.35].map((tw) => { const { beads, lines } = turned(it, tw); return { beads: beads.filter((b) => String(b.c) === String(c)).map((b) => b.at), points: lines.flatMap((l) => l.points) }; }), [a, b] = seen;
    assert.equal(a.beads.length, 2, sig);
    assert.ok(Math.max(...a.beads.map((p, k) => far(p, b.beads[k]))) > 0.05 * size, `${sig}: the beads go`);
    assert.ok(a.points.length > 24 && far(a.points[0], b.points[0]) + far(a.points.at(-1), b.points.at(-1)) > 0.02 * size, `${sig}: and the line`);
  }
});

test('there is no line while no Twist is moved, and no bead while the cut is closed', () => {
  for (const [sig, ends] of ALL) {
    const it = at(sig, ends), { m, f, c } = it;
    turned(it, 0.2);
    assert.equal(f.twists(null).lines.length, 0, sig);
    assert.equal(f.twists(c + 100).lines.length, 0, sig);
    assert.ok(f.twists(null).beads.length >= 2, sig);
    f.record(m); f.stand(0, 9999);
    assert.equal(f.twists(null).beads.length, 0, `${sig}, closed`);
    // (nor a line: it goes with the cuffs. It lay on the closed shape for half a second after the scissors were put away, or Unfold pressed)
    assert.equal(f.twists(c).lines.length, 0, `${sig}, closed, its Twist under the hand`);
  }
});

test('under a slider the line and the beads alone are laid anew, and come last in the mesh', () => {
  const it = at('o33'), { m, f, c } = it, mesh = createFigureMesh(), th = { hi: [1, 0.8, 0.2], ink: [1, 1, 1], cut: [1, 1, 1], front: [0, 0, 0], back: [0, 0, 0] }, tubeLines = [];
  turned(it, 0.1);
  const printed = f.record(m), deco = (twisting) => ({ twisting, selected: new Set(), port: () => ({ color: [0, 1, 0] }) }), lay = () => { mesh.clear(); mesh.lay({ pieces: [{ shape: 'model', model: printed.id }], tubes: [] }, deco(null), th, { cuff: 1, coarse: false, printed, tubeLines }); };
  lay();
  const without = mesh.pn, corners = mesh.pi, hull = mesh.pverts.slice(0, 12 * printed.mesh.at(1).pos.length / 3);
  assert.equal(mesh.again(deco(null), th, { printed }), null, 'nothing has changed');
  const from = mesh.again(deco(c), th, { printed });
  assert.ok(from && from.pn < without && mesh.pn > without && mesh.pi > corners && mesh.piSolid === mesh.pi, 'the line has come');
  assert.deepEqual(mesh.pverts.slice(0, hull.length), hull, 'and the shape stays');
  const many = mesh.pn, before = mesh.pverts.slice(0, 12 * many);
  setTw(m, c, 0.3); f.record(m);
  assert.ok(mesh.again(deco(c), th, { printed }), 'the slider goes on');
  assert.ok(before.some((v, i) => i >= 12 * from.pn && Math.abs(v - mesh.pverts[i]) > 1e-3), 'and the line goes along');
  assert.ok(many - from.pn < 1500, `a handful of points: ${many - from.pn}`);
  assert.ok(mesh.again(deco(null), th, { printed }));
  assert.equal(mesh.pn, without, 'and it goes when the hand is gone');
});

test('a slit has a bead on either of its lips, also at Twist 0', () => {
  for (const [sig, ends] of [['22222', [{ f: 0 }, { f: 1 }]], ['22222', [{ f: 0 }, { f: 2 }]], ['222222', [{ f: 0 }, { f: 1 }]], ['222f', [{ f: 0 }, { f: 1 }]]]) {
    const it = at(sig, ends), { beads } = turned(it, 0), [a, b] = beads.filter((x) => String(x.c) === String(it.c));
    assert.ok(a && b && far(a.at, b.at) > 0.02 * it.f.size, `${sig}: ${a && b ? far(a.at, b.at) / it.f.size : 'one bead or none'}`);
  }
});
