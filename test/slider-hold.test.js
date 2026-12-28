// slider-hold.test.js — what a slider leaves where it is: what stands in the middle of the picture (src/slider-hold.js). His rule of Mon 30 Nov 2026: "improve the centering so that maybe the thing in the center moves the
// least"; and a slider that is taken back brings back the very picture. The class: every slider that changes a shape, a Length, a Twist and the side of a flat cell; the surfaces of the catalogue and typed ones, as they open and
// cut by a hand; every chart, at 1, 4 and 30 times; the middle where the surface opens, slid aside, and by a rim. What stands near the middle is read off the surface itself: the corners of its tiles, its cone points among them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternUnder } from './_pattern-hand.js';
import { rng } from './support.js';
import { precoded } from '../tools/jets-list.mjs';
import { cutsOf, doCut, makeModel, pan, parseSignature, rangeOf, setLen, setTw, settle } from '../src/model.js';
import { geometry } from '../src/tree.js';
import { locate } from '../src/tile-locate.js';
import { tilesAroundPoint } from '../src/tile-walk.js';
import { cuttablePieces } from '../src/pants-cuts.js';
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED, chartZoomMax, project, scaleAt, unproject } from '../src/chart.js';
import { EUCLID_WALLPAPER_CHARTS, euclidScaleAt, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { modelOf } from '../src/flat.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { levelLineIs } from '../src/band-line.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { ORIGIN, apply, dist, matDiff, mul, toOrigin } from '../src/hyp.js';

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
