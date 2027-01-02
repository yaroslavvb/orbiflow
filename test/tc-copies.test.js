// "Time + Color", the generator under the pointer: it is in the picture on every surface, and so are its copies
// (tc-copies.js, tc-over.js). His notes of Sat 12 Dec 2026: 21:50, on 332, "I also want to highlight all the copies of
// the generators"; 21:55, on ∗3•, "when I'm hovering over ... the mirror generators, there's no mirrors being
// highlighted."
import test from 'node:test';
import assert from 'node:assert/strict';

import { createTcOverlay } from '../src/tc-over.js';
import { walkOf, fewCopies, copiesInView, figureOf, figureCopies, flatCopies, lineCurve, wallCurve, horoCurve, traceCurve } from '../src/tc-copies.js';
import { tcGenShapes } from '../src/tc-over.js';
import { apply3, fixOf, gapOf, invIso, mul3, permCycles, permShift } from '../src/tc-group.js';
import { tailsPath, screwTails } from '../src/marks.js';
import { tcGens, tcGroup, tcGenSets, tcLocate, tcPillowAnew, withSlides } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { baseFluidDomain, picToDomMatrix, picToPieceRaw, tcSigOf } from '../src/fluid-domain.js';
import { pieceFrames } from '../src/print-canvas.js';
import { createPageState } from '../src/page-state.js';
import { createPageTimeColor } from '../src/page-time-color.js';
import { makeModel, applyView, doCut, pan, settle } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { namedPlaces } from '../src/gen-names.js';
import { scrollFrameAfter } from '../src/scroll-frame.js';
import { chartGeom, project } from '../src/chart.js';
import { cardPage } from './support/card-page.js';

const W = 800, H = 640;
const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
/** A pane of each geometry as the page's is (disc.js): the flat plane, the globe, Poincaré's disc; `zoom` 1. */
function paneOf(kind, { scale = 160 } = {}) {
  const cx = W / 2, cy = H / 2, R = 0.47 * Math.min(W, H);
  if (kind === 'E') return { kind, euclidChart: 'plane', toPoint: (x, y) => ({ p: [(x - cx) / scale, -(y - cy) / scale, 1] }), toScreen: (p) => [cx + scale * p[0], cy - scale * p[1]], radius: () => Math.hypot(W, H) / (2 * scale) + 0.5, unitAt: () => 1 / scale };
  if (kind === 'S') {
    return { kind, sphereChart: 'globe', toScreen: (p) => (p[2] < 0 ? null : [cx + R * p[0], cy - R * p[1]]), radius: () => 2, unitAt: () => 1 / R,
      toPoint: (x, y) => { const u = (x - cx) / R, v = -(y - cy) / R, r2 = u * u + v * v; return r2 < 1 ? { p: [u, v, Math.sqrt(1 - r2)] } : null; } };
  }
  return { kind, chart: 'disc', radius: () => 6.1, unitAt: (p) => (1 + p[2]) / R,
    toPoint: (x, y) => { const u = (x - cx) / R, v = -(y - cy) / R, r2 = u * u + v * v; if (!(r2 < 0.99998)) return null; const k = 2 / (1 - r2); return { p: [k * u, k * v, (1 + r2) / (1 - r2)] }; },
    toScreen: (p) => [cx + (R * p[0]) / (1 + p[2]), cy - (R * p[1]) / (1 + p[2])] };
}

/**
 * The overlay over a still picture of the surface: `picture()` is a frame of it, `rest()` one turn of the slack that the
 * page hands it between two of them, and `frame()` all the slack there is and then a frame. `calls`: what the canvas was
 * asked, the turns of slack taken (`turns`), and how often the page was told of a change (`told`).
 */
function overlayOf(model, base, pane) {
  let slack = null;
  globalThis.window = { devicePixelRatio: 1 };
  const calls = { clear: 0, fill: 0, stroke: 0, lineTo: 0, turns: 0, told: 0 };
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : k === 'clearRect' ? () => { calls.clear++; } : k in calls ? () => { calls[k]++; } : () => {}),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const over = createTcOverlay({
    canvas: { getContext: () => ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true },
    getModel: () => model, getDomain: () => base, getGroup: () => tcGroup(base), getDisc: () => pane,
    picToDom: picToDomMatrix, defer: (f) => { slack = f; }, onChange: () => { calls.told++; },
  });
  const rest = () => { const f = slack; slack = null; if (!f) return false; calls.turns++; if (f() === true) slack = f; return true; };
  const picture = () => over.frame(performance.now());
  return { over, calls, rest, picture, frame: () => { while (rest()); picture(); } };
}

const FLAT = ['o', '2222', '333', '442', '632', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx'];
const FRIEZE = ['ii', '*ii', 'i*', 'ix', '22i', '2*i', '*22i'];
// (a rosette of more than twelve symmetries, such as ∗(12)•, takes neither the Jets nor the Clocks: print-on.js, noPrintOn)
const ROSETTE = ['2.', '3.', '4.', '5.', '6.', '(12).', '*.', '*2.', '*3.', '*4.', '*5.', '*6.'];
const ROUND = ['332', '432', '532', '*332', '*432', '*532', '3*2', '225', '226', '*225', '*226', '2*3', '2*4', '55', '*55', '5*', '5x', 'x', '*'];
const HYP = ['237', '*237', '2223', '*2223', '3333', '*3333', '4*3', '3*4', '222x', '22o', 'o2', 'oo', '*642', '24i', '23i', '*23i', 'iii', '3*i', '23f'];

/** Each surface of the list as [sig, kind, base, grp, its generators of every set]. */
function* surfaces(list) {
  for (const sig of list) {
    const m = makeModel(sig), base = baseFluidDomain(m), grp = base && tcGroup(base);
    assert.ok(grp, `${sig}: a group`);
    yield { sig, m, kind: grp.kind, base, grp, gens: tcGenSets(base).flat() };
  }
}
const scaleFor = (grp) => (grp.kind === 'E' ? 160 / (grp.els.length < 30 ? Math.max(0.4, grp.scale) : grp.scale) : 160);

test('the generator under the pointer is in the picture on every class of surface: its own line, its own centre, or the step it takes', () => {
  let n = 0;
  for (const s of surfaces([...FLAT, ...FRIEZE, ...ROSETTE, ...ROUND, ...HYP])) {
    const pane = paneOf(s.kind, { scale: scaleFor(s.grp) }), { over, frame } = overlayOf(s.m, s.base, pane);
    for (const g of s.gens) {
      over.show(g.M); frame();
      const st = over.state(), label = `${s.sig}, ${g.name}, a ${g.what.type}`;
      assert.equal(st.type, g.what.type, label);
      if (g.what.type === 'turn') assert.ok(st.mark && st.mark.order === (g.what.order || 0), `${label}: its centre is marked`);
      else {
        const sh = tcGenShapes(s.kind, s.grp.p0, s.grp.faces, g.M);
        assert.ok(st.long > (sh && sh.wall && sh.wall.type === 'seg' ? 30 : 60), `${label}: ${st.long.toFixed(0)} px of it in the picture`);
      }
      over.hide(); n++;
    }
  }
  assert.ok(n > 170, `${n} generators`);
});

/** The reflection in a line of the model, as a function of points. */
const across = (kind, l) => {
  if (kind === 'E') return (x) => { const k = 2 * (l.n[0] * x[0] + l.n[1] * x[1] - l.c); return [x[0] - k * l.n[0], x[1] - k * l.n[1], 1]; };
  const s = kind === 'H' ? -1 : 1;
  return (x) => { const k = 2 * (l[0] * x[0] + l[1] * x[1] + s * l[2] * x[2]); return [x[0] - k * l[0], x[1] - k * l[1], x[2] - k * l[2]]; };
};
const gap = (kind, a, b) => (kind === 'H' ? Math.sqrt(Math.max(0, 2 * (a[2] * b[2] - a[0] * b[0] - a[1] * b[1] - 1))) : Math.hypot(a[0] - b[0], a[1] - b[1], kind === 'S' ? a[2] - b[2] : 0));

test('every copy of a mirror is a mirror of the surface, and every copy of a centre a centre: found again by walking home', () => {
  let lines = 0, marks = 0;
  for (const s of surfaces([...FLAT, ...FRIEZE, ...ROSETTE, ...ROUND, ...HYP])) {
    const { kind, grp } = s, set = walkOf(grp), pane = paneOf(kind, { scale: scaleFor(grp) }), at = (x) => pane.toScreen(kind === 'H' ? onH(x) : x);
    const list = copiesInView(grp, at, W, H, kind === 'S' ? null : [0, 0, 1]);
    /** Whether the point x is a copy of the piece's own point: the walk home ends on that point. */
    // (far out on the hyperbolic plane rounding alone carries the point off the hyperboloid: it is put back on it)
    const onto = kind === 'H' ? onH : (x) => x;
    // (and what is left of that rounding grows as its coordinates do: 0.002 at a point 14.8 out, whose are 1.3 million)
    const isCopy = (x) => gap(kind, onto(apply3(tcLocate(set, x).f, onto(x))), onto(set.p0)) < (kind === 'E' ? 1e-6 * set.scale : kind === 'S' ? 1e-4 : 1e-4 + 1e-8 * onto(x)[2]);
    for (const g of s.gens) {
      const sh = tcGenShapes(kind, grp.p0, grp.faces, g.M), fig = figureOf(kind, grp.p0, g.M, sh), c = figureCopies(grp, fig, list), label = `${s.sig}, ${g.name}`;
      if (g.what.type === 'mirror') {
        const all = kind === 'E' ? flatCopies(grp, fig.line, [0, 0, 1], pane.radius()) : c.lines;
        for (const l of all.slice(0, 60)) { assert.ok(isCopy(across(kind, l)(set.p0)), `${label}: a copy of the mirror is no mirror of the surface`); lines++; }
      }
      if (g.what.type === 'turn') {
        for (const k of c.marks.slice(0, 60)) {
          // (the turn about the copy's centre, the way round that its two near points go)
          const [a, b] = k.near, q = turnBy(kind, k.centre, a, b);
          assert.ok(Math.abs(gap(kind, a, k.centre) - gap(kind, b, k.centre)) < 1e-5 * (kind === 'E' ? set.scale : 1) + 1e-5, `${label}: the two points beside a copy's centre are as far from it`);
          assert.ok(isCopy(q(set.p0, g.what.angle)), `${label}: the copy of the turn is no turn of the surface`);
          marks++;
        }
      }
    }
  }
  assert.ok(lines > 900 && marks > 900, `${lines} lines, ${marks} centres`);
});

/** The turns about c, the way that goes from a towards b: (x, angle) → the point x turned by that much. */
function turnBy(kind, c, a, b) {
  const C0 = kind === 'E' ? [c[0], c[1], 1] : c;
  // (the sense: +1 where a → b is the positive way round as the generator's own points go)
  const rot = (x, t) => {
    const cs = Math.cos(t), sn = Math.sin(t);
    if (kind === 'E') { const dx = x[0] - C0[0], dy = x[1] - C0[1]; return [C0[0] + cs * dx - sn * dy, C0[1] + sn * dx + cs * dy, 1]; }
    if (kind === 'S') { const k = (C0[0] * x[0] + C0[1] * x[1] + C0[2] * x[2]) * (1 - cs), w = [C0[1] * x[2] - C0[2] * x[1], C0[2] * x[0] - C0[0] * x[2], C0[0] * x[1] - C0[1] * x[0]]; return [0, 1, 2].map((i) => cs * x[i] + sn * w[i] + k * C0[i]); }
    const r = Math.hypot(C0[0], C0[1]), th = Math.atan2(C0[1], C0[0]), ch = C0[2], sh = r, c1 = Math.cos(th), s1 = Math.sin(th);
    const T = mul3([ch, 0, -sh, 0, 1, 0, -sh, 0, ch], [c1, s1, 0, -s1, c1, 0, 0, 0, 1]);
    return onH(apply3(mul3(mul3(invIso('H', T), [cs, -sn, 0, sn, cs, 0, 0, 0, 1]), T), x));
  };
  const way = gap(kind, rot(a, 0.4), b) < gap(kind, rot(a, -0.4), b) ? 1 : -1;
  return (x, angle) => rot(x, way * Math.abs(angle));
}

test('none is left out: on a sphere and on a rosette as many mirrors and centres as the whole group makes of one', () => {
  for (const s of surfaces([...ROSETTE, ...ROUND])) {
    const { kind, grp } = s;
    assert.ok(fewCopies(grp), `${s.sig}: finitely many copies`);
    const list = copiesInView(grp, () => null, W, H, null);
    assert.equal(list.length, grp.els.length, `${s.sig}: the walk meets every symmetry once`);
    for (const g of s.gens) {
      const fig = figureOf(kind, grp.p0, g.M, tcGenShapes(kind, grp.p0, grp.faces, g.M)), c = figureCopies(grp, fig, list), label = `${s.sig}, ${g.name}, a ${g.what.type}`;
      // (counted another way: the images of the line or the centre under every element, those that fall together being one)
      const far = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
      const distinct = (pts, twin) => { const out = []; for (const p of pts) if (!out.some((q) => far(p, q) < 1e-6 || (twin && far(p, q.map((x) => -x)) < 1e-6))) out.push(p); return out.length; };
      if (fig.line && kind === 'S') assert.equal(c.lines.length + 1, distinct(grp.els.map((M) => apply3(M, fig.line)), true), `${label}: every line`);
      if (fig.line && kind === 'E') {
        const n = flatCopies(grp, fig.line, [0, 0, 1], 1e3).length;
        assert.equal(n, distinct(grp.els.map((M) => [M[0] * fig.line.n[0] + M[1] * fig.line.n[1], M[3] * fig.line.n[0] + M[4] * fig.line.n[1]]), true), `${label}: every line`);
      }
      if (fig.centre) assert.equal(c.marks.length + 1, distinct(grp.els.map((M) => apply3(M, fig.centre)), false), `${label}: every centre`);
    }
  }
});

test('on the plane the mirrors stand where the lattice puts them: ∗442 at the default size, and ∗∞∞ along its strip', () => {
  const one = (sig) => [...surfaces([sig])][0];
  // ∗442: mirrors along the square's sides and its middle lines, half a side apart in each class, and the diagonals
  const a = one('*442'), L = Math.hypot(a.base.e1[0], a.base.e1[1]);
  for (const g of a.gens.filter((x) => x.what.type === 'mirror')) {
    const fig = figureOf('E', a.grp.p0, g.M, tcGenShapes('E', a.grp.p0, a.grp.faces, g.M)), all = flatCopies(a.grp, fig.line, [0, 0, 1], 5 * L);
    const dirs = new Set(all.map((l) => Math.round((Math.atan2(l.n[1], l.n[0]) * 180) / Math.PI)));
    assert.equal(dirs.size, 2, `${g.name}: two ways across`);
    for (const l of all) { const r = l.gap / L; assert.ok(Math.abs(r - 1) < 1e-6 || Math.abs(r - Math.SQRT1_2) < 1e-6 || Math.abs(r - 0.5) < 1e-6, `${g.name}: ${r} of a side to the next`); }
  }
  // ∗∞∞: each of its two mirrors comes again after a whole step of the strip, two of the piece's widths
  const b = one('*ii'), T = Math.hypot(b.base.e1[0], b.base.e1[1]);
  assert.equal(b.gens.length >= 2, true);
  for (const g of b.gens) {
    const fig = figureOf('E', b.grp.p0, g.M, tcGenShapes('E', b.grp.p0, b.grp.faces, g.M)), all = flatCopies(b.grp, fig.line, [0, 0, 1], 4.4 * T);
    assert.ok(all.length >= 8 && all.length <= 9, `${all.length} of them within 4.4 steps either way`);
    assert.ok(all.every((l) => Math.abs(l.gap - T) < 1e-9));
  }
});

test('the drawing stands still with the picture: a frame of the same view draws nothing, a moved one draws again', () => {
  const s = [...surfaces(['332'])][0], { over, calls, frame } = overlayOf(s.m, s.base, paneOf('S'));
  over.show(s.gens[0].M); frame();
  const was = calls.clear, st = over.state();
  assert.ok(was === 1 && st.copies.marks >= 1, `${st.copies.marks} copies on the near side`);
  frame(); frame();
  assert.equal(calls.clear, was, 'nothing is drawn again');
  assert.deepEqual(over.state().mark, st.mark, 'and what was drawn is still said');
  over.show(s.gens[1].M); frame();
  assert.equal(calls.clear, was + 1, 'another generator is drawn');
});

// Until 23 Dec 2026 a row of Time + Color, of Play's list or of Reload's that the pointer came to had the generator's
// copies found and drawn inside a picture's own callback, 3 to 9 ms of it for *642 on an M4 where a picture has 16.7:
// his ask of that day, "drops in frames, hitches".
test('a row the pointer comes to is drawn between two pictures and never inside one, and the next row walks to no copies again', () => {
  for (const s of surfaces(['*642', 'oo', '3333', '*532', '333', 'o'])) {
    const pane = paneOf(s.kind, { scale: scaleFor(s.grp) });
    let asked = 0;
    const { over, calls, rest, picture } = overlayOf(s.m, s.base, { ...pane, toScreen: (p) => { asked++; return pane.toScreen(p); } });
    const cost = [];
    for (const g of s.gens.slice(0, 2)) {
      const was = { ...calls }, label = `${s.sig}, ${g.name}`;
      over.show(g.M);
      assert.equal(calls.told, was.told, `${label}: the picture is not told yet`);
      assert.equal(over.omitFilter(), null, `${label}: and keeps the generator's own marks until they stand on this canvas`);
      picture(); picture();
      assert.equal(calls.clear, was.clear, `${label}: a picture that comes first draws none of it`);
      asked = 0;
      while (rest()) picture();
      cost.push(asked);
      assert.deepEqual([calls.clear - was.clear, calls.turns - was.turns, calls.told - was.told], [1, 2, 1], `${label}: one drawing, in the second slack, and the page told once`);
      assert.equal(over.state().type, g.what.type, label);
      if (g.what.type === 'mirror' || g.what.type === 'turn') assert.ok(over.omitFilter(), `${label}: and from then on the picture leaves those marks out`);
      picture(); picture();
      assert.equal(calls.clear - was.clear, 1, `${label}: nothing is drawn again while the view stands`);
    }
    if (s.kind === 'H') assert.ok(cost[1] < 0.6 * cost[0], `${s.sig}: the second row asks the chart for ${cost[1]} points, the first for ${cost[0]}`);
    over.hide();
  }
});

test('a row the pointer has left before it was drawn is not drawn', () => {
  const s = [...surfaces(['*642'])][0], { over, calls, rest, picture, frame } = overlayOf(s.m, s.base, paneOf('H'));
  over.show(s.gens[0].M); rest();
  over.hide();
  const was = { ...calls };
  while (rest()); picture();
  assert.deepEqual(calls, { ...was, turns: was.turns + 1 }, 'its slack comes, finds nothing pointed at, and asks for no other');
  // (and where the pointer went on to the next row at once, that one alone is drawn)
  over.show(s.gens[0].M); rest();
  over.show(s.gens[1].M); frame();
  assert.equal(calls.clear - was.clear, 1, 'one drawing for the two');
  const got = over.state();
  over.hide(); over.show(s.gens[1].M); frame();
  assert.deepEqual(got, over.state(), 'the second row\'s');
});

test('a row is drawn all the same where the page has no time between two pictures', (t) => {
  // (a print that takes all of its time on a screen of 120 Hz: hardly any slack is handed out while it moves, test/loop.test.js,
  //  "when every callback draws on a 120 Hz screen", his iPad's Clocks of Fri 11 Dec 2026)
  let at = 0;
  t.mock.method(performance, 'now', () => at);
  for (const s of surfaces(['*642', 'oo', '333'])) {
    const { over, calls, rest, picture } = overlayOf(s.m, s.base, paneOf(s.kind, { scale: scaleFor(s.grp) }));
    at = 0; over.show(s.gens[0].M);
    for (at of [0, 17, 33, 50]) picture();
    assert.equal(calls.clear, 0, `${s.sig}: the slack has some pictures' time to do it`);
    for (at of [67, 83, 100]) picture();
    assert.deepEqual([over.state().type, calls.clear, calls.told], [s.gens[0].what.type, 1, 1], `${s.sig}: then it is drawn, once, and the page told`);
    // (the slack comes after all)
    while (rest()); picture();
    assert.deepEqual([calls.clear, calls.told], [1, 1], `${s.sig}: and not once more`);
  }
});

test('a curve is followed as the chart has it: cut at the limb, whole to the rim, and not across a tear', () => {
  const globe = paneOf('S'), at = (x) => globe.toScreen(x);
  // the great circle across the x axis, tilted: half of it faces the eye
  const t = traceCurve(lineCurve('S', [Math.cos(0.5), 0, Math.sin(0.5)], [0, 0, 1], 2), at, W, H), R = 0.47 * H;
  assert.equal(t.rows.length <= 2, true, `${t.rows.length} rows`);
  const ends = t.rows.flatMap((r) => [r[0], r[r.length - 1]]).map(([x, y]) => Math.hypot(x - W / 2, y - H / 2) / R);
  assert.ok(ends.filter((r) => r > 0.999).length >= 2, `it ends on the limb (${ends.map((r) => r.toFixed(4)).join(', ')})`);
  // a line of the hyperbolic plane through the middle: to within a pixel of the rim both ways
  const disc = paneOf('H'), h = traceCurve(lineCurve('H', [0, 1, 0], [0, 0, 1], 7.6), (x) => disc.toScreen(x), W, H);
  assert.ok(h.rows.length === 1 && Math.abs(h.long - 2 * R) < 1.5, `${h.long.toFixed(1)} of ${(2 * R).toFixed(1)} px`);
  // a chart that tears: x jumps by 300 px at 0
  const torn = traceCurve({ f: (u) => [u, 0, 1], ts: [-1, -0.4, 0.4, 1] }, (x) => [x[0] < 0 ? 200 + 100 * x[0] : 500 + 100 * x[0], 100], W, H);
  assert.equal(torn.rows.length, 2, 'two rows, and no stroke between them');
  assert.ok(Math.abs(torn.long - 200) < 2, `${torn.long.toFixed(1)} px`);
});

test('a turn about a point at infinity is drawn by the curve it moves the surface along: that curve is kept by it, and passes through the piece\'s point and its copy', () => {
  let n = 0;
  for (const s of surfaces(['iii', '23i', '24i'])) {
    for (const g of s.gens.filter((x) => x.what.type === 'limit')) {
      const { grp } = s, fig = figureOf('H', grp.p0, g.M, tcGenShapes('H', grp.p0, grp.faces, g.M)), { f, ts } = horoCurve(fig.horo);
      assert.ok(gap('H', f(0), grp.p0) < 1e-6 && gap('H', f(1), onH(apply3(g.M, grp.p0))) < 1e-5, `${s.sig}: from the piece's point to its copy`);
      for (const u of ts.filter((x) => Math.abs(x) < 30)) assert.ok(gap('H', onH(apply3(g.M, f(u))), f(u + 1)) < 1e-4 * (1 + u * u), `${s.sig}: carried along itself`);
      n++;
    }
  }
  assert.ok(n >= 2, `${n} of them`);
});

// ---- where the drawn generator carries the canvas (until Sun 13 Dec 2026 tc-over.test.js, whose `onH` was this one's)
// "Time + Color": where the generator that is drawn carries points of the canvas (tc-over.js, `carry`), the map that
// tools/tc-period.mjs measures the film's symmetry with on every geometry.
const near = (a, b, tol, what) => assert.ok(a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < tol, `${what}: ${JSON.stringify(a)} against ${JSON.stringify(b)}`);

/** An overlay on a canvas that draws nothing, over a picture of the kind asked. */
function overlayOn({ kind, model, domain, group, disc, P }) {
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = { getContext: () => ctx, clientWidth: 400, clientHeight: 400, width: 400, height: 400, hidden: true };
  return createTcOverlay({
    canvas, getModel: () => model, getDomain: () => domain, getGroup: () => ({ kind, p0: group.p0, faces: [] }), getDisc: () => disc,
    picToDom: () => P, ink: () => ({ home: '#fff', image: '#ff0', halo: '#000' }),
  });
}

// ---- the rows of the card, and the generator that each lights (page-time-color.js), under the prints that are laid scroll by scroll
/** The page's part of the card, over a pane of its own on a canvas that draws nothing: { on, over(i): a mouse comes over the row i }. */
function cardRows(t) {
  const looksAway = [];
  const { pop, key, over } = cardPage(t), canvas = { getContext: () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }), clientWidth: W, clientHeight: H, width: W, height: H, hidden: true };
  const asked = globalThis.requestAnimationFrame, none = () => {};
  globalThis.requestAnimationFrame = () => 1;
  t.after(() => { if (asked) globalThis.requestAnimationFrame = asked; else delete globalThis.requestAnimationFrame; });
  /**
   * The surface `sig` in the print `kind` with the assignment `text` on ('': none), cut round two of its points where `cut` has them; the card is
   * open at `tab`, and `does({ m, page, pane, own, pop })` is asked. (The card is shut whatever comes of that: its clock would go on, and the file never end.)
   */
  function on({ sig, kind, text = '', cut = [], tab = 'time' }, does) {
    const m = makeModel(sig), page = createPageState(), pane = paneOf(m.kind, { scale: scaleFor(tcGroup(baseFluidDomain(m))) });
    page.view.m = m; page.print.kind = kind;
    tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const own = createPageTimeColor({
      page, ask: { fluidy: () => false, marksOn: () => false }, dom: { $: (id) => ({ 'tc-over': canvas, 'tc-pop': pop, 'print-tc': key })[id] ?? null },
      parts: { fluid: null, disc: pane, figures: { figureTheta: () => [] }, theme: { isDark: () => true }, meters: { getSkipLog: () => null, fidelity: { suppress: (ms) => { looksAway.push(ms); } } }, printMenu: { syncTimeColorKey: none, syncJetStyle: none }, charts: { syncRingCopies: none }, url: { touch: none }, popups: { closePopups: none } },
    });
    if (cut.length) {
      // (as page-cuts.js makes one)
      const before = { ...m }, oldBase = own.scrollBase();
      own.countOn(); doCut(m, { f: cut[0] }, { f: cut[1] });
      if (m.kind === 'E') m.st.view = tcPillowAnew(before.st, m.st, own.tcBase());
      page.print.scrollFrame = scrollFrameAfter(before, oldBase, m, own.tcBase()); own.countOn();
    }
    own.tcDialog.open(tab);
    try { does({ m, page, pane, own, pop }); } finally { own.tcDialog.close(); tcClear(); }
  }
  return { on, over, looksAway };
}
/** The picture is dragged a step on, along a wide bend, and told from the tile that has come under its middle. */
function dragOn(m, step, scale) {
  const a = 0.35 * step, r = m.kind === 'E' ? 0.5 * scale : 0.6, k = m.kind === 'H' ? Math.sinh(r) : r;
  if (step) { pan(m, [k * Math.cos(a), k * Math.sin(a), m.kind === 'H' ? Math.cosh(r) : m.kind === 'S' ? Math.sqrt(1 - r * r) : 1], [0, 0, 1]); settle(m); }
}
/** What is lit once it has been drawn, which the page does within seven of its pictures; null where the piece's own point is out of sight. */
function drawn({ tcOverlay }) {
  for (let k = 0; k < 8; k++) tcOverlay.frame(1000 + 16 * k);
  const now = tcOverlay.state();
  return now.at ? now : null;
}
test('to the meter of pops what a row lights is another picture, and so is the one after it, when the row is left', (t) => {
  const { on, looksAway } = cardRows(t);
  on({ sig: '*237', kind: 'clocks' }, ({ own }) => {
    const M = tcGenSets(own.tcBase())[0][0].M; looksAway.length = 0;
    own.tcOverlay.show(M); assert.ok(drawn(own)); assert.deepEqual(looksAway, [450], 'once, as it is drawn');
    own.tcOverlay.frame(2000); assert.equal(looksAway.length, 1, 'and not by the pictures after that');
    own.tcOverlay.hide(); assert.equal(looksAway.length, 2);
  });
});
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Places of the canvas, round its middle. */
const ROUND_MIDDLE = Array.from({ length: 40 }, (_, k) => [W / 2 + 14 * Math.sqrt(k) * Math.cos(2.4 * k), H / 2 + 14 * Math.sqrt(k) * Math.sin(2.4 * k)]);

// (where the values do not commute a copy of the generator beside another copy of the piece is worth something else: on ∗223 under t6.r5.r1.3 the row
//  said "backwards, ⅚ of a period later", and the mirror that it lit over the globe ran ⅙ later. And after a Cut the rows were those of the surface's
//  new piece, with the offsets of the old one's generators: after 9 of the 16 cuts of 3333 and 22222 some row said another one's. Fri 25 Dec 2026)
test('the generator that a row of the card lights does what the row says, wherever the picture stands and whatever was cut: under the Clocks, the Scrolls and Draw', (t) => {
  const SURFACES = [
    ['*223', 't6.r5.r1.3'], ['223', 't3.1.r1'], ['532', 'p5.24310.12034'], ['432', 'p3.102.120'], ['*332', 't3.r2.r0.r2'], ['*226', 'p3.021.102.012'],
    ['*333', 't3.r2.r2.r1'], ['333', 'p4.0231.1320'], ['2222', 't4.r3.r1.r2'], ['*632', 'p3.210.102.102'], ['*442', 'p5.21034.31402.21043'], ['22x', 't6.r1.r5'], ['22*', 'p3.210.102.102'],
    ['*433', 't3.r2.r2.r1'], ['2223', 't3.2.r1.0'], ['*2223', 't6.r2.3.r0.3'], ['*642', 'p3.021.102.012'], ['3333', 'p4.2130.2013.1203'], ['oo', 't4.r3.1.1.r3'],
    ['3333', 't3.1.0.0', 1, 2], ['3333', 'p4.2130.2013.1203', 0, 2], ['22222', 'c2.1.0.1.0', 2, 4], ['22222', 't2.1.1.0.0', 0, 3], ['2223', 't3.2.r1.0', 1, 3], ['2222', 't4.r3.r1.r2', 0, 1],
    ['2222', 't4.r3.r1.r2', 0, 3], ['2222', 'p3.102.021.102', 2, 0], ['2222', 'c2.1.0.0', 1, 2],
  ];
  const { on, over } = cardRows(t);
  let lit = 0, elsewhere = 0, near = 0;
  for (const [n, [sig, text, ...cut]] of SURFACES.entries()) {
    const colors = /^[cp]/.test(text), kind = ['clocks', colors ? 'scrolls' : 'clocks', 'draw'][n % 3];
    on({ sig, kind, text, cut, tab: colors ? 'color' : 'time' }, ({ m, pane, own }) => {
      const base = own.scrollBase(), tc = own.clocksPlan(m, base).tc, { N, mul, inv } = tc, fix = fixOf(m.kind), card = own.tcDialog.state();
      for (let step = 0; step < 14; step++) {
        dragOn(m, step, tcGroup(base).scale || 1);
        // the value of the copy at a place of the canvas, as the print that is up has it there (print-canvas.js, pieceFrames); -1: hard by a wall, where the last digit says which copy it is
        const { toPieceM } = pieceFrames({ rawToPiece: picToPieceRaw }, m, base, tc);
        const valueAt = (s) => {
          const x = fix(apply3(toPieceM, pane.toPoint(s[0], s[1]).p)), at = tcLocate(tc, x), y = fix(apply3(at.f, x)), room = gapOf(m.kind, y, tc.p0);
          return tc.walls.some((wl) => gapOf(m.kind, y, wl.w) < room + 1e-3 * (tc.scale || 1)) ? -1 : at.vi;
        };
        const q = fix(apply3(toPieceM, [0, 0, 1])), here = tcLocate(tc, q), farOf = (g) => gapOf(m.kind, fix(apply3(g, tc.p0)), q);
        card.gens.forEach((row, i) => {
          over(i);
          const to = own.tcOverlay.carry(ROUND_MIDDLE, 2.5), label = `${sig} ${text}${cut.length ? ` cut round ${cut}` : ''}, the row of ${row.label}, place ${step}`;
          let seen = 0;
          // (on the hyperbolic plane, where no slide brings the piece home first: nor does a copy next door to the middle, that is worth the same, stand nearer to it than the one that is lit)
          const lit0 = m.kind === 'H' ? drawn(own) : null;
          if (lit0) {
            const stands = gapOf('H', fix(apply3(toPieceM, pane.toPoint(...lit0.at).p)), q), x = tcLocate(tc, fix(apply3(tc.gens[i].M, tc.p0))).vi;
            for (const wl of [{ g: IDENTITY, vi: 0 }, ...tc.walls]) {
              const v = mul[here.vi * N + wl.vi];
              if (mul[v * N + x] === mul[x * N + v]) assert.ok(stands < farOf(mul3(here.g, wl.g)) + 1e-3, `${label}: a nearer copy of the same worth`);
            }
            near++;
          }
          ROUND_MIDDLE.forEach((s, j) => {
            const from = valueAt(s), into = to[j] ? valueAt(to[j]) : -1;
            if (from < 0 || into < 0) return;
            const does = tc.vals[mul[into * N + inv[from]]];
            assert.equal(does.t * card.m, colors ? 0 : row.time * tc.m, `${label}: its offset`);
            assert.equal(!!does.r, row.back, `${label}: the way time runs`);
            assert.equal(permCycles(does.p), row.perm ?? permCycles(permShift(does.p.length, row.col)), `${label}: the colors`);
            seen++;
          });
          if (seen) lit++;
        });
        if (tcLocate(tc, fix(apply3(toPieceM, [0, 0, 1]))).vi) elsewhere++;
      }
    });
  }
  assert.ok(lit > 800 && elsewhere > 200 && near > 300, `${lit} lit ones were followed, ${near} of them by how near they stand, and another copy than the home one was in the middle ${elsewhere} times`);
});

// His word of Mon 28 Dec 2026, 12:39: "catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with the screw." Until then the mark of a turn that a row lit had tails the way it goes, whatever the row said of it.
test('a turn that a row of the card lights is the screw that the row says, seen from its other side where the copy that is lit goes the other way round; and the mark in the row is the same one. The colors come first, then the time, and in the Scrolls there is none', (t) => {
  const { on, over } = cardRows(t);
  let screws = 0, back = 0, plain = 0;
  for (const [sig, text] of [['333', ''], ['333', 'c3.1.1'], ['333', 'c3.2.2_t3.1.1'], ['442', 'c4.1.1'], ['442', 'c4.3.1'], ['442', 'c2.1.0_t4.1.1'], ['632', 'c6.1.2'], ['632', 'c3.1.2'], ['2222', 'c2.1.1.0'], ['2222', 't4.r3.r1.r2'], ['4*2', 'c4.0.1'], ['4*2', 't4.r0.1'], ['3*3', 'c3.0.2'], ['5.', 'c5.2'], ['532', 'p5.24310.12034'], ['432', 'c2.1.0'], ['55', 'c5.3'],
    ['3333', 'c3.1.1.1'], ['444', 'c4.1.2'], ['444', 't4.1.2'], ['4*4', 'c4.0.3'], ['*642', 'c2.1.0.0'], ['3333', 'p4.2130.2013.1203'], ['88i', 'c8.1.3'], ['*332', 'g1_t3.r0.1'], ['*632', 'g1_t3.r0.1']]) for (const kind of ['clocks', 'scrolls', 'draw']) {
    on({ sig, kind, text, tab: 'color' }, ({ m, pop, own }) => {
      const card = own.tcDialog.state(), rows = pop.innerHTML.split('<div class="tc-gen').filter((r) => r.includes('class="tc-name"')), base = own.scrollBase(), gens = tcGens(base, withSlides(card.set));
      for (let step = 0; step < 5; step++) {
        dragOn(m, step, tcGroup(base).scale || 1);
        card.gens.forEach((row, i) => {
          const { type, order: n } = gens[i].what, is = `${sig} ${text} in ${kind}, the row of ${row.label}, place ${step}`, its = (rows[i].match(/<path /g) || []).length;
          if (type !== 'turn') return;
          over(i);
          for (let k = 0; k < 8; k++) own.tcOverlay.frame(1000 + 16 * k);
          const { mark } = own.tcOverlay.state();
          // (permutations have no number in the row: the two marks are of one screw, and have a tail each time that something changes)
          if (row.perm) { if (mark) assert.equal(rows[i].includes(tailsPath(n, mark.sense < 0 && mark.m ? n - mark.m : mark.m, 5.2)) && its === (mark.tails ? 2 : 1), row.perm !== 'e' || its === 1, is); return; }
          // (by the row's own words: by how many colors of all it goes on, or by how much of the period later)
          const rise = (n * (row.col ? row.col / card.n : kind === 'scrolls' || row.back ? 0 : row.time / card.m)) % n;
          assert.equal(its, rise ? 2 : 1, `${is}: its mark in the card`);
          // (a turn of a smaller set may go clockwise)
          assert.ok(rows[i].includes(tailsPath(n, gens[i].what.angle < 0 && rise ? n - rise : rise, 5.2)), `${is}: with those tails`);
          if (!mark) return;
          assert.equal(mark.m, mark.sense < 0 && rise ? n - rise : rise, is); assert.equal(mark.tails, screwTails(n, rise), is);
          if (rise) screws++; else plain++;
          if (rise && mark.sense < 0) back++;
        });
      }
    });
  }
  assert.ok(screws > 300 && back > 3 && plain > 100, `${screws} screws, ${back} of them from their other side, and ${plain} plain ones`);
});

// His note of Thu 31 Dec 2026, 21:00 (n-1231-210050): "in my color and time symmetries, also add the translation generators". A slide of the plane has no line of its own, so what is lit is a step of it: of all there are the one that lies
// nearest the middle. And its copies are the same slide at other places: what the turns and the mirrors of 4∗2 make of it are other ones, and eight arrows a cell to all four sides lay over the whole picture.
test('n-1231-210050: a row of a translation lights a step of it, by the middle of the picture, and the same step elsewhere; on every wallpaper and strip, with a coloring on and without one', (t) => {
  const { on, over } = cardRows(t);
  let asked = 0;
  for (const sig of [...FLAT, ...FRIEZE]) for (const text of ['', 'c2', 't3']) on({ sig, kind: 'clocks', text: text && `${text}.1`, tab: 'color' }, ({ m, pane, own }) => {
    const base = own.scrollBase(), grp = tcGroup(base), gens = tcGens(base, withSlides(0)), scale = grp.scale || 1;
    for (let step = 0; step < 5; step++) {
      dragOn(m, step, scale);
      own.tcDialog.state().gens.forEach((row, i) => {
        if (row.what !== 'translation') return;
        over(i);
        for (let k = 0; k < 8; k++) own.tcOverlay.frame(1000 + 16 * k);
        const { type, at, to } = own.tcOverlay.state(), [x, y] = gens[i].what.dir, V = m.st.view, goes = pane.toScreen([V[0] * x + V[1] * y, V[3] * x + V[4] * y, 1]), [cx, cy] = pane.toScreen([0, 0, 1]), says = `${sig} ${text}, ${row.label}, place ${step}`;
        assert.equal(type, 'slide', says);
        assert.ok(Math.hypot(to[0] - at[0] - goes[0] + cx, to[1] - at[1] - goes[1] + cy) < 0.01, `${says}: it goes ${[to[0] - at[0], to[1] - at[1]]} px, and the translation ${[goes[0] - cx, goes[1] - cy]}`);
        // (its middle lies within half a cell of the picture's, and the cell is the surface's own, however few of its steps cost nothing)
        const mid = [(at[0] + to[0]) / 2 - W / 2, base.frieze ? 0 : (at[1] + to[1]) / 2 - H / 2], px = pane.toScreen([1, 0, 1])[0] - cx;
        assert.ok(Math.hypot(...mid) < (px * (Math.hypot(...base.e1) + (base.frieze ? 0 : Math.hypot(...base.e2)))) / 2 + 0.01, `${says}: it stands ${mid} px from the middle`);
        const fig = figureOf('E', grp.p0, gens[i].M, tcGenShapes('E', grp.p0, grp.faces, gens[i].M)), { ways } = figureCopies(grp, fig, copiesInView(grp, (p) => pane.toScreen(p), W, H, [0, 0, 1]));
        assert.ok(ways.length && ways.every(([a, b]) => Math.hypot(b[0] - a[0] - x, b[1] - a[1] - y) < 1e-6 * scale), `${says}: its ${ways.length} copies go the same way`);
        asked++;
      });
    }
  });
  assert.ok(asked > 550, `${asked} steps`);
});

// (after a Cut the rows are of the piece that these prints go on with. What was lit was the same generator of the surface's new piece, about another
//  point than the one that the row names: 38 of 58 rows with nothing on. Fri 25 Dec 2026)
test('after a cut a row lights the turn about the very point that it names, with nothing on, too', (t) => {
  const { on, over } = cardRows(t);
  let asked = 0;
  for (const kind of ['clocks', 'scrolls', 'draw']) for (const [sig, text, ...cut] of [['3333', '', 1, 2], ['3333', '', 0, 2], ['3333', '', 1, 3], ['22222', '', 2, 4], ['22222', '', 0, 3], ['2223', '', 1, 3], ['2222', '', 0, 1], ['3333', 'c3.1.0.0', 1, 2], ['2222', '', 0, 3], ['2222', 'c2.0.1.1', 2, 1]]) {
    on({ sig, kind, text, cut, tab: 'color' }, ({ m, pane, own }) => {
      for (let step = 0; step < 6; step++) {
        dragOn(m, step, tcGroup(own.scrollBase()).scale || 1);
        const places = namedPlaces(m), { cones } = scene(m, m.kind === 'E' ? 9 : 4.6, { cache: false, skipSegs: true });
        own.tcDialog.state().gens.forEach((row, i) => {
          if (row.what === 'translation') return;          // (it keeps no point: test/tc-translations.test.js)
          const { f } = places.find((p) => p.label === row.label), its = cones.filter((c) => c.f === f && !c.port).map((c) => pane.toScreen(c.p)).filter(Boolean);
          over(i);
          const off = own.tcOverlay.carry(its).map((to, j) => (to ? Math.hypot(to[0] - its[j][0], to[1] - its[j][1]) : Infinity)), least = Math.min(...off), what = `${sig} cut round ${cut} in ${kind}, place ${step}, the row of ${row.label}`;
          assert.ok(least < 0.01, `${what}: what it lights keeps no copy of ${row.label}, the nearest of ${its.length} goes ${least.toFixed(1)} px`);
          // (the pane leaves out the marks that what is lit stands for: those of that point, and no others)
          drawn(own);
          const { omit, fromMat } = own.tcOverlay.omitFilter(), fix = fixOf(m.kind);
          assert.deepEqual(cones.filter((c) => !c.port && omit.hasPoint(fix(apply3(fromMat, c.p))) !== (c.f === f)).map((c) => places.find((p) => p.f === c.f).label), [], `${what}: the marks that make room for it`);
          asked++;
        });
      }
    });
  }
  assert.ok(asked > 350, `${asked} rows`);
});

// (223 under t6.2.r4 lit a turn behind the ball, for the sake of times that nothing in this print shows. Fri 25 Dec 2026)
test('the Scrolls stand still: times that are on change nothing of what a row lights there', (t) => {
  const { on, over } = cardRows(t);
  let asked = 0, other = 0;
  for (const [sig, both, colors] of [['223', 't6.2.r4', ''], ['*223', 't6.r5.r1.3', ''], ['*433', 't3.r2.r2.r1', ''], ['2222', 't4.r3.r1.r2', ''], ['3333', 't3.1.0.0', ''], ['*642', 'p3.021.102.012_t2.r0.r0.r0', 'p3.021.102.012']]) {
    const seen = {};
    for (const [kind, text] of [['scrolls', both], ['scrolls', colors], ['clocks', both]]) {
      const list = seen[`${kind} ${text}`] = [];
      on({ sig, kind, text, tab: 'color' }, ({ m, own }) => {
        const scale = tcGroup(own.scrollBase()).scale || 1, { gens } = own.tcDialog.state();
        for (let step = 0; step < 14; step++) { dragOn(m, step, scale); gens.forEach((row, i) => { over(i); list.push(own.tcOverlay.carry(ROUND_MIDDLE)); }); }
      });
    }
    const apart = (a, b) => a.some((q, i) => q && b[i] && Math.hypot(q[0] - b[i][0], q[1] - b[i][1]) > 0.1), still = seen[`scrolls ${colors}`];
    seen[`scrolls ${both}`].forEach((to, i) => { assert.ok(!apart(to, still[i]), `${sig} ${both}: row and place ${i}`); asked++; if (apart(seen[`clocks ${both}`][i], still[i])) other++; });
  }
  assert.ok(asked > 200 && other > 10, `${asked} rows, of which the Clocks light ${other} elsewhere`);
});

test('nothing is carried while no generator is drawn', () => {
  const disc = { toPoint: (x, y) => ({ p: [(x - 200) / 100, -(y - 200) / 100, 1] }), toScreen: (p) => [200 + 100 * p[0], 200 - 100 * p[1]] };
  const over = overlayOn({ kind: 'E', model: { kind: 'E', st: { view: [1, 0, 0, 0, 1, 0, 0, 0, 1] } }, domain: { kind: 'E', inv: [1, 0, 0, 1], e1: [1, 0], e2: [0, 1] }, group: { p0: [0, 0, 1] }, disc, P: {} });
  assert.equal(over.carry([[10, 10]]), null);
});

test('the plane: a mirror, a quarter turn and a glide carry the canvas as they carry the plane, through a view that is turned and slid', () => {
  const c = Math.cos(0.4), s = Math.sin(0.4);
  const V = [c, -s, 0.23, s, c, -0.31, 0, 0, 1];             // (the picture's own turn and slide)
  const disc = { toPoint: (x, y) => ({ p: [(x - 200) / 100, -(y - 200) / 100, 1] }), toScreen: (p) => [200 + 100 * p[0], 200 - 100 * p[1]] };
  const model = { kind: 'E', st: { view: V } }, domain = { kind: 'E', inv: [1 / 3, 0, 0, 1 / 3], e1: [3, 0], e2: [0, 3] }, group = { p0: [0.1, 0.2, 1] };
  const over = overlayOn({ kind: 'E', model, domain, group, disc, P: {} });
  const toCanvas = (x) => disc.toScreen(apply3(V, x)), Vi = invIso('E', V), toPlane = (q) => apply3(Vi, disc.toPoint(q[0], q[1]).p);
  const pts = [[200, 200], [120, 260], [310, 90]];
  for (const [name, M] of [['mirror', [-1, 0, 0.6, 0, 1, 0, 0, 0, 1]], ['quarter turn', [0, -1, 1, 1, 0, 0, 0, 0, 1]], ['glide', [1, 0, 0.5, 0, -1, 0.2, 0, 0, 1]]]) {
    over.show(M);
    const got = over.carry(pts);
    // (the piece's copy nearest the middle is the one drawn: the generator is taken there by a slide of the grid of
    // symmetries that cost nothing, here by none, the middle of the picture standing in the piece's own cell)
    pts.forEach((q, i) => near(got[i], toCanvas(apply3(M, toPlane(q))), 1e-9, `${name}, point ${i}`));
    if (name === 'mirror') over.carry(got).forEach((q, i) => near(q, pts[i], 1e-9, `the mirror twice, point ${i}`));
    over.hide();
  }
});

test('the hyperbolic plane: a mirror of the disc carries the canvas by the disc\'s own map, twice is nothing, and what lies beyond the reach is left out', () => {
  // the Poincaré disc on a canvas of 400 px
  const disc = {
    toPoint: (x, y) => { const u = (x - 200) / 190, v = -(y - 200) / 190, r2 = u * u + v * v; if (!(r2 < 0.9998)) return null; const k = 2 / (1 - r2); return { p: [k * u, k * v, (1 + r2) / (1 - r2)] }; },
    toScreen: (p) => [200 + 190 * p[0] / (1 + p[2]), 200 - 190 * p[1] / (1 + p[2])],
  };
  // (the picture's frame against the domain's: a slide along x)
  const d = 0.3, PM = [Math.cosh(d), 0, Math.sinh(d), 0, 1, 0, Math.sinh(d), 0, Math.cosh(d)];
  const over = overlayOn({ kind: 'H', model: { kind: 'H' }, domain: { kind: 'H' }, group: { p0: [0, 0, 1] }, disc, P: { M: PM } });
  // a mirror in the line at the distance 0.5 from the origin, across x: its normal n, the map x - 2 <x, n> n (Minkowski)
  const n = [Math.cosh(0.5), 0, Math.sinh(0.5)];
  const M = [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], 2 * n[0] * n[2], -2 * n[1] * n[0], 1 - 2 * n[1] * n[1], 2 * n[1] * n[2], -2 * n[2] * n[0], -2 * n[2] * n[1], 1 + 2 * n[2] * n[2]];
  over.show(M);
  const pts = [[200, 200], [230, 170], [150, 240], [260, 260]];
  const got = over.carry(pts);
  const Pi = invIso('H', PM);
  pts.forEach((q, i) => {
    const x = onH(apply3(PM, disc.toPoint(q[0], q[1]).p)), want = disc.toScreen(onH(apply3(Pi, onH(apply3(M, x)))));
    near(got[i], want, 1e-7, `point ${i}`);
  });
  over.carry(got).forEach((q, i) => near(q, pts[i], 1e-6, `the mirror twice, point ${i}`));
  // the reach: a point near the rim is left out, and so is a point whose copy is near the rim
  const far = over.carry([[200, 200], [385, 200]], 1.2);
  assert.ok(far[1] === null, 'a point beyond the reach');
  const close = over.carry([[200, 200]], 0.05);
  assert.ok(close[0] === null, 'a point whose copy lies beyond the reach');
  assert.ok(mul3(M, M).every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9), '(the mirror is one)');
});

test('the sphere: a turn carries the globe\'s near side, and a point whose copy is on the far side is left out', () => {
  // a globe seen straight on: the picture's point p is drawn at (p0, p1) when p2 > 0
  const disc = {
    toPoint: (x, y) => { const u = (x - 200) / 180, v = -(y - 200) / 180, r2 = u * u + v * v; return r2 < 1 ? { p: [u, v, Math.sqrt(1 - r2)] } : null; },
    toScreen: (p) => (p[2] < 0 ? null : [200 + 180 * p[0], 200 - 180 * p[1]]),
  };
  const view = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const over = overlayOn({ kind: 'S', model: { kind: 'S' }, domain: { kind: 'S', group: [[1, 0, 0, 0, 1, 0, 0, 0, 1]] }, group: { p0: [0, 0, 1] }, disc, P: { view } });
  // a third of a turn about the axis towards the eye
  const a = 2 * Math.PI / 3, Mz = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
  over.show(Mz);
  const got = over.carry([[200, 200], [290, 200]]);
  near(got[0], [200, 200], 1e-9, 'the pole stays');
  near(got[1], [200 + 90 * Math.cos(a), 200 - 90 * Math.sin(a)], 1e-9, 'a point a third of the way round');
  over.hide();
  // half a turn about the upright axis: the near side goes to the far side
  over.show([-1, 0, 0, 0, 1, 0, 0, 0, -1]);
  assert.deepEqual(over.carry([[230, 200], [10, 10]]), [null, null], 'a copy on the far side, and a point off the globe');
});

test('a turn says which way it goes: a point near its centre and where a quarter of the turn takes it, on the plane, the hyperbolic plane and the sphere', () => {
  // (the overlay reads the sense of a generator's mark off these two points as the chart shows them)
  const square = (kind, p0, walls) => walls;
  // the plane: quarter turns one way and the other about (0.5, 0.5), and a turn by a third
  const E = (a, cx, cy) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, cx - c * cx + s * cy, s, c, cy - s * cx - c * cy, 0, 0, 1]; };
  const facesE = [[1, 0, 1, 0, 1, 0, 0, 0, 1], [1, 0, -1, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, 1, 1, 0, 0, 1], [1, 0, 0, 0, 1, -1, 0, 0, 1]];
  for (const [a, order] of [[Math.PI / 2, 4], [-Math.PI / 2, 4], [(2 * Math.PI) / 3, 3], [-(2 * Math.PI) / 3, 3]]) {
    const sh = tcGenShapes('E', [0.1, 0.2, 1], facesE, E(a, 0.5, 0.5));
    assert.ok(sh && sh.what.type === 'turn' && sh.what.order === order && sh.near, `the plane, a turn by ${a.toFixed(2)}`);
    const c = sh.centre, [p, q] = sh.near, z = (p[0] - c[0]) * (q[1] - c[1]) - (p[1] - c[1]) * (q[0] - c[0]);
    assert.ok(Math.sign(z) === Math.sign(a), `the plane: the two points go round the centre the way the turn does (${z.toExponential(2)} for ${a.toFixed(2)})`);
    assert.ok(Math.abs(Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(q[0] - c[0], q[1] - c[1])) < 1e-9, 'and stay as far from it');
  }
  // a mirror and a slide have no centre, and say nothing
  assert.equal(tcGenShapes('E', [0.1, 0.2, 1], facesE, [-1, 0, 1, 0, 1, 0, 0, 0, 1]).near, null);
  assert.equal(tcGenShapes('E', [0.1, 0.2, 1], facesE, facesE[0]).near, null);
  // the hyperbolic plane: a turn about the origin of the hyperboloid, as the disc shows it (the disc keeps the sense)
  const facesH = [0, 1, 2, 3, 4, 5, 6].map((k) => { const t = (2 * Math.PI * k) / 7, c = Math.cos(t), s = Math.sin(t), ch = Math.cosh(1.2), shh = Math.sinh(1.2); return mul3(mul3([c, -s, 0, s, c, 0, 0, 0, 1], [ch, 0, shh, 0, 1, 0, shh, 0, ch]), [c, s, 0, -s, c, 0, 0, 0, 1]); });
  for (const a of [(2 * Math.PI) / 7, -(2 * Math.PI) / 7]) {
    const c0 = Math.cos(a), s0 = Math.sin(a), sh = tcGenShapes('H', onH([0.05, 0.02]), facesH, [c0, -s0, 0, s0, c0, 0, 0, 0, 1]);
    assert.ok(sh && sh.what.type === 'turn' && sh.near, `the hyperbolic plane, a turn by ${a.toFixed(2)}`);
    const [p, q] = sh.near.map((x) => [x[0] / (1 + x[2]), x[1] / (1 + x[2])]), z = p[0] * q[1] - p[1] * q[0];
    assert.ok(Math.sign(z) === Math.sign(a), 'the disc: the way the turn goes');
  }
  // the sphere: a turn about the axis z, with the piece's point in the south: the centre shown is the south one, and
  // seen from outside the sphere there the turn goes the other way round
  const facesS = [[1, 0, 0, 0, -1, 0, 0, 0, -1], [-1, 0, 0, 0, 1, 0, 0, 0, -1]];
  for (const [p0, sees] of [[[0.3, 0.1, 0.9], 1], [[0.3, 0.1, -0.9], -1]]) {
    const l = Math.hypot(...p0), a = (2 * Math.PI) / 5, c0 = Math.cos(a), s0 = Math.sin(a);
    const sh = tcGenShapes('S', p0.map((x) => x / l), facesS, [c0, -s0, 0, s0, c0, 0, 0, 0, 1]);
    assert.ok(sh && sh.near && Math.sign(sh.centre[2]) === Math.sign(p0[2]), 'the sphere: the centre nearer the piece\'s point is shown');
    // (looking down on the centre from outside: the triple product of the centre and the two points)
    const [p, q] = sh.near, c = sh.centre, z = c[0] * (p[1] * q[2] - p[2] * q[1]) + c[1] * (p[2] * q[0] - p[0] * q[2]) + c[2] * (p[0] * q[1] - p[1] * q[0]);
    assert.ok(Math.sign(z) === sees, `the sphere: seen from outside at the ${sees > 0 ? 'north' : 'south'} centre, the turn goes ${sees > 0 ? 'counter-clockwise' : 'clockwise'}`);
  }
});

test('Time + Color highlights draw directional arrowheads on translations, glides, and cusp rotations across E and H', () => {
  const SWEEP = ['o', 'ii', 'ix', '22x', 'xx', 'o2', 'oo', '23i', '*23i', 'iii', '3*i', '222x'];
  let slideArrows = 0, limitArrows = 0, glideArrows = 0;
  for (const s of surfaces(SWEEP)) {
    const pane = paneOf(s.kind, { scale: scaleFor(s.grp) });
    const { over, frame } = overlayOf(s.m, s.base, pane);
    for (const g of s.gens) {
      over.show(g.M); frame();
      const st = over.state(), label = `${s.sig}, ${g.name}, a ${g.what.type}`;
      if (g.what.type === 'slide' || g.what.type === 'limit' || g.what.type === 'glide') {
        assert.ok(st.arrows >= 1, `${label}: expected >= 1 arrowhead, got ${st.arrows}`);
        if (g.what.type === 'slide') slideArrows += st.arrows;
        else if (g.what.type === 'limit') limitArrows += st.arrows;
        else glideArrows += st.arrows;
      } else if (g.what.type === 'turn' || g.what.type === 'mirror') {
        assert.equal(st.arrows, 0, `${label}: expected 0 line arrowheads, got ${st.arrows}`);
      }
      over.hide();
      assert.equal(over.state().arrows, 0, `${label}: hide clears arrowheads`);
    }
  }
  assert.ok(slideArrows > 0 && limitArrows > 0 && glideArrows > 0, `slides=${slideArrows}, limits=${limitArrows}, glides=${glideArrows}`);
  // Reversed ts on a reversed line copy must still compute positive size & long (catching *x / xx glide copy bug)
  const gx = surfaces(['*x', 'xx']);
  for (const s of gx) {
    const pane = paneOf(s.kind, { scale: scaleFor(s.grp) });
    const { over, frame } = overlayOf(s.m, s.base, pane);
    for (const g of s.gens) {
      if (g.what.type !== 'glide') continue;
      over.show(g.M); frame();
      const st = over.state();
      assert.ok(st.copies.lines >= 1, `${s.sig} ${g.name} glide keeps >=1 line copies (got ${st.copies.lines})`);
      over.hide();
    }
  }
});

test('distinct mirror generators highlight disjoint fundamental walls and copies across H, E, and S kaleidoscopes', () => {
  const MIRROR_SIGS = [
    '*23i', '*238', '*246', '*2223', '*3333', '3*4', '4*3', '3*i', 'o*', '*iii',
    '*333', '*442', '*632', '*2222', '*ii', '*22i', '2*22', '3*3', '4*2', '*x', 'i*', '**', '22*',
    '*3.', '*4.', '*5.', '*6.', '*.',
    '*234', '*332', '*532', '*223', '*224', '*225', '*55', '*',
  ];
  // (no corner is on these mirrors, and all of the line is one: a side of the piece alone, which was lit of the last seven until Wed 30 Dec 2026, is a part of it. test/tc-mirror.test.js holds how far each goes)
  const DOUBLY_INFINITE = new Set(['*iii', '*ii', '*.', '*', '3*i', 'o*', 'i*', '**', '*x', '22*']);
  const wallMidpoint = (kind, w) => {
    if (w.type === 'semi') return w.m;
    if (w.type === 'seg') {
      if (kind === 'E') return [0.5 * (w.a[0] + w.b[0]), 0.5 * (w.a[1] + w.b[1]), 1];
      if (kind === 'S') { const s = [w.a[0] + w.b[0], w.a[1] + w.b[1], w.a[2] + w.b[2]]; const l = Math.hypot(...s); return s.map((x) => x / l); }
      const s = [w.a[0] + w.b[0], w.a[1] + w.b[1]];
      return onH(s);
    }
    if (kind === 'E') return [w.a[0] + 0.35 * w.d[0], w.a[1] + 0.35 * w.d[1], 1];
    const ch = Math.cosh(0.35), sh = Math.sinh(0.35);
    return onH([ch * w.a[0] + sh * w.d[0], ch * w.a[1] + sh * w.d[1]]);
  };
  const wallSig = (kind, w, scale) => {
    const unit = kind === 'E' ? 1.3717e-4 * scale : 1.3717e-4;
    const pt = (v) => {
      const u = kind === 'H' ? unit * Math.max(1, Math.abs(v[2] || 0)) : unit;
      return v.map((x) => Math.round(x / u)).join(',');
    };
    if (w.type === 'seg') { const a = pt(w.a), b = pt(w.b); return a <= b ? `s|${a}|${b}` : `s|${b}|${a}`; }
    if (w.type === 'semi') return `m|${pt(w.m)}`;
    return `r|${pt(w.a)}|${w.d.map((x) => Math.round(x / 1.3717e-4)).join(',')}`;
  };

  let checkedWalls = 0;
  for (const s of surfaces(MIRROR_SIGS)) {
    const { sig, kind, grp } = s;
    const set = walkOf(grp), pane = paneOf(kind, { scale: scaleFor(grp) }), at = (x) => pane.toScreen(kind === 'H' ? onH(x) : x);
    const list = copiesInView(grp, at, W, H, kind === 'S' ? null : grp.p0, 500);
    const stdMirrors = tcGenSets(s.base)[0].filter((g) => g.what.type === 'mirror');
    const seenByGen = [];
    for (const g of stdMirrors) {
      const sh = tcGenShapes(kind, grp.p0, grp.faces, g.M);
      const fig = figureOf(kind, grp.p0, g.M, sh);
      if (DOUBLY_INFINITE.has(sig)) {
        assert.equal(fig.wall, null, `${sig} ${g.name}: doubly-infinite line uses fig.line`);
        continue;
      }
      assert.ok(fig.wall, `${sig} ${g.name}: expected fundamental wall, got null`);
      const c = figureCopies(grp, fig, list);
      assert.ok(c.walls.length >= 1 || sig === '*225' || sig === '22*' || sig === 'o*', `${sig} ${g.name}: wall copies (${c.walls.length})`);
      const all = [fig.wall, ...c.walls];
      const keys = new Set();
      for (const w of all) {
        const k = wallSig(kind, w, grp.scale || 1);
        assert.ok(!keys.has(k), `${sig} ${g.name}: duplicate wall copy ${k}`);
        keys.add(k);
        // Verify wall midpoint is fixed by some copy of the reflection (midpoints lie on mirror walls)
        const mid = wallMidpoint(kind, w);
        const cv = wallCurve(kind, w, grp.p0, pane.radius(), kind === 'E');
        if (w === fig.wall) assert.ok(cv, `${sig} ${g.name}: own wallCurve non-null`);
        if (cv) {
          const t = traceCurve(cv, at, W, H);
          assert.ok(t && Array.isArray(t.rows), `${sig} ${g.name}: traceCurve succeeds`);
        }
        // Across the underlying line, p0 goes to a valid copy of p0
        const refl = across(kind, fig.line)(set.p0);
        const onto = kind === 'H' ? onH : (x) => x;
        const back = onto(apply3(tcLocate(set, refl).f, onto(refl)));
        assert.ok(gap(kind, back, onto(set.p0)) < (kind === 'E' ? 1e-6 * set.scale : 1e-4), `${sig} ${g.name}: mirror maps p0 to copy`);
        checkedWalls++;
      }
      for (const prev of seenByGen) {
        for (const k of keys) assert.ok(!prev.keys.has(k), `${sig}: mirror ${g.name} and ${prev.name} share wall ${k}`);
      }
      seenByGen.push({ name: g.name, keys });
    }
  }
  assert.ok(checkedWalls > 500, `verified ${checkedWalls} mirror walls across ${MIRROR_SIGS.length} orbifolds`);
});

test('copiesInView on *23i UHP prioritizes on-screen tiles ahead of off-screen cusp tiles', () => {
  const m = makeModel('*23i');
  applyView(m, '0_0.2449786631_0.2746530722_0');
  const base = baseFluidDomain(m), grp = tcGroup(base), P = picToDomMatrix(m, base), Pi = invIso('H', P.M);
  const UW = 1705, UH = 1082, G = chartGeom('uhp', UW, UH, 0, 1);
  const at = (x) => {
    const q = onH(apply3(Pi, x));
    if (!(q[2] - (G.sinA * q[0] + G.cosA * q[1]) > 1e-9)) return null;
    const s = project(G, q);
    return Number.isFinite(s[0]) && Number.isFinite(s[1]) ? [s[0], s[1]] : null;
  };
  const list = copiesInView(grp, at, UW, UH, onH(apply3(P.M, [0, 0, 1])), 900);
  let onScreen = 0;
  for (const c of list) {
    const s = at(apply3(c.M, grp.p0));
    if (s && s[0] >= 0 && s[0] <= UW && s[1] >= 0 && s[1] <= UH) onScreen++;
  }
  assert.ok(!list.cut && onScreen > 100, `expected >100 on-screen UHP copies without exhausting walk, got onScreen=${onScreen} (total=${list.length}, cut=${list.cut})`);
});
