// chosen-shown.test.js — what the scissors have chosen shows in the picture, whoever paints it: a point by the glow under its marks, a mirror or a cross-cap by the one under its lines; and of a print whose pieces are no feature's nothing else is lit.
// Until Mon 28 Dec 2026 that hung on the painter. With ∗5 of ∗532 chosen a ball showed its name alone, on every chart and in every print. The 2D canvas, which has the first pictures of a visit, laid no glow over a print of its own, nor anybody on the projective disc and on Riemann's sphere.
// A chosen mirror was seen in the Chain and nowhere else. And with P4 of 442 chosen in the Quotient every side of every tile was yellow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { subtilingOf } from '../src/subtiling.js';
import { pantsOf } from '../src/pants-print.js';
import { printOf } from '../src/prints.js';
import { isChosenLine, litEntries, linesOfChosen } from '../src/scene-by-feature.js';
import { litBandsOf } from '../src/domain-bake.js';
import { drawFaceGlow, drawFaceMark, emitConeGlowTris, CUBE_FACES } from '../src/sphere-cube-faces.js';
import { SPHERE_CHARTS, projectSphereInto } from '../src/sphere-chart.js';
import { CARDS } from '../src/cards-data.js';
import { cornerRadius, glowInk, markGlowInk, markShape } from '../src/marks.js';
import { featuresOf, makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { apply3 } from '../src/gl-math.js';
import { projectEuclidInto, unprojectEuclid } from '../src/euclid-chart.js';
import { Path, VIEW, draw, pane, strands, surface } from './support/pane-2d.js';

const POINT = markGlowInk(true), LINE = glowInk(true), W = 1376, H = 894;
const mid = (row) => [0, 1].map((i) => (Math.min(...row.map((q) => q[i])) + Math.max(...row.map((q) => q[i]))) / 2);
const glowsOf = (got) => got.strokes.filter((s) => s.ink === POINT), linesLit = (got) => got.strokes.filter((s) => s.ink === LINE);
/** The marks that a picture has, by the ink that they are filled with: where each stands. */
const marksOf = (got) => got.fills.filter((f) => f.ink === '#e8e8ee').map((f) => mid(f.row));
const near = (a, list, by = 3) => list.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < by);

test('the 2D canvas, which has the first picture of a visit, lays the glow under a chosen mark over a print of its own as the card does: on the plane, the hyperbolic plane and their round charts', (t) => {
  const P = pane(t, W, H); let n = 0;
  for (const [sigs, charts] of [[['237', '*642', '23i', '2223', 'o22'], ['disc', 'klein', 'uhp', 'band', 'log']], [['442', '*442', '2222', '3*3'], ['plane', 'proj', 'riemann']]]) for (const sig of sigs) {
    const S = surface(sig, charts[0] === 'plane' ? 6 : 3.6), collar = subtilingOf(S.m);
    for (const chart of charts) for (const x of S.feats) {
      const own = S.sc.cones.some((c) => c.f === x.i); if (!own) continue;
      const got = draw(P, S, chart, { collar, print: 'quotient', sel: { cones: new Set([x.i]), cuts: new Set() } }), glows = glowsOf(got), said = `${sig}, ${x.name}, ${chart}`;
      assert.ok(glows.length > 0, `${said}: no glow`); n += glows.length;
      // (one to each mark, and none about another's)
      const marks = marksOf(got); if (Number.isFinite(x.order)) for (const g of glows) assert.ok(near(mid(g.row), marks), `${said}: a glow with no mark in it, at ${mid(g.row).map(Math.round)}`);
      assert.equal(linesLit(got).length, 0, `${said}: a side of a tile is lit`);
    }
  }
  assert.ok(n > 1500, `${n} glows`);
});

test('a ball shows what is chosen on every chart, over a print and over a fluid, with the marks on and off: a point by a glow under each of its marks, a mirror and a cross-cap by the one under their lines', (t) => {
  const P = pane(t, W, H), at = [0, 0, 0]; let n = 0, lines = 0;
  for (const sig of ['532', '*532', '432', '2*3', '3*2', '*22', '225', '2,2,30', '*', 'x', '5*', '5x']) {
    const S = surface(sig), collar = subtilingOf(S.m);
    for (const chart of SPHERE_CHARTS) for (const x of S.feats) for (const fluid of [false, true]) {
      const cones = new Set([x.i]), cuts = new Set(linesOfChosen(S.feats, cones)), all = draw(P, S, chart, { collar, fluid, print: fluid ? 'jets' : 'quotient', sel: { cones, cuts } }), got = chart === 'peirce' && fluid ? all.made.findLast((c) => c.strokes.length) || all : all, said = `${sig}, ${x.name}, ${chart}${fluid ? ', over a fluid' : ''}`;
      if (x.kind === 'sphere') continue;
      if (x.kind === 'mirror' || x.kind === 'cross') { assert.ok(linesLit(got).length > 0, `${said}: its line is not lit`); lines++; continue; }
      // (the globe and the projective disc show the half that is turned to the eye, and the stereographic plane goes on past the window)
      const inSight = (p) => { if (chart === 'globe' || chart === 'projdisc') return p[2] > 0.05; if (chart !== 'stereo') return true; projectSphereInto(P.D.sphereGeom(), p, at); return p[2] > P.D.sphereGeom().zCut && at[0] > 0 && at[0] < W && at[1] > 0 && at[1] < H; };
      if (!S.sc.cones.some((c) => c.f === x.i && inSight(apply3(VIEW, c.p)))) continue;
      const glows = glowsOf(got).map((g) => mid(g.row)), marks = marksOf(got);
      assert.ok(glows.length > 0, `${said}: no glow`); n += glows.length;
      if (!(x.order >= 10)) for (const g of glows) assert.ok(near(g, marks), `${said}: a glow with no mark in it, at ${g.map(Math.round)}`);
      assert.equal(linesLit(got).length, 0, `${said}: a line is lit`);
    }
  }
  assert.ok(n > 600 && lines >= 50, `${n} glows, ${lines} pictures of lit lines`);
});

test('a chosen mirror and a chosen cross-cap have their lines lit on a flat surface and on a hyperbolic one, by the 2D canvas in every chart and by the card\'s strands, and no other line is', (t) => {
  const P = pane(t, W, H), mid = (row) => [0, 1].map((i) => (Math.min(...row.map((q) => q[i])) + Math.max(...row.map((q) => q[i]))) / 2); let n = 0, heads = 0;
  // (a strip has one mirror or one cross-cap, and its lines, glides and stretches have no numbers: until Tue 29 Dec 2026 nothing on it showed that one was chosen, but for its band in the Chain)
  for (const [sigs, charts] of [[['**', '*x', '22*', 'xx', '22x', '*.'], ['plane', 'proj', 'riemann']], [['i*', 'ix', '*ii', '2*i'], ['plane', 'ring', 'riemann']], [['***', '2**', 'o*', '23x', 'xxx', '*i*'], ['disc', 'klein', 'uhp', 'band', 'log']]]) for (const sig of sigs) {
    const S = surface(sig, charts[0] === 'plane' ? 6 : 3.6);
    for (const chart of charts) { if (sig === '*.' && chart === 'proj') continue; for (const x of S.feats) {
      const cones = new Set([x.i]), cuts = new Set(linesOfChosen(S.feats, cones)), got = draw(P, S, chart, { collar: subtilingOf(S.m), print: 'quotient', sel: { cones, cuts } }), said = `${sig}, ${x.name}, ${chart}`;
      if (!cuts.size) { assert.equal(linesLit(got).length, 0, `${said}: a line is lit`); continue; }
      const lit = linesLit(got); assert.ok(lit.length > 0, `${said}: its lines are not lit`); n++;
      // (with the marks off that much of them shows as well, by the same strokes)
      if (S.m.kind === 'E') assert.deepEqual(linesLit(draw(P, S, chart, { collar: subtilingOf(S.m), print: 'quotient', marks: false, sel: { cones, cuts } })).map((s) => s.row.length).sort(), lit.map((s) => s.row.length).sort(), `${said}: with the marks off`);
      if (chart === 'proj' || chart === 'riemann' || chart === 'ring') continue;
      // (the strands: a wide line in the glow's ink, and the line itself over it, and no more of those than the one has)
      const G = S.m.kind === 'E' ? { ...P.D.euclidGeom(), scaleE: P.D.scaleE } : P.D.hypGeom(), its = [...S.sc.lines.filter((l) => isChosenLine(cuts, l)), ...(S.sc.glides || []).filter((g) => isChosenLine(cuts, g, 'cross')), ...[...(S.sc.segs || [])].filter((sg) => S.m.kind === 'E' && isChosenLine(cuts, sg, 'mirror'))].length, all = strands(S, G, W, H, { sel: { cones, cuts } }).lines, wide = all.filter((l) => l[8] > 0.9 && l[9] > 0.7 && l[10] < 0.5 && 2 * l[3] > 6);
      assert.ok(wide.length > 0 && wide.length <= its, `${said}: ${wide.length} of ${its} lines are lit by the strands`);
      // (and over each glow a whole line, as the canvas has it in the first picture of a visit: the strands had a chosen glide of the plane in dashes until Tue 29 Dec 2026, and it changed as the card came)
      const core = (g) => all.some((l) => l !== g && l[12] === 0 && 2 * l[3] < 6 && [4, 5, 6, 7].every((i) => Math.abs(l[i] - g[i]) < 1e-6));
      if (S.m.kind === 'E') for (const g of wide) assert.ok(core(g), `${said}: a line that is lit has no whole line over its glow`);
      // (and on the hyperbolic plane the arrowheads of a chosen cross-cap over that, in the glow's ink, as many as the strands have there and where those are: under the glow nobody saw them in the first picture of a visit)
      if (S.m.kind === 'H' && x.kind === 'cross') {
        const over = got.fills.filter((f) => f.ink === glowInk(true) && f.n > Math.max(...lit.map((s) => s.n))).map((f) => mid(f.row)), theirs = strands(S, G, W, H, { sel: { cones, cuts } }).marks.filter((r) => r[12] < 0 && r[4] > 0.9 && r[6] < 0.4 && r[0] > 20 && r[0] < W - 20 && r[1] > 20 && r[1] < H - 20);
        assert.ok(theirs.length > 2, `${said}: ${theirs.length} arrowheads by the strands`); for (const r of theirs) assert.ok(over.some(([u, v]) => Math.hypot(u - r[0], v - r[1]) < r[2]), `${said}: no arrowhead over the glow at ${r[0].toFixed(0)}, ${r[1].toFixed(0)}`); heads++;
      }
    } }
  }
  assert.ok(n > 40 && heads > 8, `${n} pictures, ${heads} of them with a chosen cross-cap's arrowheads`);
});

// (found by a reader, Tue 29 Dec 2026: with the × of 22× chosen the projective disc had a yellow ring 30 px wide at its edge, where all the plane's lines come together, each with a glow seven px wide)
test('where chosen lines crowd, at the edge of the projective disc and round the infinity of Riemann\'s sphere, they go out, and are no yellow ring', (t) => {
  const P = pane(t, W, H), strong = (ink) => +(/([\d.]+)\)$/.exec(ink)?.[1] ?? 1) / 0.9, isGlow = (s) => /^rgba\(255,\s*214,\s*64,/.test(String(s.ink)) && s.width > 5; let n = 0;
  for (const sig of ['**', '22*', '*x', 'xx', '22x']) {
    const S = surface(sig, 26);
    for (const x of S.feats) {
      const cones = new Set([x.i]), cuts = new Set(linesOfChosen(S.feats, cones)); if (!cuts.size) continue;
      const got = draw(P, S, 'proj', { collar: subtilingOf(S.m), print: 'quotient', sel: { cones, cuts } }), G = P.D.euclidGeom(), rings = Array(20).fill(0);
      // (how far out each line comes nearest the middle, in twentieths of the radius, and how much of a step there its glow covers)
      for (const s of got.strokes.filter(isGlow)) { const r = Math.min(...s.row.map(([a, b]) => Math.hypot(a - G.cx, b - G.cy))) / G.Rpx; if (r < 1) rings[Math.floor(20 * r)] += (s.width * strong(s.ink)) / ((2 * G.Rpx) / 20); }
      n++;
      // (the ball turned round, so that infinity, where all lines of the plane meet, is in the middle of the picture: how much of a round place about it the glows cover, one over another)
      P.D.setRiemannView([1, 0, 0, 0, -1, 0, 0, 0, -1]);
      const round = draw(P, S, 'riemann', { collar: subtilingOf(S.m), print: 'quotient', sel: { cones, cuts } }), B = P.D.euclidGeom(), at = 0.1 * B.Rpx; P.D.setRiemannView([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      let area = 0, all = 0; for (const s of round.strokes.filter(isGlow)) for (let i = 1; i < s.row.length; i++) { const [a, b] = s.row[i - 1], [c, d] = s.row[i], long = Math.hypot(c - a, d - b); all += long; if (Math.hypot((a + c) / 2 - B.cx, (b + d) / 2 - B.cy) < at) area += long * s.width * strong(s.ink); }
      const spot = area / (Math.PI * at * at), seen = rings.slice(0, 12).some((v) => v > 0.05) && all > 1000;
      assert.deepEqual([seen, Math.max(...rings) < 0.6, spot < 0.5], [true, true, true], `${sig}, ${x.name}: the glows cover ${rings.map((v) => v.toFixed(2))} of the steps from the middle to the edge, and ${spot.toFixed(2)} of the place about infinity, of ${all.toFixed(0)} px of them`);
    }
  }
  assert.ok(n >= 7, `${n} mirrors and cross-caps`);
});

test('and the six faces that a turning ball is drawn from have that glow, and the patch of a zoomed one: as wide all round the mark', () => {
  // (a face: the glow is a stroke round the mark's own shape, on the ball's plane at the mark, and lies where the mark does)
  const c = { f: 0, p: [0.36, 0.48, 0.8], T: null }, face = CUBE_FACES.find((f) => f.F[2] === 1), laid = [];
  const ctx = () => { const s = { by: null, rows: [] }; return new Proxy({}, { get: (o, k) => (k === 'setTransform' ? (...m) => { s.by = m; } : k === 'stroke' ? () => laid.push({ how: 'stroke', by: s.by, width: o.lineWidth, ink: o.strokeStyle, join: o.lineJoin }) : k === 'fill' ? () => laid.push({ how: 'fill', by: s.by }) : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); };
  drawFaceGlow(ctx(), c, 5, 0.03, face, 1024, { ink: POINT, wide: 0.9 }); drawFaceMark(ctx(), c, 5, 0.03, '#fff', '#000', face, 1024);
  assert.deepEqual(laid.map((x) => x.how), ['stroke', 'fill']); assert.deepEqual(laid[0].by, laid[1].by); assert.ok(Math.abs(laid[0].width - 9) < 1e-9 && laid[0].ink === POINT && laid[0].join === 'round', 'nine tenths of a radius that is 10 long there');
  // (the patch: triangles whose outline goes so far beyond the mark on every side, and no farther by a corner)
  for (const n of [2, 3, 4, 5, 7]) {
    const arr = [], by = 0.45, R = 0.02, out = new Path(); markShape(out, n, 0, 0, 1, 0);
    emitConeGlowTris(arr, { f: 0, p: [0, 0, 1], T: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, n, R, [1, 1, 0, 1], by);
    const row = out.rows[0], pts = []; for (let i = 0; i < arr.length; i += 7) pts.push([arr[i] / R, arr[i + 1] / R]);
    const off = ([x, y]) => Math.min(...row.map(([ax, ay], i) => { const [bx, bY] = row[(i + 1) % row.length], ux = bx - ax, uy = bY - ay, l = ux * ux + uy * uy, t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / l)) : 0; return Math.hypot(x - ax - t * ux, y - ay - t * uy); }));
    const edge = pts.filter(([x, y]) => Math.hypot(x, y) > 0.2); assert.ok(edge.length > 12, `${edge.length} places`);
    for (const p of edge) assert.ok(Math.abs(off(p) - by) < 0.02, `order ${n}: ${off(p).toFixed(3)} beyond the mark at ${p.map((v) => v.toFixed(2))}, for ${by}`);
    assert.ok(Math.max(...edge.map(([x, y]) => Math.hypot(x, y))) < 1.28 * cornerRadius(n, 1) + by, `order ${n}: round at its corners`);
  }
});

test('a print whose pieces are no feature\'s has none of them lit for one that is chosen, on every surface of the gallery and whoever paints it; and where they are a feature\'s they are lit', () => {
  let tiled = 0, own = 0;
  for (const sig of new Set(Object.values(CARDS).map((c) => c.ascii || c.sig))) {
    let m; try { m = makeModel(parseSignature(sig)); } catch { continue; }
    if (m.kind === 'B' || (m.kind === 'H' && m.st.elementary)) continue;
    const sel = new Set(featuresOf(m).map((x) => x.i));
    for (const layer of [subtilingOf(m), pantsOf(m)]) if (Array.isArray(layer) && layer.length) { tiled++; assert.equal(litEntries(layer, sel).size, 0, `${sig}: a piece is lit`); assert.equal(litBandsOf({ collar: layer, selC: sel }), null, `${sig}: nor one of the atlas`); }
    if (m.kind === 'E' && m.euclid && !m.st.rosette) { const chain = printOf(m, [], 'pebbles'); if (chain.length) { own++; assert.equal(litEntries(chain, sel), sel, sig); } }
  }
  assert.ok(tiled > 120 && own > 15, `${tiled} layers of tiles, ${own} of stones`);
});

test('the lines of a chosen mirror and of a chosen cross-cap are found by the number that the scene has them by, on every hyperbolic surface of the gallery that has one, and a ball has one of either at the most', () => {
  let n = 0;
  for (const sig of new Set([...Object.values(CARDS).map((c) => c.ascii || c.sig), '***', '2**', 'o*', 'xxx', '23x', '23*', '*i*'])) {
    let m; try { m = makeModel(parseSignature(sig)); } catch { continue; }
    if (m.kind !== 'H' && m.kind !== 'S') continue;
    const feats = featuresOf(m), its = feats.filter((x) => x.kind === 'mirror' || x.kind === 'cross');
    if (m.kind === 'S') { assert.ok(its.length < 2, sig); continue; }
    const sc = its.length ? scene(m, 3.4, { cache: false }) : null;
    for (const x of its) { const [c] = linesOfChosen(feats, new Set([x.i])); n++; assert.ok(sc.lines.some((l) => l.c === c && l[x.kind]), `${sig}, ${x.name}: no line has the number ${c}`); }
    for (const x of feats) if (!its.includes(x)) assert.deepEqual(linesOfChosen(feats, new Set([x.i])), [], `${sig}, ${x.name}`);
  }
  assert.ok(n > 20, `${n} mirrors and cross-caps`);
});

test('on the projective disc a mark lies pressed as the disc presses the plane, in the first picture of a visit as in the card\'s: taken back to the plane it is as long every way', (t) => {
  const P = pane(t, W, H); let n = 0, most = 0;
  for (const sig of ['442', '*442', '632', '333', '3*3']) for (const fluid of [false, true]) {
    const S = surface(sig, 9), got = draw(P, S, 'proj', { fluid, print: fluid ? 'jets' : 'chain' }), G = P.D.euclidGeom(), o = [0, 0, 0];
    for (const c of S.sc.cones) {
      const order = S.orders[c.f]; if (c.port || !(order > 2)) continue;
      projectEuclidInto(G, c.p, o); const far = Math.hypot(o[0] - G.cx, o[1] - G.cy) / G.Rpx; if (far > 0.93) continue;
      const mark = got.fills.find((f) => f.ink === '#e8e8ee' && f.row.length >= order && Math.hypot(...mid(f.row).map((v, i) => v - o[i])) < 2.5); if (!mark || Math.max(...mark.row.map((q) => Math.hypot(q[0] - o[0], q[1] - o[1]))) < 2) continue;
      // (its corners, on the plane)
      const long = mark.row.slice(0, order).map(([x, y]) => { const { p } = unprojectEuclid(G, x, y); return Math.hypot(p[0] - c.p[0], p[1] - c.p[1]); }), off = Math.max(...long) / Math.min(...long); n++; most = Math.max(most, far);
      assert.ok(off < 1.1, `${sig}${fluid ? ', over a fluid' : ''}: ${off.toFixed(2)} times as long one way as another, ${far.toFixed(2)} of the way to the rim`);
    }
  }
  assert.ok(n > 150 && most > 0.85, `${n} marks, the farthest ${most.toFixed(2)} of the way out`);
});
