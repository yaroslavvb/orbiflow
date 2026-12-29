// The mark of a turn that is lit over a picture is the crystallographers' screw n over m, by what the colors and the times of
// that picture do under it (src/tc-over.js; src/tc-copies.js, tellScrews; src/tc-group.js, riseOf). His word, written on the
// board's page Mon 28 Dec 2026, 12:39, to the question whether its tails are to say the way the generator turns or the
// catalogue's screw: "catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator
// reflected with the screw." Until then every turn had tails, the way it goes, whatever it did to the colors.
//
// What is drawn is held against the picture itself: which color, or which time, lies beside a mark, and which a step round it.
// (What the tails of each screw look like is test/marks.test.js's.)
import test from 'node:test';
import assert from 'node:assert/strict';

import { createTcOverlay } from '../src/tc-over.js';
import { headingH } from '../src/tc-copies.js';
import { step } from '../src/draw-geom.js';
import { apply3, cross3, describeIso, fixOf, gcd, invIso, mod, mul3, offsetsFit, permMul, permShift, riseOf, squareTo, valMul } from '../src/tc-group.js';
import { tcGenSets, tcGroup, tcLocate, tcRows, tcStandAgain, tcTurnings } from '../src/tc-kernel.js';
import { tcClear, tcImages, tcParse, tcSet } from '../src/tc-store.js';
import { baseFluidDomain, buildFluidDomain, picToDomMatrix, tcPlaceOf, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { makeModel } from '../src/model.js';
import { screwTails } from '../src/marks.js';
import { chartPane, chartsOf } from './support/chart-pane.js';
import { litCanvas, LitPath } from './support/lit-canvas.js';
import { lit } from './support/lit-view.js';

globalThis.Path2D ??= LitPath;

const FLAT = ['333', '442', '632', '2222', '*442', '4*2', '3*3', '*632', '2*22', '22*', '22x', '22i', '2*i'], ROSETTE = ['3.', '4.', '5.', '6.', '(12).', '*4.', '*6.'];
const ROUND = ['332', '432', '532', '225', '226', '55', '77', '*225', '*432', '3*2', '2*3', '2*4', '5*', '3x', '5x', '(12)(12)'], HYP = ['237', '245', '3333', '433', '444', '2223', '*642', '4*3', '3*4', '33*', '24i', '25i', '45i', '5*5', '88i', '(10)(10)5'];
const W = 1376, H = 894;

/** The turns that a list of the page can light on a surface: those of its generator sets, and round each corner of its mirrors. */
function turnsOf(base) {
  const sets = tcGenSets(base), [std] = sets, { kind } = tcGroup(base), own = sets.flat().filter((g) => g.what.type === 'turn' || g.what.type === 'roto').map((g) => ({ M: g.M, word: g.word }));
  const mirrors = std.map((g, i) => ({ g, i })).filter(({ g }) => g.what.type === 'mirror');
  for (const { g: a, i } of mirrors) for (const { g: b, i: j } of mirrors) if (i < j) own.push({ M: mul3(a.M, b.M), word: [[i, 1], [j, 1]] });
  return own.map((t) => ({ ...t, what: describeIso(kind, t.M) })).filter(({ what }) => (what.type === 'turn' || what.type === 'roto') && what.order >= 2);
}
/** Every assignment of a surface in so many colors or parts of the period that fits its group, by the standard generators: { col } or { time, rev }. */
function* fitting(base, count, half) {
  const k = tcGroup(base).std.length, ways = half === 'color' ? [null] : tcTurnings(base, 0, 4).list;
  for (const rev of ways) {
    const rows = tcRows(base, 0, rev), d = new Array(k).fill(0);
    for (let i = 1; i < count ** k; i++) {
      for (let j = 0, x = i; j < k; j++, x = Math.floor(x / count)) d[j] = x % count;
      if (offsetsFit(rows, d, count)) yield half === 'color' ? { n: count, col: d.slice() } : { m: count, time: d.slice(), rev: rev.slice() };
    }
  }
}
const whole = (part) => ({ set: 0, n: 1, generic: false, col: [], perms: [], m: 1, time: [], rev: [], ...part });
const valueOf = (word, images, m) => word.reduce((v, [g, s]) => { assert.equal(s, 1); return valMul(v, images[g], m); }, { p: images[0].p.map((_, c) => c), t: 0 });

test('the rise of a turn of order n is n times its share of the round of the colors, a whole number under every coloring and every timing that fits the group; its screw has a tail for each color that it runs through; and what turns time round has none', () => {
  let asked = 0, turned = 0;
  const bases = [...FLAT, ...ROSETTE, ...ROUND, ...HYP].map((sig) => [sig, baseFluidDomain(makeModel(sig))]);
  for (const [sig, base] of bases) {
    const turns = turnsOf(base).filter((t) => t.word.every(([, s]) => s === 1));
    for (const [half, counts] of [['color', [2, 3, 4, 5, 6, 8]], ['time', [2, 3, 4, 6]]]) for (const count of counts) for (const a of fitting(base, count, half)) {
      const images = tcImages(whole(a), tcGroup(base).std.length);
      for (const { what: { order: n }, word } of turns) {
        const v = valueOf(word, images, count), by = half === 'color' ? v.p[0] : v.r ? 0 : v.t, m = riseOf(n, v, half === 'color' ? 1 : count), is = `${sig}, a turn of order ${n} under ${JSON.stringify(a)}`;
        assert.equal(m * count, n * by, is);
        assert.equal(screwTails(n, m), by ? count / gcd(count, by) : 0, `${is}: its tails`);
        asked++; if (v.r) turned++;
      }
    }
  }
  assert.ok(asked > 7000 && turned > 2000, `${asked} turns, ${turned} of them turn time round`);
});

test('the colors come before the time, a print that stands still has no times, and a permutation that is no shift goes the way that its lowest colors go', () => {
  const rise = (n, p, t = 0, m = 1, more = {}, still = false) => riseOf(n, { p, t, ...more }, m, still), id = [0, 1, 2, 3, 4];
  assert.deepEqual([rise(4, permShift(4, 1), 3, 4), rise(4, permShift(4, 0), 3, 4), rise(4, permShift(4, 0), 3, 4, {}, true), rise(4, permShift(4, 1), 3, 4, {}, true)], [1, 3, 0, 1]);
  assert.deepEqual([rise(4, id, 1, 4, { r: 1 }), rise(4, permShift(2, 1), 1, 4, { r: 1 })], [0, 2]);
  // (three colors of five, on and back; two pairs; all five, by one and by two; and three with a pair: six steps)
  assert.deepEqual([rise(3, [1, 2, 0, 3, 4]), rise(3, [2, 0, 1, 3, 4]), rise(2, [1, 0, 3, 2, 4]), rise(5, permShift(5, 1)), rise(5, permShift(5, 2)), rise(6, [1, 0, 3, 4, 2]), rise(6, [1, 0, 4, 2, 3])], [1, 2, 1, 1, 2, 1, 5]);
  // the same permutation made back is the same screw from its other side
  for (const p of [[1, 2, 0, 3, 4], [1, 3, 0, 2], [2, 3, 1, 0], [1, 0, 3, 4, 2]]) { const back = p.map((_, c) => p.indexOf(c)); assert.deepEqual(permMul(p, back), p.map((_, c) => c)); assert.equal(rise(12, p) + rise(12, back), 12, p.join('')); }
  // (offsets that do not fit the group, as a draft in the card may have them: no screw says so)
  assert.equal(rise(4, permShift(3, 1)), 0);
});

/** The marks on a canvas, each as { x, y, tails }: its middle, and the outlines of its `tails`, as they were filled. */
function marksOn(canvas, tails) {
  const filled = canvas.ops.filter((o) => !o.line && o.rgb[0] > 0.9 && o.rgb[2] < 0.5).map((o) => o.rows[0]), out = [];
  assert.equal(filled.length % (1 + tails), 0, `${filled.length} outlines in marks of ${tails} tails`);
  for (let i = 0; i < filled.length; i += 1 + tails) { const c = [0, 1].map((k) => filled[i].reduce((s, p) => s + p[k], 0) / filled[i].length); out.push({ x: c[0], y: c[1], tails: filled.slice(i + 1, i + 1 + tails) }); }
  // (its dark edge lets the picture through, and is one stroke under all of it: by two it was darker where a tail begins)
  assert.deepEqual(canvas.ops.filter((o) => o.line).map((o) => o.rows.length), out.map(() => 1 + tails));
  return out;
}
/** Which way round the middle (x, y) a tail points on the screen, whose y runs down: 1 for counter-clockwise. */
const pointsRound = (q, x, y) => { const a = q[q.length / 2 - 2], b = q[q.length / 2 - 1]; return Math.sign((b[0] - a[0]) * (a[1] - y) - (b[1] - a[1]) * (a[0] - x)); };
/** A place of the picture beside its point p, `far` off on the way `angle`, counter-clockwise. */
function beside(kind, p, angle, far) {
  const u = kind === 'E' ? [1, 0, 0] : kind === 'S' ? squareTo(p) : headingH(p, [1, 0, 0]), v = kind === 'E' ? [0, 1, 0] : kind === 'S' ? cross3(p, u) : headingH(p, [0, 1, 0], u);
  return fixOf(kind)(step(kind, p, u.map((x, i) => Math.cos(angle) * x + Math.sin(angle) * v[i]), far));
}
/**
 * The screw n over m that the picture has about its point p, read off it: which color the copy has that lies there, and which the one a step round, an n-th of a round counter-clockwise; and where they are one, by how much later the second runs. The same all round, or it is no screw.
 */
function screwAt(m, tc, p, n, scale, still) {
  const valueAt = (y) => tc.vals[tcLocate(tc, tcPlaceOf(m, tc, y)).vi], said = new Set();
  for (const angle of [0.3, 1.9, 3.3, 5.1]) {
    const [a, b] = [0, 1].map((k) => valueAt(beside(m.kind, p, angle + (2 * Math.PI * k) / n, 0.03 * scale))), on = mod(b.p[0] - a.p[0], tc.n);
    said.add(on ? (n * on) / tc.n : still || !a.r !== !b.r ? 0 : (n * mod(b.t - a.t, tc.m)) / tc.m);
  }
  assert.equal(said.size, 1, `one screw all round the point: ${[...said]}`);
  return [...said][0];
}
/** A surface in a chart with an overlay over it, its colors and times to be chosen: `take(a)`, an assignment (none: null), the plan that the print makes of it; `light(M)`. `jets`: as the fluid has it, on a piece of its own. */
function colored(sig, chart, { jets = false, still = false } = {}) {
  const m = makeModel(sig), pane = chartPane(m, chart, { W, H }), base = baseFluidDomain(m), grp = tcGroup(base), canvas = litCanvas(), its = { tc: null, domain: base };
  globalThis.window = { devicePixelRatio: 1 };
  const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => m, getDomain: () => its.domain, getGroup: () => grp, getDisc: () => pane, picToDom: picToDomMatrix, planNow: () => its.tc, still: () => still });
  let t = 0;
  const picture = () => { over.frame((t += 1000 / 60), null, true); return canvas; };
  return {
    m, pane, base, grp, over, canvas, picture,
    take(a) {
      its.tc = null; its.domain = base;
      if (!a) return null;
      tcSet({ ...whole(a), sig: tcSigOf(m) });
      const own = jets ? buildFluidDomain(m) : null;
      its.tc = jets ? own.tc : tcPlanOn(m, base)?.tc;
      if (jets && its.tc) its.domain = own;
      tcClear();
      return its.tc;
    },
    light(M) { over.show(M); for (let i = 0; i < 8; i++) picture(); return canvas; },
  };
}

test('the turn that is lit, and every copy of it, has the tails of the screw that the picture has about that very point: on every kind of surface, in every chart, under the Clocks and the Jets, while the assignment is changed under it; and none where the picture has no rise there', () => {
  let marks = 0, screws = 0, other = 0, plain = 0;
  const seen = new Set();
  for (const [i, sig] of [...FLAT, ...ROSETTE, ...ROUND, ...HYP].entries()) {
    const charts = chartsOf(makeModel(sig)), base = baseFluidDomain(makeModel(sig)), turns = turnsOf(base), k = tcGroup(base).std.length;
    // (of each count of colors and of times the first and the last assignment under which one of the turns has a rise)
    const some = [null], rises = (a, count) => turns.some((t) => t.word.every(([, s]) => s === 1) && riseOf(t.what.order, valueOf(t.word, tcImages(whole(a), k), count), count));
    for (const [half, count] of [['color', 2], ['color', 3], ['color', 4], ['color', 5], ['color', 6], ['time', 4], ['time', 6]]) { const all = [...fitting(base, count, half)].filter((a) => rises(a, count)); some.push(...new Set([...all.slice(0, 1), ...all.slice(-1)])); }
    for (const jets of [false, true]) {
      const chart = charts[(i + (jets ? 2 : 0)) % charts.length], on = colored(sig, chart, { jets }), { kind } = on.m, scale = kind === 'E' ? on.grp.scale : 1;
      for (const { M, what: { order: n, type } } of turns) {
        on.take(null); on.light(M);
        for (const a of some) {
          const tc = on.take(a), is = `${sig} ${chart}, ${jets ? 'the Jets' : 'the Clocks'}, a turn of order ${n} under ${JSON.stringify(a)}`;
          // (more copies than the fluid has room for)
          if (a && !tc) continue;
          const canvas = on.picture(), { mark } = on.over.state(), its = [];
          if (!mark) continue;
          assert.equal(mark.order, n, is);
          assert.equal(mark.tails, screwTails(n, mark.m), is);
          // (a turn with a mirror takes a place beside its point to the other side of the ball)
          if (type === 'roto') continue;
          for (const { x, y, tails } of marksOn(canvas, mark.tails)) {
            const p = on.pane.toPoint(x, y)?.p;
            // (by the side of the ball, and beyond the chart, nothing is told of a place)
            if (!p || (chart === 'globe' && p[2] < 0.05) || (kind === 'H' && p[2] > 200)) continue;
            const m = tc ? screwAt(on.m, tc, p, n, scale, false) : 0, at = `${is}, the mark at ${x.toFixed(0)}, ${y.toFixed(0)}`;
            assert.equal(tails.length, screwTails(n, m), `${at}: the picture has ${n} over ${m} there`);
            for (const q of tails) assert.equal(pointsRound(q, x, y), 2 * m < n ? 1 : -1, `${at}: ${n} over ${m}, and its tails point the other way`);
            if (Math.hypot(x - mark.x, y - mark.y) < 0.5) assert.equal(mark.m, m, `${is}: what it says of its own`); else its.push(m);
            marks++; if (m) screws++; else plain++;
            seen.add(`${n} over ${m}`);
          }
          other += its.filter((m) => m !== mark.m).length;
        }
        on.over.hide();
      }
    }
  }
  assert.ok(marks > 9000 && screws > 5000 && plain > 1500 && other > 100, `${marks} marks, ${screws} of them screws, ${other} another one than the generator's own`);
  // (every one that the Tables have, and of the orders that they have not some)
  for (const is of ['2 over 1', '3 over 1', '3 over 2', '4 over 1', '4 over 2', '4 over 3', '6 over 1', '6 over 2', '6 over 3', '6 over 4', '6 over 5', '5 over 1', '5 over 4', '12 over 6', '8 over 4']) assert.ok(seen.has(is), `${is} among ${[...seen].sort().join(', ')}`);
});

test('stepped through its colors a generator\'s mark goes through n over 0, 1, 2 and on, without a hand on the picture', () => {
  for (const [sig, chart, n] of [['333', 'plane', 3], ['442', 'plane', 4], ['5.', 'plane', 5], ['632', 'proj', 6], ['55', 'globe', 5], ['444', 'disc', 4], ['433', 'uhp', 3], ['8.', 'riemann', 8]]) {
    const on = colored(sig, chart), gens = tcGenSets(on.base)[0], i = gens.findIndex((g) => g.what.order === n), said = [], all = [{ n, col: gens.map(() => 0) }, ...fitting(on.base, n, 'color')], steps = [...new Set(all.map((a) => a.col[i]))].sort((a, b) => a - b);
    on.light(gens[i].M);
    for (const c of steps) { on.take(c ? all.find((a) => a.col[i] === c) : null); on.picture(); said.push(on.over.state().mark.m); }
    assert.deepEqual(said, steps, `${sig}, in ${n} colors`);
    assert.equal(steps.length, n, `${sig} has ${steps}`);
    // (nothing is drawn where nothing has changed)
    const was = on.canvas.ops; on.picture(); assert.equal(on.canvas.ops, was);
  }
});

test('a copy that a mirror makes is the screw from its other side; where the mirror turns time round it is the same one', () => {
  const hands = (sig, chart, tc) => { const A = lit(sig, chart, 'turn', { tc, order: Number(sig[0]) }); for (let i = 0; i < 9; i++) A.sharp(); const { tails, m } = A.over.state().mark, all = marksOn(A.canvas, tails).map((k) => pointsRound(k.tails[0], k.x, k.y)); return { m, on: all.filter((x) => x > 0).length, back: all.filter((x) => x < 0).length }; };
  for (const [sig, chart, colors, times] of [['4*2', 'plane', 'c4.0.1', 't4.r0.1'], ['3*3', 'plane', 'c3.0.1', 't3.r0.1'], ['4*4', 'disc', 'c4.0.1', 't4.r0.1']]) {
    const by = hands(sig, chart, colors), in_ = hands(sig, chart, times);
    assert.ok(by.m === 1 && by.on > 0 && by.back > 0, `${sig} ${colors}: ${JSON.stringify(by)}`);
    assert.ok(in_.m === 1 && in_.on > 0 && in_.back === 0, `${sig} ${times}: ${JSON.stringify(in_)}`);
  }
});

// (the colors of a picture change with nothing put on and no motion where its view comes to stand on another copy of them: tc-kernel.js, tcStandAgain. The marks are told by what lies there now)
test('as the view stands on another copy of the colors, and nothing has moved, each mark is told by the colors that lie there now', () => {
  const on = colored('3333', 'disc'), [{ M }] = tcGenSets(on.base)[0], tc = on.take({ n: 4, generic: true, perms: ['2130', '2013', '1203'].map((p) => [...p].map(Number)) }), said = new Set();
  on.light(M);
  for (let vi = 0; vi < tc.N; vi++) {
    tcStandAgain(on.m.st, new Map([[tc.uid, { tc, vi }]]));
    const canvas = on.picture(), { mark } = on.over.state(), at = (p) => tcLocate(tc, tcPlaceOf(on.m, tc, p)).vi;
    for (const { x, y, tails } of marksOn(canvas, mark.tails)) {
      const p = on.pane.toPoint(x, y)?.p; if (!p || p[2] > 200) continue;
      // (what a step round it, counter-clockwise, does to the colors)
      const m = riseOf(3, tc.vals[tc.mul[at(beside('H', p, 0.3 + (2 * Math.PI) / 3, 0.03)) * tc.N + tc.inv[at(beside('H', p, 0.3, 0.03))]]]);
      for (const q of tails) assert.equal(pointsRound(q, x, y), m === 1 ? 1 : -1, `on the copy ${vi}: 3 over ${m} at ${x.toFixed(0)}, ${y.toFixed(0)}`);
      if (Math.hypot(x - mark.x, y - mark.y) < 0.5) said.add(mark.m);
    }
  }
  assert.deepEqual([...said].sort(), [1, 2], 'and the generator\'s own is now the one, now the other');
});

// (a screw with fewer tails than its mark has corners has them at every second corner, or third, and the picture says of none that it is to be the first. By the copy of the piece that is met first, in a list that is made anew several times a second, they leapt from corner to corner)
test('the tails of a mark stay at their corners as the picture goes on, turns and is looked for anew; and on the plane they are all parallel, as on a plate of the catalogue', () => {
  let looked = 0;
  for (const [sig, chart, tc, order, move] of [['442', 'plane', 'c2.1.0', 4, { slide: 0.05 }], ['632', 'plane', 'c2.1.0', 6, { slide: 0.05, turn: 1 }], ['632', 'plane', 'c3.1.2', 6, { slide: 0.05 }], ['*442', 'plane', 'c2.1.0.0', 4, { slide: 0.05 }], ['432', 'globe', 'c2.1.0', 4, { slide: 0.03 }], ['66', 'globe', 'c3.1', 6, { turn: 2, slide: 0.03 }],
    ['444', 'disc', 'c2.1.0', 4, { slide: 0.05 }], ['444', 'uhp', 'c2.1.0', 4, { slide: 0.05 }], ['642', 'disc', 'c2.1.0', 6, { slide: 0.05 }], ['*642', 'disc', 'c2.1.0.0', 6, { slide: 0.05, turn: 1 }], ['666', 'band', 'c3.1.0', 6, { slide: 0.05 }]]) {
    const A = lit(sig, chart, 'turn', { tc, order, move }), { kind } = A.m, view = () => (kind === 'H' ? A.m.geo.M[0] : A.m.st.view), is = `${sig} ${chart} under ${tc}`;
    for (let i = 0; i < 9; i++) A.sharp();
    const { tails: q, m, turn } = A.over.state().mark, angles = ({ x, y, tails }) => tails.map((t) => { const [u, v] = t[t.length / 2 - 1]; return Math.atan2(v - y, u - x); }), apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    assert.ok(q > 1 && q < order, `${is}: ${order} over ${m}`);
    // (as it is lit the generator's own begin at the corner that stands uppermost, as in the catalogue. The globe shows its marks aslant)
    if (chart !== 'globe') assert.ok(apart(turn, -Math.PI / 2) < Math.PI / order + 1e-6, `${is}: the first tail at ${((turn * 180) / Math.PI).toFixed(0)} degrees`);
    let was = marksOn(A.canvas, q), from = view().slice(), here = 0;
    if (kind === 'E') { const [one] = angles(was[0]); for (const k of was) assert.ok(Math.min(...angles(k).map((a) => apart(a, one))) < 1e-6, `${is}: the marks lie one way`); }
    for (let i = 0; i < 90; i++) {
      // (a picture that goes, and then one that stands, in which the marks can be read)
      A.moved(); A.sharp();
      const S = mul3(view(), invIso(kind, from)), now = marksOn(A.canvas, q);
      for (const k of was) {
        const p = A.pane.toPoint(k.x, k.y)?.p, [a] = angles(k), b = p && A.pane.toPoint(k.x + Math.cos(a), k.y + Math.sin(a))?.p, to = b && A.pane.toScreen(apply3(S, p)), on = to && A.pane.toScreen(apply3(S, b)), its = on && now.find((o) => Math.hypot(o.x - to[0], o.y - to[1]) < 1);
        if (!its || (kind === 'S' && p[2] < 0.3)) continue;
        const goes = Math.atan2(on[1] - to[1], on[0] - to[0]), off = Math.min(...angles(its).map((x) => apart(x, goes)));
        assert.ok(off < 0.3, `${is}, picture ${i}: a tail of the mark at ${its.x.toFixed(0)}, ${its.y.toFixed(0)} stood ${((off * 180) / Math.PI).toFixed(0)} degrees from where it is`);
        looked++; here++;
      }
      was = now; from = view().slice();
    }
    assert.ok(here > 80, `${is}: ${here} marks followed`);
  }
  assert.ok(looked > 3000, `${looked} marks followed from one picture to the next`);
});
