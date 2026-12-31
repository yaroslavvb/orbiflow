// lit-marks.test.js — a generator that is lit from Time + Color, or from Play's list, leaves nothing of its kind bare: of a turn every point of its kind has its mark, in the yellow, wherever the picture has a mark there at all; and of a mirror every line of its kind, and no other.
//
// His words of Sat 12 Dec 2026, 21:50: "I also want to highlight all the copies of the generators"; of Sun 13 Dec, 11:01: "it should … omit the drawing of the original generator … So it should replace the generator while drawing. I don't want to draw both of them in the same position."
// So the pattern left every point of that kind out, and the overlay (tc-over.js) drew the copies that stand far enough apart to be told apart, nine hundred at the most. Until Tue 29 Dec 2026 the others had no mark at all: with the seven of ∗237 lit, 175 of its 176 points in the picture,
// and with one mirror of ∗632 lit the two others were gone as well wherever they lie on the same lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGenOmit, filterMarksForOmit } from '../src/gen-omit.js';
import { discCell, flatCell, packMarks } from '../src/domain-cell.js';
import { MARK_FAMS, flatMarksOf } from '../src/flat-marks.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { LIT_INK, LIT_MIRROR, LIT_RIM, MARK_FADE_HI, isBend, isPort, markMost, markRimInk, mirrorInk, mirrorPen } from '../src/marks.js';
import { apply3, fixOf, gapOf, invIso, mul3 } from '../src/tc-group.js';
import { ownWalls, tcGenSets, tcGroup } from '../src/tc-kernel.js';
import { createTcOverlay, tcGenShapes } from '../src/tc-over.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { copiesInView, figureCopies, figureOf } from '../src/tc-copies.js';
import { CUBE_FACES, drawFaceMark } from '../src/sphere-cube-faces.js';
import { step as pointAlong } from '../src/draw-geom.js';
import { I3, turnAbout } from '../src/hyp.js';
import { parseCssColor } from '../src/chain-gl-geom.js';
import { CARDS } from '../src/cards-data.js';
import { defaultRiemannView } from '../src/euclid-chart.js';
import { chartPane, chartsOf } from './support/chart-pane.js';
import { litCanvas } from './support/lit-canvas.js';
import { DARK, VIEW, draw, pane, strands, surface } from './support/pane-2d.js';

const W = 1376, H = 894, YELLOW = parseCssColor(LIT_INK).slice(0, 3);
const mid = (row) => [0, 1].map((i) => (Math.min(...row.map((q) => q[i])) + Math.max(...row.map((q) => q[i]))) / 2), wide = (row) => Math.max(...row.map((q) => q[0])) - Math.min(...row.map((q) => q[0]));
/** What a picture has in an ink, each as its place and its size, in order. */
const inInk = (got, ink) => [...got.fills, ...got.strokes].filter((f) => f.ink === ink).map((f) => [...mid(f.row), wide(f.row)].map((v) => v.toFixed(2)).join()).sort();
/** The surface `sig` as the page has it, with the generators of its group. from: the matrix that takes a place of its picture to the frame that they are told in; home: one of its scene `sc` (a ball's is told in that frame, and turned for the picture). */
function lightable(sig, far) {
  const S = surface(sig, far), d = baseFluidDomain(S.m), grp = tcGroup(d), P = picToDomMatrix(S.m, d), { kind } = S.m;
  const from = kind === 'H' ? (d.mid ? mul3(d.midInv, P.M) : P.M) : kind === 'E' ? invIso('E', S.m.st.view) : invIso('S', VIEW);
  return { ...S, d, grp, from, home: kind === 'S' ? I3 : from, gens: tcGenSets(d).flat() };
}
const lit = (S, g, fig = null) => ({ omit: createGenOmit(S.m.kind, S.grp, g.M, fig?.wall, fig?.ways), fromMat: S.from });
/** The turn by the angle a about the point p of the model. */
function about(kind, p, a) {
  if (kind === 'H') return turnAbout(p, a);
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c, [x, y, z] = p;
  if (kind === 'E') return [c, -s, k * x + s * y, s, c, k * y - s * x, 0, 0, 1];
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k];
}
/** The turns of the surface S: one about a point of each kind that it has, a corner of its mirrors among them, as Play's list has them: the nearest to its own piece. */
function turnsOf(S) {
  const seen = new Set(), far = (c) => gapOf(S.m.kind, apply3(S.home, c.p), S.grp.p0);
  return [...S.sc.cones].sort((a, b) => far(a) - far(b)).filter((c) => { const n = S.orders[c.f]; if (isPort(c) || isBend(c, S.orders) || !(n > 1) || seen.has(c.f)) return false; seen.add(c.f); return true; })
    .map((c) => ({ name: `the ${S.orders[c.f]} of feature ${c.f}`, M: about(S.m.kind, apply3(S.home, c.p), (2 * Math.PI) / S.orders[c.f]) }));
}

const SURFACES = ['*642', '237', '*237', '23i', '2223', '3*4', '632', '*632', '442', '2222', '4*2', '3*3', '22i', '2*i', '5.', '532', '*532', '332', '225', '5x', '3*2'];
test('a turn that is lit has every mark of its kind in yellow, each where it stands and as large as it is there, and all others are as they were: the 2D canvas, in every chart of every geometry', (t) => {
  const P = pane(t, W, H); let pictures = 0, points = 0;
  for (const sig of SURFACES) {
    const S = lightable(sig, 5);
    for (const chart of chartsOf(S.m)) {
      const all = inInk(draw(P, S, chart), DARK.ink), said = `${sig}, ${chart}`; if (!all.length) continue;
      let seen = 0;
      for (const g of turnsOf(S)) {
        const got = draw(P, S, chart, { omitGen: lit(S, g) }), yellow = inInk(got, LIT_INK), rest = inInk(got, DARK.ink);
        assert.deepEqual([...yellow, ...rest].sort(), all, `${said}, ${g.name}: of ${all.length} marks ${yellow.length} are lit and ${rest.length} are not`);
        assert.equal(got.fills.filter((f) => f.ink === LIT_RIM).length + got.strokes.filter((f) => f.ink === LIT_RIM).length, yellow.length, `${said}, ${g.name}: the line round each`);
        seen += yellow.length; pictures++;
      }
      assert.ok(seen > 0, `${said}: no turn lights a point`); points += seen;
    }
  }
  assert.ok(pictures > 200 && points > 6000, `${points} yellow marks in ${pictures} pictures`);
});

// (Play's list tells a turn at whichever point of its kind lies nearest the middle of the picture, play-way-matrix.js. The matcher looked two steps from there for the piece's own, and on ∗237 it lies up to seven off: with the 2 of ∗237 under the mouse no point but the generator's
//  own was yellow, where the page before had laid its copies over the plain ones. Found by a reader, Tue 29 Dec 2026)
test('a turn may be told at any point of its kind, as Play\'s list tells it: every point of that kind is lit, and no other, on every surface of the gallery', () => {
  let turns = 0, surfaces = 0;
  for (const sig of new Set([...Object.values(CARDS).map((c) => c.ascii || c.sig), '*238', '*245', '*337', '*2345', '2*33', '4*3'])) {
    let S; try { S = lightable(sig, 4); } catch { continue; }
    const { kind } = S.m; if (kind === 'B' || kind === 'S') continue;
    const near = (c) => (kind === 'H' ? c.p[2] : Math.hypot(c.p[0], c.p[1])), points = S.sc.cones.filter((c) => !isPort(c) && !isBend(c, S.orders) && S.orders[c.f] > 1 && S.orders[c.f] < Infinity).sort((a, b) => near(a) - near(b)); if (points.length) surfaces++;
    for (const f of new Set(points.map((c) => c.f))) for (const c of points.filter((x) => x.f === f).slice(0, 14)) {
      const { cones } = filterMarksForOmit(createGenOmit(kind, S.grp, about(kind, fixOf(kind)(apply3(S.home, c.p)), (2 * Math.PI) / S.orders[f])), S.home, { cones: S.sc.cones }), lit = new Set(cones.filter((x) => x.lit).map((x) => x.f));
      assert.deepEqual([...lit], [f], `${sig}: the ${S.orders[f]} of feature ${f}, told at a point ${near(c).toFixed(2)} from the middle, lights the features ${[...lit]}`); turns++;
    }
  }
  assert.ok(turns > 3000 && surfaces > 90, `${turns} turns on ${surfaces} surfaces`);
});

test('and so by the card: its strands, and the one cell that the folding painter reads all of a picture from, at rest and in motion', () => {
  let n = 0;
  for (const [sigs, chart] of [[['*642', '237', '*237', '2223', '3*4'], 'disc'], [['632', '*442', '2222'], 'plane']]) for (const sig of sigs) {
    const S = lightable(sig, 4), G = { ...(S.m.kind === 'H' ? chartPane(S.m, chart, { W, H }).hypGeom() : { ...chartPane(S.m, chart, { W, H }).euclidGeom(), scaleE: 150 }) }, place = (r) => r.slice(0, 4).concat(r.slice(12)).join();
    const plain = strands(S, G, W, H, { cones: S.sc.cones }).marks;
    for (const g of turnsOf(S)) {
      const omitGen = lit(S, g), cones = filterMarksForOmit(omitGen.omit, S.from, { cones: S.sc.cones }).cones, marks = strands(S, G, W, H, { cones }).marks, said = `${sig}, ${g.name}`;
      assert.deepEqual(marks.map(place), plain.map(place), `${said}: every mark stands as it stood`);
      const inks = marks.map((r, i) => (i % 2 ? r.slice(4, 7) : r.slice(8, 12)).map((v) => +v.toFixed(3)).join()), yellow = inks.filter((k, i) => i % 2 && k === YELLOW.map((v) => +v.toFixed(3)).join()).length, own = strands(S, G, W, H, { cones: cones.filter((c) => c.lit) }).marks.length / 2;
      assert.ok(own > 0 && yellow === own, `${said}: ${yellow} of ${own} are yellow`); n += own;
      // (the cell: the same points once more, each with its mark, and those of that kind lit)
      const opts = { model: S.m, kind: S.m.kind, W, H, zoom: 1, dpr: 1, chart, Rpx: G.Rpx, scaleE: 150, collar: [], colors: Array(S.n).fill('#ffffff'), orders: S.orders, markUnit: S.unit, theta: S.feats.map(() => 0), ...DARK };
      const cell = (o) => (S.m.kind === 'H' ? discCell(o, S.d, 1024, false, 1) : flatCell(o, S.d, 512, false)), bare = cell(opts), its = cell({ ...opts, omitGen });
      assert.equal(its.cones.length, bare.cones.length, `${said}: the cell has all of its points`); assert.ok(its.drawCones && its.cones.some((c) => c.lit) && its.cones.some((c) => !c.lit), said);
    }
  }
  assert.ok(n > 1200, `${n} marks`);
});

test('the shader of the flat round charts is told which points are lit, and has their two inks', () => {
  for (const sig of ['632', '*632', '442', '4*2', '3*3', '2222']) {
    const S = lightable(sig, 4), G = chartPane(S.m, 'riemann', { W, H }).euclidGeom(), told = (marks) => packMarks(marks, G, { cssScale: 78, over: true, dark: true, ink: DARK.ink, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] });
    const all = flatMarksOf(S.m, S.d), plain = told(all);
    for (const g of turnsOf(S)) {
      const less = flatMarksOf(S.m, S.d, { omit: lit(S, g).omit }), P = told(less), far = (T, i) => Math.hypot(T.to[2 * i], T.to[2 * i + 1]);
      assert.deepEqual(less.points.map(({ lit: _, ...p }) => p), all.points, `${sig}, ${g.name}: every point is there`);
      for (let i = 0; i < P.points; i++) assert.ok(Math.abs(far(P, i) - (less.points[i].lit ? 2 : 1)) < 1e-6 && Math.abs(far(plain, i) - 1) < 1e-6, `${sig}: the ${i}th`);
      assert.ok(less.points.some((p) => p.lit) && less.points.some((p) => !p.lit), sig);
      const [mark, line, yellow, dark] = [3, 4, 5, 6].map((i) => Array.from(P.inks.slice(4 * i, 4 * i + 4)));
      assert.ok(yellow[0] > 0.6 && yellow[2] < 0.1 && mark[2] > 0.5 && Math.abs(yellow[3] - mark[3]) < 1e-6 && dark[0] < 0.01 && dark[3] > 0.5 && line[0] < 0.01, `${[mark, yellow, line, dark].map((c) => c.map((v) => v.toFixed(2)))}`);
    }
  }
});

test('on the six faces that a turning ball is drawn from a lit mark is yellow, and so is the badge of a high order', () => {
  const face = CUBE_FACES.find((f) => f.F[2] === 1), at = { f: 0, p: [0.36, 0.48, 0.8], T: null };
  for (const ord of [2, 3, 5, 0, 30]) for (const isLit of [false, true]) {
    const inks = [], o = {}, ctx = new Proxy(o, { get: (s, k) => (k === 'fill' ? () => inks.push(s.fillStyle) : k === 'stroke' ? () => inks.push(s.strokeStyle) : k in s ? s[k] : () => {}), set: (s, k, v) => { s[k] = v; return true; } });
    drawFaceMark(ctx, { ...at, ...(isLit && { lit: true }) }, ord, 0.03, '#e8e8ee', '#000000', face, 1024, { rim: { ink: markRimInk(true), by: 0.1 }, colors: ['#aa0000'] });
    assert.deepEqual([inks.includes(LIT_INK), inks.includes(LIT_RIM)], [isLit, isLit && ord < 10], `order ${ord}, ${isLit}: ${inks}`);
    assert.equal(inks.includes('#e8e8ee') || inks.includes('#aa0000'), !isLit, `order ${ord}, ${isLit}: ${inks}`);
  }
});

test('where the pattern has the marks of the copies the overlay lays those alone that have tails, by the colors, and as strong as the pattern\'s; with the marks off all of them, as before; and it counts the same either way', () => {
  globalThis.window = { devicePixelRatio: 1 };
  let bare = 0, tailed = 0;
  for (const [sig, colors] of [['442', 'c4.1.1'], ['333', 'c3.1.1'], ['2222', 'c2.1.1.1'], ['*642', ''], ['237', ''], ['3333', 'c3.1.1.1'], ['532', ''], ['*532', ''], ['332', 'c3.1.2']]) {
    const S = lightable(sig, 4), Pn = chartPane(S.m, chartsOf(S.m)[0], { W, H });
    tcClear(); if (colors) tcSet({ ...tcParse(colors), sig: tcSigOf(S.m) });
    const tc = colors ? tcPlanOn(S.m, S.d)?.tc : null; tcClear(); assert.equal(!!tc, !!colors, `${sig} takes ${colors}`);
    for (const g of turnsOf(S)) {
      const [alone, inPane] = [false, true].map((hasMarks) => {
        const canvas = litCanvas(); let slack = null;
        const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => S.m, getDomain: () => S.d, getGroup: () => S.grp, getDisc: () => Pn, picToDom: picToDomMatrix, defer: (f) => { slack = f; }, hasMarks: () => hasMarks, planNow: () => tc });
        over.show(g.M); while (slack) { const f = slack; slack = null; if (f() === true) slack = f; } over.frame(1000, null, true);
        const yellow = canvas.ops.filter((o) => !o.line && o.rgb[0] > 0.9 && o.rgb[2] < 0.5);
        return { ...over.state(), yellow: yellow.length, strong: Math.max(0, ...yellow.map((o) => o.a).filter((v) => v < 0.99)) };
      }), said = `${sig}, ${g.name}`, { marks } = alone.copies, own = 1 + alone.mark.tails, each = alone.yellow === own * (1 + marks);
      assert.deepEqual(alone.copies, inPane.copies, said); if (!marks) continue;
      if (!colors) { bare += marks; assert.ok(each && inPane.yellow === own, `${said}: ${alone.yellow} by itself, ${inPane.yellow} over the marks, of ${marks} copies`); continue; }
      // (a copy of a turn that changes no color has no tails, and the others have all that the generator itself has)
      assert.ok(inPane.yellow <= alone.yellow && (!alone.mark.tails || inPane.yellow > own), `${said}: ${inPane.yellow} of ${alone.yellow}`);
      if (!alone.mark.tails) continue;
      tailed += marks; assert.ok(Math.abs(alone.strong - 0.62) < 0.13 && inPane.strong > 0.84, `${said}: ${inPane.strong} strong over the marks, ${alone.strong} by themselves`);
    }
  }
  assert.ok(bare > 80 && tailed > 30, `${bare} copies with no tails, ${tailed} with them`);
});

/** The mirrors of the surface S: { g, name, fig } of each generator that is one, `fig` its figure as the overlay has it. */
const mirrorsOf = (S) => S.gens.filter((g) => g.what.type === 'mirror').map((g) => ({ g, name: g.name, fig: figureOf(S.m.kind, S.grp.p0, g.M, tcGenShapes(S.m.kind, S.grp.p0, S.grp.faces, g.M, { walls: ownWalls(S.grp), scale: S.grp.scale })) }));
// (the zoom of a wallpaper is a magnifying glass, and what the overlay lays kept its size: with three times the zoom the 4 of 442 was a diamond with a smaller one in it, and a mirror of ∗442 five stripes, of ∗632 a pale band with a thin yellow line in it; as long as the pattern left out what is lit nothing
//  lay under it. Found by a reader, Tue 29 Dec 2026)
test('brought nearer on the plane what is lit still covers what the pattern has under it, the generator by more than its copies do; and over a print on a canvas of its own, whose marks keep their size, it keeps its own', (t) => {
  globalThis.window = { devicePixelRatio: 1 };
  const P = pane(t, W, H), most = markMost(W, H); let turns = 0, mirrors = 0, rounds = 0;
  /** What the overlay lays of the generator g over the pane's last picture: { r: how large its own mark is, or 0; own, copies: how wide the lines of a mirror are, its own and the copies'; n, strong: how many of those there are, and how strong all of them together }. */
  const laid = (S, g, disc = P.D) => {
    const canvas = litCanvas(); let slack = null;
    const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => S.m, getDomain: () => S.d, getGroup: () => S.grp, getDisc: () => disc, picToDom: picToDomMatrix, defer: (f) => { slack = f; }, hasMarks: () => true, planNow: () => null });
    over.show(g.M); while (slack) { const f = slack; slack = null; if (f() === true) slack = f; } over.frame(1000, null, true);
    const lines = canvas.ops.filter((o) => o.line && o.rgb[0] > 0.9 && o.rgb[2] < 0.5 && o.rows.length), wide = (own) => Math.min(...lines.filter((o) => (o.a > 0.99) === own).map((o) => o.line));
    const others = lines.filter((o) => o.a < 0.99);
    const { r = 0, x, y } = over.state().mark || {};
    return { r, x, y, own: wide(true), copies: wide(false), n: over.state().copies.lines, strong: others.reduce((sum, o) => sum + o.a * o.rows.length, 0) };
  };
  for (const sig of ['442', '*442', '632', '*632', '2222', '4*2', '3*3', '*333']) {
    const S = lightable(sig, 4), first = new Map();
    for (const zoom of [1, 1.4, 2, 3, 6]) {
      draw(P, S, 'plane', {}, zoom);
      const G = { ...P.D.euclidGeom(), scaleE: P.D.scaleE }, its = strands(S, G, W, H, { cones: S.sc.cones, zoom }), large = Math.max(...its.marks.filter((r) => r[12] > 1).map((r) => r[2])), line = 2 * Math.max(0, ...its.lines.map((r) => r[3]));
      for (const g of [...turnsOf(S), ...mirrorsOf(S).map(({ g, name, fig }) => ({ M: g.M, name, fig, mirror: true }))]) {
        const omitGen = lit(S, g, g.fig); draw(P, S, 'plane', { omitGen }, zoom);
        const { r, own, copies, n, strong } = laid(S, g), as = laid(S, g, Object.create(P.D, { markPen: { value: () => 1 }, litSize: { value: () => null } })), said = `${sig}, ${g.name}, ${zoom} times`;
        if (zoom === 1) first.set(g.name, { r, own, copies });
        if (!g.mirror && r) { turns++; assert.ok(r > 1.2 * large && r >= 1.9 * most - 1e-6, `${said}: its mark is ${r.toFixed(1)} px, the pattern's under it ${large.toFixed(1)}`); }
        if (g.mirror && own < Infinity) { mirrors++; assert.ok(line > 0 && own > 1.2 * line, `${said}: its line is ${own.toFixed(1)} px wide, the pattern's under it ${line.toFixed(1)}`); }
        // (as many copies, and as strong, as if it had kept its size)
        assert.deepEqual([n, strong], [as.n, as.strong], `${said}: ${n} copies, and ${as.n} at the size that they have at zoom 1`); if (g.mirror && zoom < 2) assert.ok(n > 2 && copies < Infinity, `${said}: ${n} copies`);
        if (g.mirror && copies < Infinity) assert.ok(copies > line - 1e-6, `${said}: a copy is ${copies.toFixed(1)} px wide, the pattern's mirror under it ${line.toFixed(1)}`);
        // (over the Jets, the Clocks, the Scrolls and Draw)
        // (where the folding painter lays a whole plane the pane's own scene lists no point; and on the round charts a mark is as large as its shader has it there)
        if (zoom === 3 && !g.mirror) for (const chart of ['plane', 'proj', 'riemann', 'inverted']) {
          P.D.setRiemannView(defaultRiemannView('wallpaper', chart)); draw(P, S, chart, { omitGen, scene: { ...S.sc, cones: [] } }, zoom); const it = laid(S, g); if (!it.r) continue;
          const its = flatMarksOf(S.m, S.d, { omit: omitGen.omit }), told = packMarks(its, P.D.euclidGeom(), { cssScale: P.D.scaleE / zoom, dark: true, ink: DARK.ink, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }), px = chart === 'plane' ? large : told.pt[4 * its.points.findIndex((p) => p.lit) + 3] / P.D.unitAt(P.D.toPoint(it.x, it.y).p);
          rounds++; assert.ok(it.r > 1.2 * px, `${said}, ${chart}: its mark is ${it.r.toFixed(1)} px, the pattern's under it ${px.toFixed(1)}`);
        }
        if (zoom === 3) { draw(P, S, 'plane', { omitGen, fluid: true }, zoom); const over = laid(S, g), was = first.get(g.name); if (over.r) assert.equal(over.r, 1.9 * most, said); if (g.mirror && over.copies < Infinity) assert.equal(over.copies, was.copies, said); }
      }
    }
  }
  assert.ok(turns > 40 && mirrors > 30 && rounds > 20, `${turns} turns and ${mirrors} mirrors, and ${rounds} turns where the scene lists none`);
});
// (the pattern's own marks are specks where a wallpaper is seen from farther off, and about the middle of the inverted plane, and since it has the lit ones the copies were no larger than those: 5 px in place of 11 at half the zoom, and of 30 on the inverted plane 3 were seen. Found by a reader, Tue 29 Dec 2026)
test('no copy of a turn that is lit is a speck because the pattern\'s own marks are: on the plane from farther off and on the inverted plane one is laid over those; and on the charts that press what lies by an edge, and its marks with it, they are left to the pattern', (t) => {
  globalThis.window = { devicePixelRatio: 1 };
  const P = pane(t, W, H), most = markMost(W, H); let copies = 0, over = 0, views = 0, left = 0;
  const area = (row) => Math.abs(row.reduce((sum, [x, y], i) => { const [u, v] = row[(i + 1) % row.length]; return sum + x * v - u * y; }, 0)) / 2;
  /** The copies that the overlay lays, each [x, y, its radius, its strength], the radius by how much it covers beside the generator's own mark; and how many it counts. */
  const laid = (S, g, hasMarks) => {
    const canvas = litCanvas(); let slack = null;
    const tc = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => S.m, getDomain: () => S.d, getGroup: () => S.grp, getDisc: () => P.D, picToDom: picToDomMatrix, defer: (f) => { slack = f; }, hasMarks: () => hasMarks, planNow: () => null });
    tc.show(g.M); while (slack) { const f = slack; slack = null; if (f() === true) slack = f; } tc.frame(1000, null, true);
    const all = canvas.ops.filter((o) => !o.line && o.rgb[0] > 0.9 && o.rgb[2] < 0.5).flatMap((o) => o.rows.map((r) => [...mid(r), Math.sqrt(area(r)), o.a])), own = tc.state().mark, by = own ? own.r / all.find((q) => q[3] >= 0.95)[2] : 0;
    return { list: own ? all.filter((q) => q[3] < 0.95).map(([x, y, r, a]) => [x, y, by * r, a]) : [], n: tc.state().copies.marks };
  };
  for (const sig of ['442', '632', '2222', '*442', '3*3', '237', '*642', '532']) {
    const S = lightable(sig, 5), g = turnsOf(S)[0];
    for (const chart of chartsOf(S.m)) for (const zoom of [0.4, 0.7, 1, 2.5]) {
      P.D.setRiemannView(defaultRiemannView('wallpaper', chart)); draw(P, S, chart, { omitGen: lit(S, g) }, zoom);
      const size = P.D.litSize(), specks = chart === 'plane' || chart === 'inverted'; assert.equal(!!size, S.m.kind === 'E', `${sig}, ${chart}`); if (!specks) { left++; if (zoom === 1) assert.equal(laid(S, g, true).list.length, 0, `${sig}, ${chart}: they are the pattern's`); continue; }
      const alone = laid(S, g, false), now = laid(S, g, true), said = `${sig}, ${chart}, ${zoom} times`; if (!alone.list.length) continue;
      assert.equal(now.n, alone.n, `${said}: as many are counted`); views++;
      for (const [x, y, r, strong] of alone.list) {
        const p = P.D.toPoint(x, y)?.p; if (!p) continue;
        const pane = size(p), its = now.list.find((q) => Math.hypot(q[0] - x, q[1] - y) < Math.max(1, 0.2 * r)), is = Math.max(pane, its ? its[2] : 0);
        copies++; if (its) over++;
        // (one that is going out where they crowd may be as much smaller; and what lies over a mark of the pattern's covers it, and is as strong)
        assert.ok(is > 0.7 * r * (strong / 0.62), `${said}: ${is.toFixed(1)} px at ${x.toFixed(0)}, ${y.toFixed(0)}, and by itself ${r.toFixed(1)}`); if (its) assert.ok(its[3] > 0.84 && its[2] > pane - 0.6, `${said}: ${its[2].toFixed(1)} px over one of ${pane.toFixed(1)}`);
      }
      // (as large as the strands draw them there, where none goes out)
      if (chart === 'plane') {
        const G = { ...P.D.euclidGeom(), scaleE: P.D.scaleE }, cones = filterMarksForOmit(lit(S, g).omit, S.from, { cones: S.sc.cones }).cones.filter((c) => c.lit), marks = strands(S, G, W, H, { cones, zoom }).marks.filter((_, i) => i % 2);
        assert.ok(marks.length, said); for (const [x, y, r] of marks) { const p = P.D.toPoint(x, y)?.p; if (r > MARK_FADE_HI * most && p) assert.ok(Math.abs(size(p) - r) < 0.05 * r, `${said}: ${size(p).toFixed(2)} px, and drawn ${r.toFixed(2)}`); }
      }
    }
  }
  assert.ok(views > 24 && copies > 300 && over > 200 && left > 40, `${views} views, ${copies} copies, ${over} of them laid over the pattern's; ${left} views left to it`);
});
// (on the round charts all is smaller toward an edge or the middle, and a mirror thinner with it: at three times the zoom copies as wide everywhere as it is at its widest were heavy bands about the middle of the inverted plane, that broke off)
test('on the round charts of the plane a copy of a mirror is as wide as the pattern has that mirror there, and no wider than it need be', (t) => {
  globalThis.window = { devicePixelRatio: 1 };
  const P = pane(t, W, H), most = markMost(W, H), least = 0.3 * most, pen = mirrorPen(false, most); let rows = 0, wider = 0;
  for (const sig of ['*442', '*632', '4*2', '*333']) for (const chart of ['proj', 'riemann', 'inverted']) for (const zoom of [1, 3, 8]) {
    const S = lightable(sig, 5), { g, fig } = mirrorsOf(S)[0]; P.D.setRiemannView(defaultRiemannView('wallpaper', chart)); draw(P, S, chart, { omitGen: lit(S, g, fig) }, zoom);
    const canvas = litCanvas(); let slack = null, first = P.D.scaleE / zoom;
    const over = createTcOverlay({ canvas: { getContext: () => canvas.ctx, clientWidth: W, clientHeight: H, width: W, height: H, hidden: true }, getModel: () => S.m, getDomain: () => S.d, getGroup: () => S.grp, getDisc: () => P.D, picToDom: picToDomMatrix, defer: (f) => { slack = f; }, hasMarks: () => true, planNow: () => null });
    over.show(g.M); while (slack) { const f = slack; slack = null; if (f() === true) slack = f; } over.frame(1000, null, true);
    for (const o of canvas.ops) if (o.line && o.rgb[0] > 0.9 && o.rgb[2] < 0.5) for (const r of o.rows) {
      // (packMarks, domain-cell.js, and the shader: as wide as the pen at zoom 1 where all is as large as it is on the plane then, and as much wider as it is larger, up to the zoom)
      const own = o.a > 0.99, at = r.map(([x, y]) => P.D.toPoint(x, y)?.p).filter(Boolean).map((p) => pen * Math.min(1 / P.D.unitAt(p) / first, Math.max(1, zoom))), said = `${sig}, ${chart}, ${zoom} times`; if (at.length < 2) continue;
      const mean = at.reduce((sum, v) => sum + v, 0) / at.length, top = Math.max(...at); rows++; if (o.line > least + 1) wider++;
      // (the projective disc presses a line's length more than its width: there the pattern's mirror may be as much wider as the dark line round the copy covers. Elsewhere a fifth of a px, for a copy goes by its middle, and to the next half px)
      assert.ok(o.line > 0.95 * mean - 0.2 || (chart === 'proj' && o.line + 2 > 0.98 * mean), `${said}: ${o.line.toFixed(1)} px over a mirror that is ${mean.toFixed(1)}`);
      assert.ok(o.line < Math.max(own ? 0.7 * most : least, (own ? 1.25 : 1) * 1.15 * top) + 0.6, `${said}: ${o.line.toFixed(1)} px, where the mirror is ${top.toFixed(1)} at the most`);
    }
  }
  assert.ok(rows > 300 && wider > 20, `${rows} rows, ${wider} of them wider than at zoom 1`);
});
/** Every so many places along the line through a, the way u, as far as `far` on both sides. */
const along = (kind, a, u, far, by) => { const out = []; for (let s = -far; s <= far; s += by) out.push(kind === 'E' ? [a[0] + s * u[0], a[1] + s * u[1], 1] : pointAlong(kind, a, u, s)); return out; };
test('of a mirror that is lit those stretches of mirrors are yellow whose middles lie under its copies, and those whole lines that do all along; one that does in parts keeps its ink; and none is left out but the circles of a ball, whose copies are all drawn', () => {
  let yellow = 0, own = 0, parts = 0, gone = 0;
  for (const sig of ['*237', '*642', '*832', '*433', '*2223', '*23i', '*24i', '*iii', '22*i', '*3333', '3*4', '*632', '*333', '*442', '*2222', '4*2', '3*3', '*532', '*432', '*332', '*225', '*223', '3*2', '2*3', '*33', '*2.', '*3.', '*5.']) {
    const S = lightable(sig, 4), { kind } = S.m;
    for (const { g, name, fig } of mirrorsOf(S)) {
      if (!fig.wall) continue;
      const Pn = chartPane(S.m, kind === 'S' ? 'lambert' : chartsOf(S.m)[0], { W, H }), back = invIso(kind, S.home), at = (x) => Pn.toScreen(apply3(back, x)), inSight = (x) => { const s = at(x); return !!s && s[0] > 0 && s[0] < W && s[1] > 0 && s[1] < H && !(kind === 'H' && x[2] > 3); };
      // (a wall from corner to corner; one that goes on for ever, from its corner the way d; or half a circle of a ball, over its middle m)
      const walls = [fig.wall, ...figureCopies(S.grp, fig, copiesInView(S.grp, at, W, H, null, 2400)).walls], on = (a, b, x) => { const long = gapOf(kind, a, b); return gapOf(kind, a, x) + gapOf(kind, x, b) - long < 2e-3 * long; };
      const isLit = (x) => walls.some((w) => (w.type === 'seg' ? on(w.a, w.b, x) : w.type === 'semi' ? on(w.a, w.m, x) || on(w.m, w.b, x) : gapOf(kind, fixOf(kind)(pointAlong(kind, w.a, w.d, gapOf(kind, w.a, x))), x) < 2e-2));
      const omit = createGenOmit(kind, S.grp, g.M, fig.wall, fig.ways), less = filterMarksForOmit(omit, S.home, S.sc), said = `${sig}, ${name}`; if (omit.inParts) parts++;
      if (kind === 'S') {
        const left = S.sc.mirrors.filter((m) => !less.mirrors.includes(m)); gone += left.length;
        for (const m of left) for (const q of m.pts.filter((_, i) => i % 7 === 0)) assert.ok(isLit(q), `${said}: a circle is left out, and part of it is not lit`);
        continue;
      }
      for (const list of ['lines', 'segs', 'glides', 'cones']) assert.equal([...(less[list] || [])].length, [...(S.sc[list] || [])].length, `${said}: all of its ${list} are there`);
      const told = (seg) => [0.49, 0.5, 0.51].map((s) => { const q = [0, 1, 2].map((i) => (1 - s) * seg[0][i] + s * seg[1][i]), l = kind === 'E' ? q[2] : Math.sqrt(q[2] ** 2 - q[0] ** 2 - q[1] ** 2); return apply3(S.home, q.map((v) => v / l)); }).filter(inSight);
      for (const seg of less.segs || []) { const its = told(seg).map(isLit); if (!its.length) continue; assert.ok(its.every((v) => v === !!seg.lit), `${said}: a stretch is ${seg.lit ? '' : 'not '}yellow, and ${its.some(Boolean) ? 'a' : 'no'} copy lies over its middle`); if (seg.lit) yellow++; else own++; }
      for (const l of (less.lines || []).filter((l) => l.mirror)) {
        const foot = kind === 'E' ? [l.p[0], l.p[1], 1] : (() => { const [a, b, c] = l.n, k = Math.sqrt(1 + c * c); return [(a * c) / k, (b * c) / k, k]; })(), u = kind === 'E' ? l.t : [-l.n[1], l.n[0], 0].map((v) => v / Math.hypot(l.n[0], l.n[1])), its = along(kind, foot, u, kind === 'E' ? 9 : 1.6, 0.21).map((p) => apply3(S.home, p)).filter(inSight).map(isLit);
        // (a line of the plane that the window shows a good piece of: its copies come again in less)
        if (its.length < (kind === 'E' ? 30 : 4)) continue;
        assert.ok(its.every(Boolean) === !!l.lit, `${said}: a line is ${l.lit ? '' : 'not '}yellow, and copies lie over ${its.filter(Boolean).length} of ${its.length} places of it`); if (l.lit) yellow++; else own++;
      }
    }
  }
  assert.ok(yellow > 1200 && own > 2500 && parts > 40 && gone > 3, `${yellow} yellow lines and stretches, ${own} in their own ink, ${parts} mirrors that are lit in parts, ${gone} circles left out`);
});

// (each picture that moves asks this of all its stretches, 5,400 of ∗237 on a laptop. By the way it was first asked, how far a stretch's middle lies from the ends of each copy next door, that was 5 ms of a picture where the page before had 1: found by a reader, Tue 29 Dec 2026)
test('and what a mirror lights is asked of every stretch in a picture without a slow root or a logarithm for each wall that its middle is carried over', () => {
  for (const sig of ['*237', '*832', '2*23', '*532']) {
    const S = lightable(sig, 3.4), { g, fig } = mirrorsOf(S)[0], omit = createGenOmit(S.m.kind, S.grp, g.M, fig.wall, fig.ways), names = ['hypot', 'acosh', 'acos', 'asinh', 'atan2'], were = names.map((k) => Math[k]); let calls = 0;
    assert.ok(omit.inParts, `${sig}: it is lit in parts`);
    names.forEach((k, i) => { Math[k] = (...a) => { calls++; return were[i](...a); }; });
    try { filterMarksForOmit(omit, S.home, { segs: S.sc.segs }); } finally { names.forEach((k, i) => { Math[k] = were[i]; }); }
    const many = [...S.sc.segs].length; assert.ok(many > 150 && calls < 1.5 * many, `${sig}: ${calls} for ${many} stretches`);
  }
});

test('and they are laid in the yellow, each where it lay, by the 2D canvas in every chart, by the card\'s strands, and by the shader of the flat round charts', (t) => {
  const P = pane(t, W, H), /* (every step that is stroked in an ink: a path goes on from one stretch to the next) */ colorOf = (ink) => String(ink.stops ? ink.stops[0] : ink).replace(/,[^,]*$/, ''), rows = (got, ink) => { const at = (q) => q.map((v) => v.toFixed(1)).join(), all = new Set(); for (const { ink: is, row } of got.strokes) if (colorOf(is) === colorOf(ink)) for (let i = 1; i < row.length; i++) { const two = [at(row[i - 1]), at(row[i])].sort(); if (two[0] !== two[1]) all.add(two.join(' to ')); } return [...all]; }; let n = 0, cells = 0, most = 0;
  for (const sig of ['*642', '*237', '*23i', '3*4', '***', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '**', '*x', '*22i', 'i*', '*4.']) {
    const S = lightable(sig, 4), own = (fluid) => mirrorInk(true, fluid);
    for (const { g, name, fig } of mirrorsOf(S)) {
      const omitGen = lit(S, g, fig), less = filterMarksForOmit(omitGen.omit, S.home, S.sc), some = [...(less.lines || []), ...(less.segs || [])].some((l) => l.lit), said = `${sig}, ${name}`; if (!some) continue;
      for (const chart of chartsOf(S.m)) for (const fluid of [false, true]) {
        const its = { fluid, print: fluid ? 'jets' : 'chain' }, all = rows(draw(P, S, chart, its), own(fluid)).sort(), got = draw(P, S, chart, { ...its, omitGen }), yellow = rows(got, LIT_MIRROR);
        if (!all.length) continue;
        assert.ok(yellow.length > 0, `${said}, ${chart}: none is yellow`); assert.deepEqual([...new Set([...yellow, ...rows(got, own(fluid))])].sort(), all, `${said}, ${chart}: of ${all.length} steps ${yellow.length} are yellow`); n++;
      }
      if (S.m.st.frieze || S.m.st.rosette) continue;
      const G = S.m.kind === 'H' ? chartPane(S.m, 'disc', { W, H }).hypGeom() : { ...chartPane(S.m, 'plane', { W, H }).euclidGeom(), scaleE: 150 }, bare = (l) => l.filter((_, i) => i < 8 || i > 11).map((v) => v.toFixed(3)).join(), told = (sc) => strands({ ...S, sc: { ...S.sc, ...sc } }, G, W, H).lines;
      const all = told({}), got = told({ lines: less.lines, segs: less.segs }), isYellow = (l) => Math.abs(l[8] - YELLOW[0]) < 0.01 && Math.abs(l[10] - YELLOW[2]) < 0.01;
      assert.deepEqual(got.map(bare).sort(), all.map(bare).sort(), `${said}: the strands' lines`); assert.ok(got.some(isYellow) && !all.some(isYellow), `${said}: the strands' yellow ones`);
      const flat = flatMarksOf(S.m, S.d, { omit: omitGen.omit }); if (!flat) continue;
      const told2 = packMarks(flat, chartPane(S.m, 'riemann', { W, H }).euclidGeom(), { cssScale: 78, over: true, dark: true, ink: DARK.ink, groundSrgb: [0, 0, 0], groundLin: [0, 0, 0] }), inks = flat.lines.map((_, i) => told2.fam[4 * i + 3]); cells++;
      assert.ok(inks.includes(7) && Math.abs(told2.inks[4 * 7 + 3] - 0.62) < 1e-6 && told2.inks[4 * 7] > 0.9 && told2.inks[4 * 7 + 2] < 0.1, `${said}: ${inks}`);
      most = Math.max(most, flat.lines.length);
    }
  }
  assert.ok(n > 150 && cells > 5 && most < MARK_FAMS, `${n} pictures, ${cells} cells, ${most} families at the most`);
});

test('a mark of a corner at infinity, and what the scissors have chosen, are never lit', () => {
  for (const sig of ['*23i', '23i', '22*i']) { const S = lightable(sig, 4); for (const g of turnsOf(S)) { const { cones } = filterMarksForOmit(lit(S, g).omit, S.home, { cones: S.sc.cones }); assert.ok(cones.some((c) => c.lit) && !cones.some((c) => c.lit && isPort(c)), `${sig}, ${g.name}`); } }
  const T = lightable('237', 4), three = turnsOf(T)[0], o = lit(T, three), its = filterMarksForOmit(o.omit, T.from, { cones: T.sc.cones }).cones.find((c) => c.lit), sel = new Set([its.f]);
  assert.ok(!filterMarksForOmit(o.omit, T.from, { cones: T.sc.cones, selC: sel }).cones.some((c) => c.lit), 'what is chosen keeps its ink, over its glow');
});
