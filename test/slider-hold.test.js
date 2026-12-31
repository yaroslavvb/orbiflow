// slider-hold.test.js — what a slider leaves where it is: what stands in the middle of the picture (src/slider-hold.js). His rule of Mon 30 Nov 2026: "improve the centering so that maybe the thing in the center moves the
// least"; and a slider that is taken back brings back the very picture. The class: every slider that changes a shape, a Length, a Twist and the side of a flat cell; the surfaces of the catalogue and typed ones, as they open and
// cut by a hand; every chart, at 1, 4 and 30 times; the middle where the surface opens, slid aside, and by a rim. What stands near the middle is read off the surface itself: the corners of its tiles, its cone points among them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternUnder } from './_pattern-hand.js';
import { byTiles } from './_slid.js';
import { rng } from './support.js';
import { precoded } from '../tools/jets-list.mjs';
import { cutsOf, deepestCusp, doCut, makeModel, pan, parseSignature, rangeOf, refresh, setLen, setTw, settle, shift, turnHeld } from '../src/model.js';
import { closedLines, geometry } from '../src/tree.js';
import { locate, tileHere } from '../src/tile-locate.js';
import { tilesAroundPoint } from '../src/tile-walk.js';
import { TileSet } from '../src/tile-set.js';
import { cuttablePieces } from '../src/pants-cuts.js';
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED, chartZoomMax, project, scaleAt, unproject } from '../src/chart.js';
import { EUCLID_WALLPAPER_CHARTS, euclidScaleAt, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { modelOf } from '../src/flat.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { bandPlayLine, levelLineIs } from '../src/band-line.js';
import { build } from '../src/figure-layout.js';
import { createPageAsk } from '../src/page-ask.js';
import { buildFluidDomain, picToDomMatrix, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';
import '../src/fluid-loop.js';                                // (the flags that a rebuild goes by)
import { createLoopDomain } from '../src/fluid-loop-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { ORIGIN, apply, dist, inv, matDiff, mul, slide, toOrigin, turnAbout } from '../src/hyp.js';
import { restoreGeoPose, snapGeoPose, stepAndSettleProbe } from '../src/play-cusp.js';

/** The catalogue's, and typed ones: every kind of end that has a slider beside every other. */
const TYPED = ['ooox', 'ooxx', 'xxxx', 'x*23', '22xx', 'ooooo', 'oooo', 'xxx', '33x', '*23x', 'o*23', '**2', '***', 'fff', 'off', 'o2f', '23f', '2ff', '*2223', '*22222', '*iii', '2i3i', 'iiii', 'o3i', 'ooi', '3*22', '22*i', '2*33', '*2*3', '*33*', '*|*|*', 'o33x', 'o3', 'ox', 'o*', 'xx3', 'xx*', 'xxf', '222f', '45*', '2if'];
const HYP = [...new Set([...precoded(), ...TYPED])].filter((s) => { const p = parseSignature(s); if (!p?.orders) return false; const m = makeModel(p); return m.kind === 'H' && cutsOf(m).length > 0; });
const FLAT = ['2222', 'o', '**', '*x', 'xx', '22*', '22x', '*2222', '2*22'];
/** 2222 has a slider once it is cut. */
const flat = (sig) => { const m = makeModel(sig); if (sig === '2222') doCut(m, { f: 0 }, { f: 1 }); return m; };
/** Its sliders: [set, id, the value, a hundredth of the slider]. */
const slidersOf = (m) => cutsOf(m).flatMap((c) => [[setLen, c.id, c.len, (rangeOf(m).hi - rangeOf(m).lo) / 100], ...(m.kind === 'E' ? !m.euclid || c.hasTwist : c.mir === undefined && c.cross === undefined && c.arc === undefined && c.halfFunnel === undefined && !c.elementary) ? [[setTw, c.id, c.tw, 0.01]] : []]);

/** The corners of a tile in the picture: its cone points, the feet of its seams, and where a cusp's horocycle crosses them. */
const cornersOf = (geo, t) => geo.hex[t.y].end.flatMap((e) => (e.kind === 'cone' ? [e.P] : [e.a, e.b])).map((p) => apply(t.M, p));
/** The tile in which the place `at` of the picture is: { y, par, its corners }. null: none is, in a funnel. */
function tileIn(st, at) { const geo = geometry(st), t = locate(geo, at); return t && { y: t.y, par: t.par, at: cornersOf(geo, t) }; }
/** That tile as the picture has it now: { mid, how far what stands at the place has gone, by the ways of its corners, each by how near to it that stands; most, the farthest that one of them went }. */
function went(st, was, at) {
  const geo = geometry(st), T = toOrigin(at), w = was.at.map((q) => 1 / (0.02 + dist(q, at) ** 2)), all = w.reduce((a, b) => a + b);
  let best = null, least = Infinity;
  for (const t of tilesAroundPoint(geo, at, 3, 9000) || []) if (t.y === was.y && t.par === was.par) { const c = cornersOf(geo, t), off = c.reduce((s, q, i) => s + w[i] * dist(q, was.at[i]), 0); if (off < least) { least = off; best = c; } }
  const way = [0, 1].map((k) => best.reduce((s, q, i) => s + (w[i] * (apply(T, q)[k] - apply(T, was.at[i])[k])) / all, 0));
  return { mid: Math.hypot(...way), most: Math.max(...best.map((q, i) => dist(q, was.at[i]))) };
}
/** It is cut about the first two of its ends that a cut goes round. → is there one? */
function cutOnce(m) {
  for (const ends of cuttablePieces(m.st)) for (let i = 0; i < ends.length; i++) for (let k = i + 1; k < ends.length; k++) try { doCut(m, ends[i], ends[k]); return true; } catch { /* too long, or no loop of that kind */ }
  return false;
}
/** A hand slides the picture, and the page stands it on another tile. */
const slideBy = (m, R) => { const w = 6.283 * R(), h = 0.15 + 0.4 * R(); pan(m, [0, 0], [h * Math.cos(w), h * Math.sin(w)]); settle(m); };

test('what stands in the middle of the picture stays there under every Length and every Twist, wherever a hand has slid it, on surfaces as they open and cut by a hand', () => {
  // (until Sun 27 Dec 2026 a Length held the line of its own cut, two to five from the middle: of 805 on these surfaces 86 took what stood there a tenth and more at a hundredth of the slider, and one 0.58)
  const R = rng(31), ways = [];
  for (const sig of HYP) for (const slides of [0, 1, 3]) for (const cuts of [0, 1]) {
    const m = makeModel(parseSignature(sig));
    if (m.st.elementary || (cuts && (slides === 1 || !cutOnce(m)))) continue;
    for (let i = 0; i < slides; i++) slideBy(m, R);
    const was = tileIn(m.st, ORIGIN); if (!was) continue;
    for (const [set, id, v, step] of slidersOf(m)) {
      set(m, id, v + step);
      ways.push({ says: `${sig}${cuts ? ', cut' : ''}, slid ${slides} times, the ${set === setLen ? 'Length' : 'Twist'} of ${id}`, twist: set === setTw, ...went(m.st, was, ORIGIN) });
      set(m, id, v);
      assert.ok(went(m.st, was, ORIGIN).most < 1e-8, `${ways.at(-1).says}: taken back`);
    }
  }
  assert.ok(ways.length > 800, `${ways.length} sliders`);
  for (const { says, twist, mid } of ways) assert.ok(mid < (twist ? 1e-9 : 0.04), `${says}: what stands in the middle goes by ${mid.toFixed(3)}`);
  ways.sort((a, b) => a.mid - b.mid);
  assert.ok(ways[Math.floor(0.9 * ways.length)].mid < 0.015, `nine in ten by less than ${ways[Math.floor(0.9 * ways.length)].mid.toFixed(3)}`);
});

test('a cone point, a mirror or a cut\'s line that runs through the middle stays there to the last digit', () => {
  const R = rng(5); let points = 0, lines = 0;
  for (const sig of ['3333', '22222', 'oo', 'o33', '33*23', 'xx3', '*2223', '2i3i', 'oof', '22xx']) for (const [set, id, v, step] of slidersOf(makeModel(parseSignature(sig)))) for (const share of [0, 0.3, 0.71]) {
    const m = makeModel(parseSignature(sig)), { hex, M } = m.geo, y = Math.floor(R() * hex.length), H = hex[y], e = H.end.findIndex((q) => q.kind !== 'cusp');
    // (a cone point; or a place on a side: at that share of a cuff)
    const E = H.end[e], p = E.kind === 'cone' ? E.P : apply(E.K, [Math.sinh((share * E.len) / 2), 0, Math.cosh((share * E.len) / 2)]);
    const S = toOrigin(apply(M[y], p)); m.st.view = mul(S, m.st.view); m.geo = geometry(m.st);
    const says = `${sig}, end ${e} of ${y} in the middle, slider ${id}`;
    set(m, id, v + 12 * step);
    const geo = geometry(m.st), near = Math.min(...(tilesAroundPoint(geo, ORIGIN, 2, 4000) || []).filter((t) => t.y === y).map((t) => { const Q = geo.hex[y].end[e]; return Q.kind === 'cone' ? dist(apply(t.M, Q.P), ORIGIN) : Math.abs(Math.asinh(apply(t.M, Q.n)[2])); }));
    assert.ok(near < 1e-7, `${says}: ${near.toExponential(1)} off`);
    if (E.kind === 'cone') points++; else lines++;
  }
  assert.ok(points > 10 && lines > 30, `${points} points, ${lines} lines`);
});

test('the sliders taken back bring back the very picture, in any order, let go of on the way and with others moved between', () => {
  // (a stroke there, let go of, and a stroke back held another line than the first had: 311 of 805 Lengths came back elsewhere, by up to 3.4)
  const R = rng(77); let walks = 0;
  for (const sig of [...HYP, ...FLAT]) for (const slides of [0, 2]) {
    const m = FLAT.includes(sig) ? flat(sig) : makeModel(parseSignature(sig)), E = m.kind === 'E';
    for (let i = 0; i < slides; i++) if (E) pan(m, [0, 0], [2 * R() - 1, 2 * R() - 1]); else slideBy(m, R);
    const all = slidersOf(m), { root } = m.st, view = m.st.view.slice(), { lo, hi } = rangeOf(m);
    const was = E || m.st.elementary ? null : tileIn(m.st, ORIGIN);
    for (let k = 0; k < 14; k++) { const [set, id] = all[Math.floor(R() * all.length)]; set(m, id, set === setLen ? lo + (Math.min(hi, 5) - lo) * R() : R() - 0.5); if (!E && R() < 0.4) settle(m); }
    for (const [set, id, v] of all.slice().sort(() => R() - 0.5)) set(m, id, v);
    if (was) assert.ok(went(m.st, was, ORIGIN).most < 1e-7, `${sig}, slid ${slides} times: ${went(m.st, was, ORIGIN).most} off`);
    else assert.ok(matDiff(m.st.view, view) < 1e-9 && (E || m.st.root === root), `${sig}, slid ${slides} times: ${matDiff(m.st.view, view)} off`);
    walks++;
  }
  assert.ok(walks > 150, `${walks} walks`);
});

test('a slider that is taken up again after a hand has slid the picture asks for the tiles near by alone', () => {
  // (the page looked for the picture as the slider had left it through four thousand tiles and found none: 5 to 13 ms in the first step, where one takes a hundredth of that. Found Mon 28 Dec 2026)
  const R = rng(3), { add } = TileSet.prototype; let n = 0;
  for (const sig of HYP) {
    const m = makeModel(parseSignature(sig)); if (m.st.elementary) continue;
    const [[set, id, v, step]] = slidersOf(m);
    set(m, id, v + step); slideBy(m, R); refresh(m);
    let asked = 0; TileSet.prototype.add = function (...a) { asked++; return add.apply(this, a); };
    try { set(m, id, v + 2 * step); } finally { TileSet.prototype.add = add; }
    assert.ok(asked < 600, `${sig}: ${asked} tiles`);
    n++;
  }
  assert.ok(n > 60, `${n} surfaces`);
});

// ---- the page's own sliders (page-cuts.js), in every chart, near and far

const CHARTS_H = [...new Set([...CHARTS, ...CHARTS_OFFERED, ...CHARTS_MORE])];
/** The wheel over [x, y] until the picture is so near. */
function nearer(S, [x, y], to) { for (let i = 0; i < 400 && S.page.view.patZoom < to; i++) { S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: -8, deltaMode: 0, wheelDeltaY: 120 }); S.frames(3); } S.frames(40); }
/** What stands in the middle of the pane, and how many px a unit has there. */
function inMiddle(S) {
  const [W, H] = S.size, { disc, m } = S, G = m.kind === 'E' ? disc.euclidGeom() : disc.hypGeom(), at = (m.kind === 'E' ? unprojectEuclid : unproject)(G, W / 2, H / 2);
  return { at: at.p, px: (m.kind === 'E' ? euclidScaleAt : scaleAt)(G, at.p), to: (p) => (m.kind === 'E' ? projectEuclid : project)(G, p) };
}

/** On the page: surfaces that open with a slider, and some that a hand has cut. */
const ON_PAGE = [['oo'], ['x*23'], ['of'], ['22xx'], ['***'], ['3333', 'cut'], ['22222', 'cut'], ['2i3i', 'cut'], ['ooo', 'cut']];
const onPage = ([sig, cut], chart) => { const model = makeModel(parseSignature(sig)); if (cut) assert.ok(cutOnce(model), sig); return patternUnder(sig, { chart, slides: true, model }); };

test('on the page: in every chart, at 1, 4 and 30 times, what stands in the middle of the pane stays, and the slider taken back brings the picture back to a hundredth of a px', () => {
  // (on the band the picture came back elsewhere along its line, 57 sliders of 66; zoomed in about another place than the middle what stood in the pane flew away, for the page held what lies in the middle of the disc)
  const rows = [];
  for (const one of ON_PAGE) for (const chart of CHARTS_H) for (const zoom of [1, 4, 30]) {
    if (zoom > chartZoomMax(chart)) continue;
    const S = onPage(one, chart);
    if (zoom > 1) nearer(S, [760, 300], zoom);
    for (const [what, id, v, step] of S.sliders()) {
      const { at, px } = inMiddle(S), was = tileIn(S.m.st, at), says = `${one}, ${chart}, ${zoom} times, ${what} of ${id}`;
      if (!was) continue;
      S.slide(what, id, v + step);
      rows.push({ says, zoom, mid: went(S.m.st, was, at).mid * px, twist: what === 'tw' });
      for (const u of [9, 20, 31]) S.slide(what, id, v + u * (what === 'tw' ? 0.01 : 0.05), u === 31);
      S.frames(20);
      for (const u of [14, 0]) S.slide(what, id, v + u * (what === 'tw' ? 0.01 : 0.05), !u);
      S.frames(20);
      const off = went(S.m.st, was, at).most * px;
      assert.ok(off < 0.01, `${says}: ${off.toFixed(3)} px off as the slider is back`);
    }
  }
  assert.ok(rows.length > 300, `${rows.length} sliders`);
  // (a hundredth of a Length is 0.064, and gives the tile in the middle another shape: at 30 times that shows)
  for (const { says, mid, zoom, twist } of rows) assert.ok(mid < (twist ? 0.02 : 12 * zoom), `${says}: what stands in the middle of the pane goes by ${mid.toFixed(1)} px`);
});

test('on the page: with the Surface in front the Pattern has a small pane of another shape, and what a slider holds there is what it holds in the large one, in every chart', () => {
  // (in the half-plane it was another place, .06 of the plane's unit off, and a slider that was taken back there did not bring the picture back. Found by a walk by lot, Sun 27 Dec 2026)
  for (const [sig, charts] of [['oo', CHARTS_H], ['o', EUCLID_WALLPAPER_CHARTS]]) for (const chart of charts) for (const zoom of [1, 5]) {
    const S = patternUnder(sig, { chart, slides: true }), { disc, page, parts } = S;
    if (zoom > 1) nearer(S, [760, 300], zoom);
    const was = parts.charts.placeInMiddle();
    const [width, height] = S.size, { layout } = parts;
    page.layout.mainTab = 'surface'; disc.rect = () => ({ left: 0, top: 0, width: 320, height: 240 }); parts.layout = { ...layout, frontPane: () => ({ width, height }) };
    const off = Math.max(...parts.charts.placeInMiddle().map((v, i) => Math.abs(v - was[i])));
    assert.ok(off < 1e-9, `${sig}, ${chart}, ${zoom} times: ${off.toFixed(4)} off`);
  }
});

test('on the page: on the band the line that the picture stands by lies level under every slider, near and far, and as the picture is zoomed out again', () => {
  const out = (S, [x, y]) => { for (let i = 0; i < 400 && S.page.view.patZoom > 1; i++) { S.say('wheel', 0, [x, y], { deltaX: 0, deltaY: 8, deltaMode: 0, wheelDeltaY: -120 }); S.frames(3); } S.frames(40); };
  let n = 0;
  for (const one of ON_PAGE) for (const zoom of [1, 4, 30, 400]) for (const nth of [0, 1, 2, 3]) {
    const S = onPage(one, 'band'), { m, page } = S, [what, id, v] = S.sliders()[nth] ?? []; if (!what) continue;
    const level = () => levelLineIs(m, ORIGIN, Math.PI / 2, -S.parts.charts.bandNow()), was = level(), says = `${one}, ${zoom} times, ${what} of ${id}`;
    assert.ok(was, `${says}: it opens on a line`);
    if (zoom > 1) nearer(S, [660, 330], zoom);
    for (const u of [7, 15, 24]) S.slide(what, id, v + u * (what === 'tw' ? 0.012 : 0.05), u === 24);
    assert.ok(!page.view.bandLost, `${says}: the page knows its line`);
    if (zoom > 1) out(S, [660, 330]);
    assert.equal(level()?.cut, was.cut, `${says}: its line lies level, ${page.view.bandDepth.toFixed(3)} under the middle`);
    n++;
  }
  assert.ok(n > 60, `${n} sliders`);
});

test('on the page: a surface that a hand cuts on the band stands there by the loop that it was opened on, and that lies level under the cut\'s sliders too, though it is no cut\'s line', () => {
  // (a Length of 1 more had the picture of 3333 lean by 14 degrees and a quarter of a Twist by 45, and Play along the strip did not come round after 44 of 120 sliders. Found Mon 28 Dec 2026)
  let loops = 0, n = 0;
  for (const sig of ['3333', '22222', '2i3i', 'o33', 'xx22']) for (const [i, k] of [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3]]) {
    const S = patternUnder(sig, { chart: 'band', slides: true }), { m, page, parts: { charts } } = S, ends = cuttablePieces(m.st)[0];
    if (!ends[k]) continue;
    doCut(m, ends[i], ends[k]); page.figure.L = build(createPageAsk(page, { fluidHasPiece: no }).viewOf());
    /** How far the nearest closed line lies off the place where the page has the one that the picture stands by. */
    const leans = () => { const d = charts.bandNow(), want = [0, Math.cosh(d), -Math.sinh(d)]; return Math.min(...closedLines(geometry(m.st), 7).flatMap(({ n }) => [1, -1].map((s) => Math.max(...want.map((v, j) => Math.abs(s * n[j] - v)))))); };
    const says = `${sig}, cut round ${i} and ${k}`, was = tileIn(m.st, ORIGIN), line = levelLineIs(m, ORIGIN, Math.PI / 2, -charts.bandNow());
    assert.ok(line && leans() < 1e-6, `${says}: it stands by a line`);
    loops += !!line.round;
    for (const [what, id, v] of S.sliders()) {
      S.slide(what, id, v + 0.06, true); assert.ok(bandPlayLine(m).len > 0, `${says}, ${what} of ${id}: Play goes along its line, and comes round`);
      S.slide(what, id, v + (what === 'tw' ? 0.25 : 1), true); assert.ok(!page.view.bandLost && leans() < 1e-6, `${says}, ${what} of ${id}: its line is ${leans().toFixed(3)} off level`);
      S.slide(what, id, v, true);
      assert.ok(!was || went(m.st, was, ORIGIN).most < 1e-7, `${says}, ${what} of ${id}: taken back`);
      n++;
    }
  }
  assert.ok(loops > 9 && n > 40, `${loops} stood by a loop, ${n} sliders`);
});

/** Riemann's sphere with the plane's far side in front, and a place there beside its infinity, which is at 600, 335.8: the nearer to that, the farther one can go in. (The plane, and the sphere elsewhere, end at 8 times) */
const FAR_SIDE = [1, 0, 0, 0, Math.cos(2.97), -Math.sin(2.97), 0, Math.sin(2.97), Math.cos(2.97)], farOut = (zoom) => [600 + 700 / Math.sqrt(zoom), 335.8 + 380 / Math.sqrt(zoom)];

test('on the page: a flat surface keeps the place in the middle of the pane itself, in the plane and on its two globes, near and far', () => {
  let n = 0;
  for (const sig of FLAT) for (const chart of EUCLID_WALLPAPER_CHARTS) for (const zoom of chart === 'riemann' ? [1, 4, 8, 1e3, 1e6] : [1, 4, 8]) {
    const S = patternUnder(sig, { chart, slides: true, model: flat(sig) }), { m } = S;
    if (zoom > 8) S.page.view.riemannView = FAR_SIDE;
    pan(m, [0, 0], [3.7, -2.2]); S.frames();
    if (zoom > 1) nearer(S, zoom > 8 ? farOut(zoom) : [760, 300], zoom);
    assert.ok(S.page.view.patZoom > 0.95 * zoom, `${sig}, ${chart}: it comes to ${S.page.view.patZoom} times`);
    /** The place in the middle, in steps along the lattice. */
    const steps = (p) => { const V = m.st.view, d = V[0] * V[4] - V[1] * V[3], x = (V[4] * (p[0] - V[2]) - V[1] * (p[1] - V[5])) / d, y = (V[0] * (p[1] - V[5]) - V[3] * (p[0] - V[2])) / d, { v1, v2 } = m.euclid ? modelOfEuclid(m.st) : modelOf(m.st), e = v1[0] * v2[1] - v1[1] * v2[0]; return [(x * v2[1] - y * v2[0]) / e, (v1[0] * y - v1[1] * x) / e]; };
    for (const [what, id, v, step] of S.sliders()) {
      const { at, px } = inMiddle(S), was = steps(at), view = m.st.view.slice(), says = `${sig}, ${chart}, ${zoom} times, ${what} of ${id}`;
      const off = () => { const now = steps(at); return Math.hypot(now[0] - was[0], now[1] - was[1]) * 4 * px; };
      S.slide(what, id, v + step); assert.ok(off() < 0.01, `${says}: ${off().toFixed(2)} px at a hundredth`);
      for (const u of [9, 31]) S.slide(what, id, v + u * (what === 'tw' ? 0.01 : 0.04), u === 31);
      assert.ok(off() < 0.01, `${says}: ${off().toFixed(2)} px a third of the slider on`);
      S.slide(what, id, v, true);
      assert.ok(matDiff(m.st.view, view) * px < 0.01, `${says}: ${matDiff(m.st.view, view) * px} px off as the slider is back`);
      n++;
    }
  }
  assert.ok(n > 80, `${n} sliders`);
});

test('the ink in the middle of the picture stays there while the fluid\'s piece is of the shape of a moment ago, and as a new one is made', () => {
  // (a hyperbolic piece is made anew once in nine or ten pictures, a flat one after each: slider-pace.js. The ink went with the frame of a pair of pants, 11 px in ten pictures of a quick Length and up to 56, and was brought
  // back with each new piece; on a flat surface that was so of a Twist alone, by the plane's own middle)
  const R = rng(9); let n = 0;
  for (const sig of ['oo', 'o33', 'x*23', 'of', '22xx', '***', 'o3i', ...FLAT]) for (const at of [[0, 0], [0.7, -0.4]]) {
    const E = FLAT.includes(sig), m = E ? flat(sig) : makeModel(parseSignature(sig)), place = E ? [...at, 1] : [...at, Math.hypot(1, ...at)];
    for (let i = 0; i < 3; i++) if (E) pan(m, [0, 0], [2 * R() - 1, 2 * R() - 1]); else slideBy(m, R);
    for (const [set, id, v, step] of slidersOf(m)) {
      set(m, id, v + step, false, place);
      const piece = buildFluidDomain(m), says = `${sig}, ${set === setLen ? 'the Length' : 'the Twist'} of ${id}`, stands = (d) => { const P = picToDomMatrix(m, d); return apply(P.M ?? P.Vi, place); }, was = stands(piece), apart = E ? (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) : dist;
      for (const u of [2, 4, 7]) { set(m, id, v + u * step, false, place); const now = stands(piece); assert.ok(apart(was, now) < 1e-6, `${says}: the ink went by ${apart(was, now).toFixed(4)} in ${u} hundredths`); }
      // (a hand moves the picture, and the piece goes with it as any does)
      if (!E) { pan(m, [0, 0], [0.1, 0]); const own = stands(buildFluidDomain(m)); assert.ok(own.every(Number.isFinite) && apart(was, stands(piece)) > 0.01, says); }
      set(m, id, v, false, place);
      n++;
    }
  }
  assert.ok(n > 40, `${n} sliders`);
});

// ---- the ink through the loop's own rebuilds of its piece (fluid-loop-domain.js), one in nine pictures

const quiet = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => null) }), no = () => false, yes = () => true, pt = (x, y) => [x, y, Math.hypot(1, x, y)];
/** How far two places of the piece are from one another, those over a wall of it among them. */
const apartIn = (d, p, q) => { const a = foldPoint(d, p).q, b = foldPoint(d, q).q; return Math.min(dist(a, b), ...d.walls.flatMap((w) => [w.g, w.gInv].filter(Boolean).map((g) => dist(apply(g, a), b)))); };
/**
 * A slider goes on for 24 pictures, a hundredth of a turn or half a hundredth of a Length in each, and what stands at `at` is in the middle of the pane. → how far a speck of ink is from the place of the pattern that it lay on, at the most:
 * one beside the middle under a Twist, which leaves that tile its shape, else the one in the middle.
 *   way   'play': the picture goes on by itself meanwhile;  'band': the page turns it about its middle;  'let': it is let go of, and told from the tile at its own middle;  'hand': and a hand slides it at once
 */
function speckOff(sig, { way, tc = '', at, twist }) {
  const m = makeModel(parseSignature(sig)), R = rng(12); if (!cutsOf(m).length) doCut(m, { f: 0 }, { f: 1 });
  tcClear(); if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  for (let i = 0; i < 2; i++) slideBy(m, R);
  let queue = null, pieces = 0, speck = null, piece = null, came = null, laid = null;
  const loop = { fluidDomain: null, fluidDomainKey: '', stepFrame: 0, jetSet: null }, dom = createLoopDomain({
    deps: quiet({ getModel: () => m, getPrintKind: () => 'jets' }), host: quiet({ perf: quiet(), spans: {}, scheduleLater: (_, f) => { queue = f; }, unscheduleLater: () => { queue = null; }, isPrintPaused: no }), loop, devLoop: {}, showEngine() {}, ui: quiet({ isStale: no }),
    ask: { standsIn: no, isFields: no, isJetsOn: yes, isClocksOverlay: no, usesFluidLayer: yes, overlayEngaged: no, engineLive: yes }, settings: quiet({ buildSet: () => null }), solve: quiet(), strokeRound: quiet(),
    fluidGL: quiet({ setDomain(_, { remapM }) { pieces++; if (speck) came = { piece, remapM }; } }),
  });
  dom.ensure();
  if (tc && !loop.fluidDomain.tc) return null;
  const [set, id, v, by] = slidersOf(m).find(([set]) => set === (twist ? setTw : setLen)), place = pt(...at), there = () => (m.st.elementary ? { M: m.st.view } : locate(geometry(m.st), place)), was = there();
  let here = twist ? [0, 1, 2, 3, 4, 5].map((a) => apply(turnAbout(place, a), apply(slide(ORIGIN, place), pt(0.12, 0.05)))).find((p) => matDiff(locate(geometry(m.st), p).M, was.M) < 1e-6) : place, most = 0, stays = true;
  // (stays: under Play the middle comes to another tile by and by, which the slider holds then)
  const lies = () => apply(picToDomMatrix(m, loop.fluidDomain).M, here), goes = (S) => { shift(m, S); here = apply(S, here); laid &&= apply(S, laid); was.M = mul(S, was.M); };
  speck = lies(); piece = loop.fluidDomain;
  // (a new piece has at each of its places the ink that the last one had where that place lay, folded into it as the card folds it. Over a wall of the piece that tears it; what stood in the middle of the pane as the two were laid on one
  // another, `laid`, is not to be torn, and is asked for)
  const picture = () => { loop.stepFrame++; const p = lies(), mid = (d) => apply(picToDomMatrix(m, d).M, laid), off = came ? apartIn(came.piece, apply(came.remapM, foldPoint(loop.fluidDomain, mid(loop.fluidDomain)).q), mid(came.piece)) : apartIn(loop.fluidDomain, p, speck); if (came || off < 1e-6) speck = p; came = null; piece = loop.fluidDomain; stays &&= way !== 'play' || !twist || matDiff(there().M, was.M) < 1e-5; if (stays) most = Math.max(most, off); const f = queue; queue = null; if (f?.()) { queue = f; laid = place; } };
  for (let i = 1; i <= 24; i++) {
    if (way === 'play') { goes(slide(ORIGIN, pt(0.008, 0.005))); settle(m); }
    set(m, id, v + 0.5 * i * by * (twist ? 2 : 1), true, place);
    const stood = dom.captureOldPicToDom(); refresh(m);
    if (way === 'band') { const S = turnAbout(place, 0.02); goes(S); turnHeld(m, S); }
    dom.ensure(true, stood); picture();
  }
  if (way === 'let' || way === 'hand') settle(m);
  for (let i = 0; i < 14; i++) { if (way === 'hand') { goes(slide(ORIGIN, pt(0.02, -0.01))); settle(m); } dom.ensure(true); picture(); }
  tcClear();
  assert.ok(pieces > 2 && pieces < 8, `${sig}: ${pieces} pieces in 38 pictures`);
  return most;
}
test('a speck of ink stays on its place of the pattern while its piece is made anew under a slider: alone, under Play, on the band, which turns the picture, and as the slider is let go of in a picture that is zoomed in', () => {
  // (let go of it lay up to 0.44 of the plane's unit aside until the next piece came, for the page has the picture told from the tile at its own middle then, and not the pane's; and 0.1 to 1.0 as a hand slid the picture at once. Each new
  // piece took the ink as it had lain nine pictures before, so on the band it was not turned with its line. Found Sun 27 Dec 2026. Play rests on the page while the scissors are on, and the sliders are there under them alone: here it
  // stands for whoever else may move the picture under a slider)
  tcSetRetryMs(0);
  let n = 0; const at = [1.1, 0.7];
  for (const twist of [true, false]) for (const tc of ['', 'c2.1.0.0']) for (const way of ['alone', 'play', 'band', 'let', 'hand']) for (const sig of twist ? ['oo', 'xxx', '3333', 'x*23', '22xx'] : ['oo', 'xxx', '3333', 'x*23', '***', 'ff']) {
    if (sig === 'ff' && (tc || way === 'band')) continue;
    if (twist && !slidersOf(makeModel(parseSignature(sig))).some(([set]) => set === setTw) && sig !== '3333') continue;
    const off = speckOff(sig, { way, tc, at, twist }); if (off === null) continue;
    // (a Length holds the middle of now, which Play takes on along the pattern: the speck is not quite that any more. And a tube, which has no tile, is held by the middle of now under a hand too)
    assert.ok(off < ((way === 'play' && !twist) || sig === 'ff' ? 0.04 : 1e-5), `${sig}${tc && ', in two colours'}, ${twist ? 'a Twist' : 'a Length'}, ${way}: ${off.toFixed(4)} off`);
    n++;
  }
  assert.ok(n > 50, `${n} runs`);
});
test('a speck of ink three units off the middle stays on its cone point, or on the foot of its seam, through a stroke of a Length and of a Twist: each new piece has the ink of the last one tile by tile', () => {
  // (On the cut that a Twist slides along the ink of the two sides meets half-way. QUEUE.md, 62: until Tue 29 Dec 2026 a piece had it by one motion, which is right in the middle of the pane alone: three units off the ink had left its cone point by up to 1.3 with one new piece)
  let n = 0, byOne = 0;
  for (const [sig, cut] of [['oo'], ['o33'], ['x*23'], ['2i3i'], ['3333', 1], ['22222', 1], ['*2223'], ['off']]) for (const twist of [false, true]) {
    const m = makeModel(parseSignature(sig)); if (cut) doCut(m, { f: 0 }, { f: 1 });
    const [set, id, v, by] = slidersOf(m).find(([set]) => set === (twist ? setTw : setLen)) || []; if (!set) continue;
    let queue = null, came = 0;
    const loop = { fluidDomain: null, fluidDomainKey: '', stepFrame: 0, jetSet: null }, dom = createLoopDomain({
      deps: quiet({ getModel: () => m, getPrintKind: () => 'jets' }), host: quiet({ perf: quiet(), spans: {}, scheduleLater: (_, f) => { queue = f; }, unscheduleLater: () => { queue = null; }, isPrintPaused: no }), loop, devLoop: {}, showEngine() {}, ui: quiet({ isStale: no }),
      ask: { standsIn: no, isFields: no, isJetsOn: yes, isClocksOverlay: no, usesFluidLayer: yes, overlayEngaged: no, engineLive: yes }, settings: quiet({ buildSet: () => null }), solve: quiet(), strokeRound: quiet(),
      fluidGL: quiet({ setDomain(piece, { over, remapM }) {
        if (!over) return;
        const { slide, from, to } = over, onto = byTiles(slide), was = slide.from, middles = (d, y) => d.shape.hex[y].end.filter((e, k) => e.kind !== 'cusp' && !(twist && m.st.pants[y][k].c === id)).map((e) => apply(d.shape.Ci[y], e.kind === 'cone' ? e.P : e.a)); came++;
        // (the same tiles of the picture as the slider has it now, and as the shape of the last piece has it: from tile to tile by the same steps)
        for (const t of slide.map.tiles({ ...slide.one, B: mul(inv(from), slide.one.B) }, (_, A) => A[8] < Math.cosh(4))) middles(piece, t.y).forEach((p, i) => {
          const at = apply(t.A, p), far = dist(ORIGIN, at); if (far < 2.5 || far > 3.5) return;
          const q = foldPoint(piece, apply(to, at)).q, stood = apply(mul(from, t.B), middles(was, t.y)[i]), off = apartIn(was, onto(q), stood); n++; byOne = Math.max(byOne, apartIn(was, apply(remapM, q), stood));
          assert.ok(off < 2e-5, `${sig}, ${twist ? 'a Twist' : 'a Length'}: ${off.toFixed(4)} from its place, ${far.toFixed(1)} off the middle`);
        });
      } }),
    });
    dom.ensure();
    for (let i = 1; i <= 24; i++) { loop.stepFrame++; set(m, id, v + i * by * (twist ? 1 : 0.5)); refresh(m); dom.ensure(true); const f = queue; queue = null; if (f?.()) queue = f; }
    assert.ok(came >= 2, `${sig}: ${came} pieces`);
  }
  assert.ok(n > 600 && byOne > 0.3, `${n} places; by one motion up to ${byOne.toFixed(2)} off`);
});
test('and it goes on with the picture as Play does after the slider\'s last step, as Play tries its way on the surface itself and takes it back, and as a step that led too deep into a cusp is taken back', () => {
  // (Play stands for whoever moves the picture, as above. These are the ways in which the page puts its view, and by each of them the slider's hold had lost the picture: till the next piece came the ink stood aside by up to 0.12. A step into a cusp is
  // taken back under a hand too. Found Sun 27 Dec 2026)
  let n = 0, short = 0;
  for (const [sig, chart] of [['oo', 'disc'], ['ooi', 'disc'], ['o3i', 'soft'], ['x*23', 'band'], ['2i3i', 'klein'], ['oi', 'uhp'], ['3333', 'disc']]) {
    const model = makeModel(parseSignature(sig)); if (!cutsOf(model).length) doCut(model, { f: 0 }, { f: 1 });
    const S = patternUnder(sig, { chart, slides: true, plays: true, model }), { m, disc, size: [W, H], parts: { play, camera } } = S;
    play.goOn(true); S.frames(40); assert.ok(play.getPlay(), `${sig}: Play runs`);
    for (const [what, id, v, step] of S.sliders()) {
      const piece = buildFluidDomain(m), [x, y] = unproject(disc.hypGeom(), W / 2, H / 2).p, from = S.gone(), went = (g) => mul(S.gone(), inv(g));
      const lies = () => apply(picToDomMatrix(m, piece).M, apply(went(from), pt(x, y))), was = lies();
      const stays = (when) => { const off = apartIn(piece, lies(), was); assert.ok(off < 1e-6, `${sig} in ${chart}, ${what} of ${id}, ${when}: ${off.toFixed(4)} off`); n++; };
      S.slide(what, id, v + 5 * step); stays('the slider');
      for (let i = 1; i <= 12; i++) { S.frames(); stays(`picture ${i} of Play`); }
      const pose = snapGeoPose(m); for (let i = 0; i < 6; i++) stepAndSettleProbe(m, slide(ORIGIN, pt(0.5, 0.3)));
      restoreGeoPose(m, pose); stays('a way tried and taken back');
      const X = deepestCusp(m.geo, tileHere(m.geo)), before = S.gone();
      if (X) { camera.moveStep({ S: slide(ORIGIN, pt((-20 * X[0]) / X[2], (-20 * X[1]) / X[2])) }); stays('a step into the cusp'); short += dist(ORIGIN, apply(went(before), ORIGIN)) < Math.asinh(20) - 0.1; camera.moveStep({ S: inv(went(before)) }); }
      S.slide(what, id, v, true);
    }
  }
  assert.ok(n > 100 && short > 5, `${n} pictures, ${short} steps cut short`);
});
