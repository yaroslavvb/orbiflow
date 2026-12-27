// The flat pillow 2222 is cut on the page's own shape too (src/body-pillow.js). His ask of Wed 23 Dec 2026, 23:06: "Ideally, use the same shape, and the cut functionality works with it." Till the next day
// a cut of it put two bare balls on a neck in its place, the one surface with a cut of his own that still did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, mul } from '../src/hyp.js';
import { AREA, modelOf } from '../src/flat.js';
import { canCutM, decode, doCut, doJoin, encode, featuresOf, makeModel, piecesOf, preview, setLen, setTw, viewToken } from '../src/model.js';
import { createBodyFigure, wordOf } from '../src/body-figure.js';
import { asItOpens, isPillow } from '../src/body-pillow.js';
import { figureOf, giveFigure, printedShape } from '../src/printed-shapes.js';
import { makeOpen, openOf } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { tcAddressText, tcSigOf } from '../src/fluid-domain-key.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { baseFluidDomain, tcPlanOn } from '../src/fluid-domain.js';
import { tcCopyWord, tcPillowAnew, tcStandOn, tcStanding } from '../src/tc-kernel.js';

const PAIRS = [[0, 1], [0, 3], [0, 2], [1, 2], [2, 3], [1, 3]];
/** A pillow, its figure, and what the page does to the two. */
function pillow(address = 'k=2222') {
  const m = decode(address), figure = createBodyFigure(m);
  giveFigure(m, figure); figure.cutAs(m); figure.stand(1, 0); figure.stand(1, 5000);
  assert.ok(figureOf(m) === figure && printedShape(m) === figure.id, 'the page asks for it as for the others');
  let at = 5000;
  const rest = () => { at += 1; figure.stand(1, at); at += 2000; figure.stand(1, at); };
  const change = (f) => { const before = { ...m }; f(); figure.after(before, m); giveFigure(m, figure); };
  return { m, figure, rest, cut: (a, b) => change(() => doCut(m, { f: a }, { f: b })), join: () => change(() => doJoin(m, 1)), shape: () => figure.record(m) };
}
/** Where the points of the shape lie in the picture. */
const placesOf = ({ m, shape }) => { const s = shape(), M = mul(m.st.view, s.home), { places } = s.mesh.at(1); return Array.from({ length: places.length / 3 }, (_, i) => apply(M, [places[3 * i], places[3 * i + 1], 1])); };

test('it is the page\'s own shape, point for point, and wears the pattern as that does', () => {
  const p = pillow(), s = p.shape(), { pos } = s.mesh.at(1);
  assert.ok(isPillow(p.m) && asItOpens(p.m) && !isPillow(makeModel('o')) && !isPillow(makeModel('3333')));
  assert.deepEqual([s.id, s.kappa, s.front, p.figure.cuts], ['painted-flat', 0, 'down', []]);
  // (the names of its cone points stand by the four tips, and each tip shows that cone point of the pattern)
  const { pts, v1, v2 } = modelOf(p.m.st), { places } = s.mesh.at(1);
  for (const q of p.figure.marks([0, -1, 0])) {
    const i = Array.from({ length: pos.length / 3 }, (_, k) => k).find((k) => Math.hypot(pos[3 * k] - q.x[0], pos[3 * k + 1] - q.x[1], pos[3 * k + 2] - q.x[2]) < 1e-6);
    const x = places[3 * i] + s.home[2] - pts[q.f][0], y = places[3 * i + 1] + s.home[5] - pts[q.f][1];
    assert.ok(Math.abs(x / v1[0] - Math.round(x / v1[0])) < 1e-6 && Math.abs(y / v2[1] - Math.round(y / v2[1])) < 1e-6, `${q.key} at ${x}, ${y}`);
  }
});

test('a cut about any two of its points opens there, as wide everywhere, and the pattern stands still', () => {
  for (const [a, b] of PAIRS) {
    const p = pillow(), was = placesOf(p), loop = p.figure.loopAbout(p.m, [{ f: a }, { f: b }]), says = `${a} and ${b}`;
    assert.ok(loop?.tri.length > 100 && p.figure.dashes().length > 10, `${says}: the loop is drawn before the cut`);
    p.cut(a, b);
    assert.deepEqual(p.figure.cuts, [1]);
    const now = placesOf(p);
    assert.ok(Math.max(...was.map((q, i) => Math.hypot(q[0] - now[i][0], q[1] - now[i][1]))) < 1e-9, `${says}: a point of the shape shows another place`);
    p.rest();
    const { cut } = p.figure, { pos } = p.shape().mesh.at(1), [one, two] = cut.sides, s = p.shape(), row = AREA / p.m.st.len;
    // the rims: the same points on either side, half-way between two rows of cone points, and a gap between
    assert.ok(one.rim.length > 60 && one.rim.length === two.rim.length && one.rim.every((v, k) => cut.twin[v] === cut.twin[two.rim[k]]), `${says}: the two rims`);
    for (const v of one.rim) { const y = (s.mesh.at(1).uv[2 * v + 1] + s.home[5]) / row - 0.5; assert.ok(Math.abs(y - Math.round(y)) < 0.02, `${says}: a point of the cut lies at ${y} of the way`); }
    const gaps = one.rim.map((v, k) => Math.hypot(...[0, 1, 2].map((q) => pos[3 * v + q] - pos[3 * two.rim[k] + q])) / p.figure.size);
    assert.ok(Math.min(...gaps) > 0.1 && Math.max(...gaps) < 0.16, `${says}: gaps from ${Math.min(...gaps).toFixed(3)} to ${Math.max(...gaps).toFixed(3)}`);
    // two halves, each with two of the points, and nothing lost
    const half = (f) => { const q = p.figure.marks([0, -1, 0]).find((x) => x.f === f), j = Array.from({ length: cut.tri.length }, (_, k) => k).find((k) => Math.hypot(...[0, 1, 2].map((c) => pos[3 * cut.tri[k] + c] - q.x[c])) < 1e-6); return cut.open.piece[(j - (j % 3)) / 3]; };
    assert.equal(half(a), half(b), says);
    assert.ok([0, 1, 2, 3].filter((f) => f !== a && f !== b).every((f) => half(f) !== half(a)), says);
    assert.ok(cut.sides.every((x) => x.count > 200) && cut.band.filter((x) => x < 0).length + one.count + two.count === cut.tri.length / 3);
    // closed again it is the shape to the last point
    p.figure.stand(0, 1e6);
    const shut = p.shape().mesh.at(1).pos, home = pillow().shape().mesh.at(1).pos;
    for (let i = 0; i < home.length; i++) assert.ok(Math.abs(shut[i] - home[i]) < 1e-6, `${says}: closed`);
  }
});

// (R2 and S2 stand on one side of the pillow's cut and P2 and Q2 on the other, so it is one cut by either name. By the other name blue and green had changed places on the shape and in the pattern, and Time + Color was gone)
test('a cut that is there already, asked for by the two ends on either side of it and in either order, is shown and changes nothing else: on 2222 as elsewhere', () => {
  const told = ({ kind, st }) => JSON.stringify(kind === 'E' ? [st.pair, st.other, st.len, st.tw, st.view] : [st.pants, Object.entries(st.cuts).map(([id, { len, tw }]) => [id, len, tw]), st.root, st.view]);
  // (the pillow as it opens, drawn out and twisted, and told from another pair since a cut)
  const pillows = [() => {}, (m) => { setLen(m, 1, 1.6); setTw(m, 1, 0.4); }, (m) => { doCut(m, { f: 1 }, { f: 2 }); doJoin(m, 1); }];
  for (const [sig, ...ways] of [['2222', ...pillows], ['3333', () => {}], ['22222', () => {}], ['o22', () => {}]]) for (const way of ways) {
    const made = () => { const m = makeModel(sig); way(m); return m; }, ends = featuresOf(made()).map((x) => x.end);
    let shown = 0;
    for (const x of ends) for (const y of ends) {
      const m = made();
      if (!canCutM(m, x, y).ok) continue;
      tcSet({ ...tcParse('c2.1'), sig: tcSigOf(m) });
      const was = told(m), { fresh } = doCut(m, x, y), says = `${sig}, cut about ${JSON.stringify([x, y])}`;
      if (fresh) continue;
      shown++;
      assert.equal(told(m), was, says);
      assert.equal(tcAddressText(m), 'c2.1', `${says}: Time + Color goes on`);
      assert.equal(piecesOf(m).length, 2, says);
    }
    assert.ok(shown >= (sig === '2222' ? 4 : 2), `${sig}: ${shown}`);
  }
  tcClear();
});

test('the loop about any two of its points closes, however the pillow stands and is told', () => {
  // (from 02.13 at 2.83 and a quarter turn the loop about the first two lies along points of the seam: told by the last digit of either copy it ended there, and the page threw)
  for (const e of ['01.32_2_0_0', '02.13_2.82843_0.25_0', '03.12_2_0_0', '01.32_4.1_0.37_0', '13.02_0.9_-0.5_0']) for (const [a, b] of PAIRS) {
    const { m, figure } = pillow(`k=2222&e=${e}`), can = preview(m, { f: a }, { f: b }).ok, loop = figure.loopAbout(m, [{ f: a }, { f: b }]);
    assert.equal(!!loop, can, `${e}, ${a} and ${b}`);
    if (!loop) continue;
    const { pos } = figure.record(m).mesh.at(1), { tri } = figure.cut, at = (k) => [0, 1, 2].map((q) => [0, 1, 2].reduce((s, c) => s + loop.at[3 * k + c] * pos[3 * tri[3 * loop.tri[k] + c] + q], 0));
    const P = loop.tri.map((_, k) => at(k));
    assert.ok(P.every((p, k) => Math.hypot(...p.map((v, q) => v - P[(k + 1) % P.length][q])) < 0.15 * figure.size), `${e}, ${a} and ${b}: it goes from triangle to triangle, and back to where it began`);
  }
});

test('a slider moves the pattern on the shape and not the shape, and a join closes it', () => {
  const p = pillow();
  p.cut(0, 2); p.rest();
  const { cut } = p.figure, stood = p.shape().mesh.at(1).pos.slice(), first = wordOf(p.m);
  setLen(p.m, 1, 4); setTw(p.m, 1, -0.3);
  const s = p.shape(), { uv, tri, pos } = s.mesh.at(1), { pts, v1, v2 } = modelOf(p.m.st);
  assert.notEqual(wordOf(p.m), first);
  assert.equal(p.figure.cut, cut);
  assert.deepEqual(pos, stood);
  // every triangle the way round it was, and all of the pillow once: twice the area of a tile is that of the lattice
  let all = 0;
  for (let j = 0; j < tri.length; j += 3) { const [a, b, c] = [tri[j], tri[j + 1], tri[j + 2]], area = ((uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) - (uv[2 * b + 1] - uv[2 * a + 1]) * (uv[2 * c] - uv[2 * a])) / 2; assert.ok(area < 1e-9, `${area}`); all -= area; }
  assert.ok(Math.abs(all - Math.abs(v1[0] * v2[1]) / 2) < 1e-6 && pts.length === 4, `${all}`);
  p.join();
  assert.deepEqual([p.figure.cuts, p.figure.moving], [[], true]);
  p.rest();
  const { pos: shut } = p.shape().mesh.at(1), home = pillow().shape().mesh.at(1).pos;
  for (let i = 0; i < home.length; i++) assert.ok(Math.abs(shut[i] - home[i]) < 1e-6);
  p.cut(1, 3); p.rest();
  assert.deepEqual(p.figure.cuts, [1]);
});

test('an address that comes cut and slid opens on it, and Unfold opens it from there in the petals that it has at home', () => {
  const petals = (m) => { whole(makeOpen(m, 1)); return openOf(m, 1).petals; }, at = petals(pillow().m);
  for (const [a, b] of [['01', '32'], ['03', '12'], ['02', '13'], ['31', '20'], ['12', '03']]) for (const [len, tw] of [[2, 0], [0.9, -0.4], [4.4, 0.5]]) {
    const { m, figure, shape } = pillow(`k=2222&e=${a}.${b}_${len}_${tw}_1`), { pts, v1, v2 } = modelOf(m.st), s = shape(), { places } = s.mesh.at(1), says = encode(m);
    assert.deepEqual(figure.cuts, [1], says);
    for (let f = 0; f < 4; f++) {
      let near = Infinity;
      for (let i = 0; i < places.length / 3; i++) { const y = places[3 * i + 1] + s.home[5] - pts[f][1], v = Math.round(y / v2[1]), x = places[3 * i] + s.home[2] - pts[f][0] - v * v2[0]; near = Math.min(near, Math.hypot(x - v1[0] * Math.round(x / v1[0]), y - v * v2[1])); }
      assert.ok(near < 1e-5, `${says}: cone point ${f} is not on it by ${near}`);
    }
    if (len !== 2) assert.equal(petals(m), at, says);
  }
});

test('a tap means the cone point that is near, the cut where its cuffs are, and nothing in the middle of a face', () => {
  const p = pillow(), tap = (x, z) => { const h = p.figure.hit([x * p.figure.size, -9, z * p.figure.size], [0, 1, 0]); return h && (h.none ? 'none' : h.key); }, tips = p.figure.marks([0, -1, 0]).filter((q) => q.f !== undefined);
  for (const q of tips) assert.equal(p.figure.hit([q.x[0], -9, q.x[2]], [0, 1, 0])?.key, q.key);
  assert.equal(tap(0, 0), 'none');
  assert.equal(tap(2, 2), null);
  p.cut(0, 1); p.rest();
  const { pos } = p.shape().mesh.at(1), { sides: [side], tri } = p.figure.cut, near = Array.from({ length: side.count }, (_, k) => 3 * (side.from + k)).map((j) => [0, 1, 2].map((q) => (pos[3 * tri[j] + q] + pos[3 * tri[j + 1] + q] + pos[3 * tri[j + 2] + q]) / 3)).reduce((a, b) => (b[1] < a[1] ? b : a));
  assert.equal(p.figure.hit([near[0], -9, near[2]], [0, 1, 0])?.key, 'c1');
  assert.equal(p.figure.rims().length, 2);
  assert.deepEqual(p.figure.marks([0, -1, 0]).map((q) => q.key), ['f0', 'f1', 'f2', 'f3', 'c1']);
});

test('its address brings a cut back where he left it, however far he has slid it', () => {
  // (until Thu 24 Dec 2026, 15:00, the mark was the one that draws the pattern out the least at the Length and Twist of the address: from about Length 2.9 a level cut came back winding round the shape)
  for (const [a, b] of PAIRS.flatMap(([x, y]) => [[x, y], [y, x]])) {
    const p = pillow(); p.cut(a, b);
    for (const [len, tw] of [[2, 0], [0.8, 0.5], [3, 0.2], [4, -0.3], [5, 0.45], [5, -0.5]]) {
      setLen(p.m, 1, len); setTw(p.m, 1, tw); p.shape();
      const again = decode(encode(p.m)), figure = createBodyFigure(again), says = `${a} and ${b}, Length ${len}, Twist ${tw}`;
      figure.cutAs(again);
      // (the same line on the shape; and the same print there, which an address may show from another place: as far from point to point)
      const rim = (f) => f.cut.sides[0].rim.map((v) => [0, 1, 2].map((k) => f.cut.X[3 * v + k])), now = rim(figure);
      for (const q of rim(p.figure).filter((_, i) => i % 5 === 0)) assert.ok(Math.min(...now.map((r) => Math.hypot(...r.map((v, k) => v - q[k])))) < 0.05 * p.figure.size, `${says}: the cut runs elsewhere`);
      const far = (f, m) => { const { places } = f.record(m).mesh.at(1); return Array.from({ length: 12 }, (_, i) => Math.hypot(places[3 * (40 * i + 40)] - places[3 * 7], places[3 * (40 * i + 40) + 1] - places[3 * 7 + 1])); }, were = far(p.figure, p.m);
      far(figure, again).forEach((d, i) => assert.ok(Math.abs(d - were[i]) < 1e-3, `${says}: the print is another one, ${d} and ${were[i]}`));
    }
  }
});

test('the page of its link has the shape of this one, cut once or twice, with an assignment that waits for its print or with none; and the link says no more than it must', (t) => {
  // (`copy=` was said only under a print that shows the assignment, page-url.js. Else the names on its points stood on their heads in the page of the link, and after a second cut the bands went round it another way. Found Sat 26 Dec 2026)
  t.after(tcClear);
  const BOTH = PAIRS.flatMap(([a, b]) => [[a, b], [b, a]]), lies = (figure, m) => figure.formOf(m).split('|')[1].split(',').slice(0, 4).join();   // (but for a slide of the whole, which is the same shape)
  let said = 0, silent = 0;
  for (const law of ['', 'c2.1.0.0_t2.0.0.1']) for (const first of BOTH) for (const second of [null, ...BOTH.filter((_, i) => i % 3 === 0)]) {
    const { m, figure, join } = pillow(), count = () => { if (law) tcPlanOn(m, baseFluidDomain(m), true); };
    tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    for (const [a, b] of second ? [first, second] : [first]) {
      if (m.st.vis) join();
      count(); const before = { ...m }; doCut(m, { f: a }, { f: b }); m.st.view = tcPillowAnew(before.st, m.st, baseFluidDomain(m)); figure.after(before, m); count();
    }
    const word = tcCopyWord(tcStanding(m.st), null, false), link = `${encode(m)}&v=${viewToken(m)}`, opened = (copy) => { const n = decode(link); if (copy) tcStandOn(n.st, copy); return lies(createBodyFigure(n), n); }, says = `${law || 'none'}, ${first}, ${second}: ${link}&copy=${word}`;
    assert.equal(opened(word), lies(figure, m), says);
    if (word) { said++; assert.notEqual(opened(''), lies(figure, m), `${says}, for nothing`); } else silent++;
  }
  assert.ok(said > 20 && silent > 20, `${said} links say it, and ${silent} do not`);
});
