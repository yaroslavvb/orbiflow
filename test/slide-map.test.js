// slide-map.test.js — how the pattern of a hyperbolic surface lies in that of the shape that it had before a slider's step (src/slide-map.js, src/fluid-domain-slide.js), by which the fluid's ink goes with a slider. His note of Fri 18 Dec 2026, 10:09: "the
// jets are moving nice, but they're jerky. Find a way to move this motion with less jerkiness". The class: every Length and every Twist, of the catalogue's surfaces and of forty typed names, a small step, a wide one, and from end to end; the pieces of
// the fluid on every kind of end, cut by a hand, under Time + Color, on sheets and on tubes; and the card's own words for the map beside these.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shader } from './_glsl-card.js';
import { glsl } from './_glsl.js';
import { byTiles, hexagonTold } from './_slid.js';
import { rng } from './support.js';
import { precoded } from '../tools/jets-list.mjs';
import { cutsOf, doCut, makeModel, pan, parseSignature, piecesOf, refresh, setLen, setTw, settle } from '../src/model.js';
import { FLIP_X, I3, ORIGIN, apply, dist, inv, mdot, mul, toOrigin, unitPt } from '../src/hyp.js';
import { COLLAR, CUSP, FUNNEL, MOST_SIDES, coverOf, shapeNow, slideMap } from '../src/slide-map.js';
import { coshGapLe } from '../src/tile-walk.js';
import { buildFluidDomain, picToDomMatrix, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';
import { isSlid, middleOf, slideBetween, slideInWindow } from '../src/fluid-domain-slide.js';
import { WIN_BAND, WIN_DISC, WIN_UHP, fromWin, toWin } from '../src/fluid-hyp-window.js';
import { waysBetween } from '../src/tc-inks.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { SLIDE_FS, SLIDE_WINDOW_FS } from '../src/fluid-slide-shaders.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';

/** The catalogue's, and typed ones: every kind of end that has a slider beside every other. */
const TYPED = ['ooox', 'ooxx', 'xxxx', 'x*23', '22xx', 'ooooo', 'oooo', 'xxx', '33x', '*23x', 'o*23', '**2', '***', 'fff', 'off', 'o2f', '23f', '2ff', '*2223', '*22222', '*iii', '2i3i', 'iiii', 'o3i', 'ooi', '3*22', '22*i', '2*33', '*2*3', '*33*', '*|*|*', 'o33x', 'o3', 'ox', 'o*', 'xx3', 'xx*', 'xxf', '222f', '45*', '2if'];
const HYP = [...new Set([...precoded(), ...TYPED])].filter((s) => { const p = parseSignature(s); if (!p?.orders) return false; const m = makeModel(p); return m.kind === 'H' && !m.st.elementary && cutsOf(m).length > 0; });
const twists = (c) => c.mir === undefined && c.cross === undefined && c.arc === undefined && c.halfFunnel === undefined && !c.elementary;

/** Every slider of a surface moved so far, one after another, from the shape that it opens in: go({ says, kind, was, now }). `far`: [the Length made how many times as long, and as many times shorter; the Twist, on and back]. */
function everySlider(sig, [len, tw], go) {
  const m = makeModel(parseSignature(sig));
  for (const { id, len: L, tw: T = 0, ...c } of cutsOf(m).map((c) => ({ ...c }))) for (const [kind, set, from, to] of [['Length', setLen, L, L * len], ['Length', setLen, L, L / len], ...(twists(c) ? [['Twist', setTw, T, T + tw], ['Twist', setTw, T, T - tw]] : [])]) {
    const was = shapeNow(m.geo);
    set(m, id, to, true); refresh(m);
    go({ says: `${sig}, the ${kind} of ${id} from ${from.toFixed(2)} to ${to.toFixed(2)}`, kind, was, now: m.geo, m });
    set(m, id, from, true); refresh(m);
  }
}
/** The place at the share t of the side k of a hexagon. */
function onSide({ from, sides }, k, t) { const a = from[k], b = from[(k + 1) % from.length], { d } = sides[k]; return unitPt([0, 1, 2].map((i) => Math.sinh(d * (1 - t)) * a[i] + Math.sinh(d * t) * b[i])); }
/** The map's slopes at the place p of a hexagon: { det, most: how many times as long, or as short, it makes a line there }. */
function slopes(h, par, p, e = 1e-5) {
  const at = inv(toOrigin(p)), to = toOrigin(h.onto(par, p, [0, 0, 1]));
  const along = (v) => { const [q, r] = [v, [-v[0], -v[1], v[2]]].map((w) => apply(to, h.onto(par, apply(at, w), [0, 0, 1]))); return [(q[0] - r[0]) / (2 * e), (q[1] - r[1]) / (2 * e)]; };
  const a = along([Math.sinh(e), 0, Math.cosh(e)]), b = along([0, Math.sinh(e), Math.cosh(e)]), det = a[0] * b[1] - a[1] * b[0];
  const S = Math.hypot((a[0] + b[1]) / 2, (a[1] - b[0]) / 2) + Math.hypot((a[0] - b[1]) / 2, (a[1] + b[0]) / 2);
  return { det, most: Math.max(S, S / Math.abs(det)) };
}
/** Places all over a hexagon, on both its sides. */
function* inside(h, R, N) { for (const par of [0, 1]) for (let k = 0; k < h.m; k++) for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) { const s = (i + 0.5) / R, E = onSide(h, k, (j + 0.5) / N), rho = Math.hypot(E[0], E[1]) || 1e-300, d = s * Math.asinh(rho); yield [par, [(Math.sinh(d) * E[0]) / rho, (Math.sinh(d) * E[1]) / rho, Math.cosh(d)]]; } }

const STEPS = { small: [[1.08, 0.03], 1.15, 1.09], wide: [[1.3, 0.12], 1.7, 1.4] };

for (const [size, [far, mostLen, mostTw]] of Object.entries(STEPS)) test(`a ${size} step of any slider: two tiles agree on the side that they share, no place is turned over, and a line is drawn out by so much at the most`, () => {
  let sides = 0, places = 0, moves = 0;
  for (const sig of HYP) everySlider(sig, far, ({ says, kind, was, now }) => {
    const map = slideMap(now, was), u = [0, 0, 1], v = [0, 0, 1];
    moves++;
    now.nb.forEach((pars, y) => pars.forEach((_, par) => map.stepsFrom(y, par).forEach((r) => {
      const h = map.hexes[y], g = map.hexes[r.y], back = inv(r.a); if (h.isFlat || g.isFlat) return;
      for (let k = 0; k < h.m; k++) for (const t of [0.03, 0.31, 0.5, 0.88]) {
        const p = onSide(h, k, t), q = apply(back, p); if (!g.lines.every((l) => mdot(l, q) > -1e-7)) continue;
        assert.ok(dist(h.onto(par, p, u), apply(r.b, g.onto(r.par, q, v))) < 1e-6, `${says}: a side of ${y} is torn`); sides++;
      }
    })));
    map.hexes.forEach((h) => { if (h.isFlat || h.isStill) return; for (const [par, p] of inside(h, 3, 2)) { const { det, most } = slopes(h, par, p); assert.ok(det > 0 && most < (kind === 'Length' ? mostLen : mostTw), `${says}: ${det > 0 ? `drawn out ${most.toFixed(3)} times` : 'turned over'}`); places++; } });
  });
  assert.ok(moves > 370 && sides > 20000 && places > 9000, `${moves} moves, ${sides} places on sides, ${places} inside`);
});

test('a slider pulled from end to end turns no place over either', () => {
  for (const sig of ['oo', 'o2', '*2223', 'oi', '22*i', 'off', '23x', 'ooo', '***', '*|*|*', 'o33x', '2i3i']) {
    const m = makeModel(parseSignature(sig));
    for (const { id, len, ...c } of cutsOf(m).map((c) => ({ ...c }))) for (const [set, ends, home] of [[setLen, [0.6, 7], len], ...(twists(c) ? [[setTw, [-0.5, 0.5], c.tw || 0]] : [])]) for (const [a, b] of [ends, [...ends].reverse()]) {
      set(m, id, a, true); refresh(m); const was = shapeNow(m.geo); set(m, id, b, true); refresh(m);
      for (const h of slideMap(m.geo, was).hexes) if (!h.isFlat && !h.isStill) for (const [par, p] of inside(h, 4, 3)) assert.ok(slopes(h, par, p).det > 0, `${sig}, slider ${id} from ${a} to ${b}`);
      set(m, id, home, true); refresh(m);
    }
  }
});

test('nothing is torn: two places side by side, one on either side of a tile\'s side or of the segment between two cone points of order 2, were side by side before, under a Length and a Twist from the view that a surface opens in', () => {
  // (the tiles beside one another are asked for above, but for one with nothing in it, two cone points of order 2 and their cut. 22∗∞ opens with that line through the middle of the pane, which was to stay: so the ink on either side of it stayed too, and was
  // cut in two along the line, by .14 of the plane's unit under a Twist of .06. Found Tue 29 Dec 2026)
  let places = 0, flat = 0; const e = 1e-5;
  for (const [sig, ends] of [...HYP.map((s) => [s]), ['22*2'], ['22*3'], ['22xx', 1], ['22**', 1], ['o22', 1], ['222f', 1], ['222x', 1], ['22222', 1], ['3333', 1]]) {
    const m = makeModel(parseSignature(sig)); if (ends) { const [x, y] = piecesOf(m).find((p) => p.ends.length > 3).ends; doCut(m, x, y); } refresh(m);
    const cuts = cutsOf(m).map((c) => ({ ...c }));
    for (const [set, id, from, to] of [[setLen, cuts[0].id, cuts[0].len, 1.1 * cuts[0].len], ...cuts.filter(twists).map((c) => [setTw, c.id, c.tw || 0, (c.tw || 0) + 0.06])]) {
      const mid = middleOf(m), was = shapeNow(m.geo); set(m, id, to, true); refresh(m); const { geo } = m, map = slideMap(geo, was, mid), one = { y: m.st.root, par: 0, A: geo.C[m.st.root], B: was.C[m.st.root] }, far = (R) => (_, A) => A[8] < Math.cosh(R), onto = byTiles({ map, tiles: [map.tiles(one, far(3.4))] });
      for (const { y, A } of map.tiles(one, far(1.5))) for (let k = 0; k < map.hexes[y].m; k++) for (const t of [0.2, 0.7]) {
        const h = map.hexes[y], at = onSide(h, k, t), [p, q] = [1, -1].map((by) => onto(apply(A, unitPt([0, 1, 2].map((i) => at[i] + by * e * h.lines[k][i]))))); if (!p || !q) continue;
        places++; if (h.isFlat) flat++; assert.ok(dist(p, q) < 10 * e, `${sig}${ends ? ', cut' : ''}, the ${set === setTw ? 'Twist' : 'Length'} of ${id}: torn by ${dist(p, q).toFixed(3)}`);
      }
      set(m, id, from, true); refresh(m);
    }
  }
  assert.ok(places > 6000 && flat > 1000, `${places} places, ${flat} of them on such a segment`);
});

test('it carries the one group of the pattern into the other: two ways to one tile lead to one place', () => {
  const near = (A, B) => { const p = unitPt([0.11, 0.07, 1.01]); return Math.max(dist(apply(A, ORIGIN), apply(B, ORIGIN)), dist(apply(A, p), apply(B, p))); };
  let laws = 0;
  for (const sig of HYP) everySlider(sig, STEPS.wide[0], ({ says, was, now, m }) => {
    const map = slideMap(now, was), z = Math.cosh(2.2), sh = Math.sinh(2.2), all = map.tiles({ y: m.st.root, par: 0, A: I3, B: I3 }, (y, A) => coshGapLe(now.hc[y], A[6], A[7], A[8], z, sh));
    for (const t of all) for (const r of map.stepsFrom(t.y, t.par)) {
      const A = mul(t.A, r.a), s = all.find((x) => x.y === r.y && x.par === r.par && dist(apply(x.A, ORIGIN), apply(A, ORIGIN)) < 1e-5); if (!s) continue;
      // (a hexagon that is its own mirror image is reached turned over too)
      const over = near(s.A, A) > 1e-3, F = (g) => mul(g.Ci[r.y], mul(FLIP_X, g.C[r.y])); if (over && near(s.A, mul(A, F(now))) > 1e-3) continue;
      assert.ok(near(s.B, over ? mul(mul(t.B, r.b), F(was)) : mul(t.B, r.b)) / s.B[8] < 1e-6, says); laws++;
    }
  });
  assert.ok(laws > 20000, `${laws} second ways`);
});

test('what lies over a tile holds all of it, into its cusps and its funnels too', () => {
  const holds = (T, x, y) => { for (let i = 0; i < T.length; i += 9) { const s = [0, 3, 6].map((k) => { const n = (k + 3) % 9, ax = T[i + k] / (1 + T[i + k + 2]), ay = T[i + k + 1] / (1 + T[i + k + 2]), bx = T[i + n] / (1 + T[i + n + 2]), by = T[i + n + 1] / (1 + T[i + n + 2]); return (bx - ax) * (y - ay) - (by - ay) * (x - ax); }); if (s.every((v) => v >= -1e-9) || s.every((v) => v <= 1e-9)) return true; } return false; };
  const R = rng(7);
  for (const sig of ['oo', '*2223', 'oi', '22*i', 'off', '23x', '*|*|*', '***', '2i3i', '22f', 'o2']) {
    const m = makeModel(parseSignature(sig)), was = shapeNow(m.geo), [c] = cutsOf(m); if (c) { setLen(m, c.id, c.len * 1.1, true); refresh(m); }
    for (const h of slideMap(m.geo, was).hexes) {
      const T = coverOf(h), beyond = (p) => h.ends.some(({ kind, side }) => kind >= CUSP && mdot(p, h.lines[side]) < 0), isIn = (p) => h.lines.every((l, k) => mdot(p, l) >= 0 || h.ends.some((e) => e.kind >= CUSP && e.side === k));
      let own = 0;
      for (let i = 0; i < 4000; i++) {
        const r = 6 * R(), w = 2 * Math.PI * R(), p = [Math.sinh(r) * Math.cos(w), Math.sinh(r) * Math.sin(w), Math.cosh(r)]; if (!isIn(p) || (h.isFlat && !beyond(p))) continue;
        own++; assert.ok(holds(T, p[0] / (1 + p[2]), p[1] / (1 + p[2])), `${sig}: ${p.map((x) => x.toFixed(2))}`);
      }
      assert.ok(own > 8 || h.isFlat, `${sig}: ${own} places`);
    }
  }
});

// ---- the pieces of the fluid

/** [name, its assignment of Time + Color, whether a hand has cut it] */
const PIECES = [['oo'], ['o2'], ['*2223'], ['oi'], ['22*i'], ['off'], ['23x'], ['ooo'], ['3333', '', 1], ['22222', '', 1], ['*23x'], ['22f'], ['ff'], ['f*'], ['fx'], ['*|*|*'], ['222i', '', 1], ['oo', 'c2.1.0.0.0'], ['3333', 'c3.0.1.2', 1], ['22222', 'c2.0.1.1.0', 1], ['ooo', 't2.1.0.0.0.0.0.0'], ['oof', 'c2.0.1.0.0'], ['o33', 't4.0.1.0'], ['222f', 'c2.1.0.1', 1]];

test('the walls of the new piece go into the group of the one before, a place in the middle of the pane stays, and no place of the piece is missed: after a Length, a Twist, and with the picture slid as the slider is let go of', () => {
  tcSetRetryMs(0);
  const R = rng(5); let over = 0, cases = 0;
  for (const [sig, tc, cut] of PIECES) {
    tcClear(); const m = makeModel(parseSignature(sig)); if (cut) doCut(m, { f: 0 }, { f: 1 }); refresh(m); if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
    const c = { ...cutsOf(m)[0] };
    for (const way of ['Length', 'Twist', 'let go']) {
      if (way === 'Twist' && (m.st.elementary || !twists(c))) continue;
      const a = buildFluidDomain(m); if (way === 'Twist') setTw(m, c.id, (c.tw || 0) + 0.06, true); else setLen(m, c.id, c.len * 1.12, true); refresh(m);
      if (way === 'let go') { settle(m); refresh(m); pan(m, [0, 0], [0.12, 0.05]); }
      const b = buildFluidDomain(m), pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), says = `${sig} ${tc || ''}${cut ? ', cut' : ''}, ${way}`; assert.ok(isSlid(a, b) && !isSlid(b, b), says);
      const ways = waysBetween(a, pa, b, pb), mid = middleOf(m), on = slideBetween(m, a, pa, b, pb, ways, mid), all = { map: on.map, tiles: ways.map(({ M }) => on.map.tiles({ ...on.one, A: mul(inv(M), mul(pa.M, on.one.A)) }, (_, A) => A[8] < Math.cosh(5.2))) }; cases++;
      // (a place on another copy has the ink of its like: the two come home to one place of the piece that was, or to two that a wall of it leads between)
      for (let s = 0; s < ways.length; s++) for (let i = 0; i < 40; i++) {
        const r = 2 * Math.atanh(Math.min(0.96, Math.sqrt(R()) * b.rMaxP)), w = 6.2832 * R(), P = foldPoint(b, [Math.sinh(r) * Math.cos(w), Math.sinh(r) * Math.sin(w), Math.cosh(r)]).q; if (P[2] > Math.cosh(3.4)) continue;
        const Q = byTiles(on, s)(P), home = Q && foldPoint(a, Q, 60).q; assert.ok(home, `${says}: a place of the piece has no tile`);
        for (const { g } of b.walls) {
          const P2 = apply(g, P), Q2 = P2[2] < Math.cosh(3.6) && byTiles(all, s)(P2); if (!Q2) continue;
          const q = foldPoint(a, Q2, 60).q; assert.ok(Math.min(dist(home, q), ...a.walls.map((v) => dist(apply(v.g, home), q))) < 2e-4, `${says}: over a wall the ink is another`); over++;
        }
      }
      // (on or close by a line that a Twist slides along with nothing on its other side the middle goes too, no farther than the two cone points on that line)
      const goes = way === 'Twist' && a.shape.sides[c.id].some(({ y }) => a.shape.hex[y].flat) ? 0.06 * c.len : 0;
      if (way !== 'let go') { const P = apply(pb.M, ORIGIN), Q = byTiles(all)(P); assert.ok(Q && dist(Q, apply(pa.M, ORIGIN)) < goes + (way === 'Twist' ? 1e-6 : 0.04), `${says}: the middle has gone ${Q && dist(Q, apply(pa.M, ORIGIN))}`); }
      if (way === 'Twist') setTw(m, c.id, c.tw, true); else setLen(m, c.id, c.len, true); refresh(m);
    }
  }
  tcClear();
  assert.ok(cases > 60 && over > 6000, `${cases} cases, ${over} places over walls`);
});

/** A motion of the picture: turned by w, then moved by u along. */
const motion = (w, u) => mul([Math.cosh(u), 0, Math.sinh(u), 0, 1, 0, Math.sinh(u), 0, Math.cosh(u)], [Math.cos(w), -Math.sin(w), 0, Math.sin(w), Math.cos(w), 0, 0, 0, 1]);

test('the specks go where the ink of their place goes: they are taken from the piece before to the new one, and the ink is read the other way, and where a slider has drawn it out by a quarter, or slid it by a tenth of a cut, the two part by less than a hundredth of a unit', () => {
  // (a hexagon's map there and the one back undo one another on its sides alone. The fluid goes over no later than that, src/slider-pace.js, SLIDE_DRAWN; at twice the Length they part by up to .08)
  let places = 0, most = 0;
  for (const sig of ['oo', 'o2', 'oi', 'off', '*2223', '*2*3', '***', 'ooo', '23x', '22*i']) everySlider(sig, [1.25, 0.1], ({ says, was, now }) => {
    const ink = slideMap(now, was), specks = slideMap(was, now), q = [0, 0, 1], r = [0, 0, 1];
    specks.hexes.forEach((h, y) => { if (!h.isFlat) for (const [par, p] of inside(h, 4, 3)) { const off = dist(p, ink.hexes[y].onto(par, h.onto(par, p, q), r)); assert.ok(off < 0.01, `${says}: ${off.toFixed(4)}`); most = Math.max(most, off); places++; } });
  });
  assert.ok(places > 10000 && most > 1e-4, `${places} places, at most ${most}`);
});

test('and over the window of finer ink, on whichever of its charts and wherever it lies, no place is without its tile, nor into a cusp or a funnel', () => {
  const R = rng(9); let places = 0, most = 0;
  for (const sig of ['oo', 'oi', '22*i', 'off', '22f', '***', '2i3i', 'ff']) {
    const m = makeModel(parseSignature(sig)), [c] = cutsOf(m), a = buildFluidDomain(m); if (!c) continue; setLen(m, c.id, c.len * 1.1, true); refresh(m);
    const b = buildFluidDomain(m), pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), slide = slideBetween(m, a, pa, b, pb, waysBetween(a, pa, b, pb));
    for (const [mode, center, half] of [[WIN_DISC, [0, 0], [0.9, 0.6]], [WIN_DISC, [0, 0], [0.05, 0.05]], [WIN_UHP, [0.3, 1.4], [2, 1.3]], [WIN_BAND, [0, 0], [2.4, 1.3]], [WIN_BAND, [0.4, 0.2], [0.3, 0.2]]]) for (const far of [0, 1.5, 3]) {
      const win = { mode, center, half, Cinv: motion(6.28 * R(), far) }, laid = slideInWindow(slide, win), onto = byTiles(laid);
      most = Math.max(most, laid.tiles[0].length);
      for (let i = 0; i < 30; i++) {
        const x = center[0] + (2 * R() - 1) * half[0], y = center[1] + (2 * R() - 1) * half[1]; if (mode === WIN_DISC && Math.hypot(x, y) > 0.985) continue;
        assert.ok(onto(fromWin(mode, x, y, [0, 0, 1])), `${sig}, chart ${mode}, ${far} off, ${x.toFixed(2)}, ${y.toFixed(2)}`); places++;
      }
    }
  }
  assert.ok(places > 2400 && most < 1500, `${places} places, ${most} tiles at the most`);
});

// ---- the card's own words

test('the shader has the same place as the map, to the digits of a card: inside, in a collar, past a cusp\'s horocycle and past a funnel\'s waist', () => {
  const card = shader(SLIDE_FS), seen = new Set(); let n = 0, worst = 0;
  for (const sig of ['oo', '*2223', 'oi', '22*i', 'off', '23x', '***']) everySlider(sig, STEPS.wide[0], ({ was, now }) => {
    for (const h of slideMap(now, was).hexes) {
      if (h.isFlat) continue;
      card.set(hexagonTold(h));
      const places = [...inside(h, 2, 1)];
      for (const { kind, side } of h.ends) if (kind >= CUSP) for (const t of [0.2, 0.7]) { const p = onSide(h, side, t), l = h.lines[side]; places.push([0, unitPt([0, 1, 2].map((i) => Math.cosh(0.6) * p[i] - Math.sinh(0.6) * l[i]))]); }
      for (const [par, p] of places) { const q = card.call('slideOnto', p, par ? -1 : 1), want = h.onto(par, p, [0, 0, 1]); worst = Math.max(worst, Math.hypot(q[0] - want[0], q[1] - want[1]) / want[2]); n++; }
      for (const e of h.ends) seen.add(e.kind);
    }
  });
  assert.ok(worst < 2e-5 && n > 400, `${n} places, the farthest ${worst.toExponential(1)} off`);
  for (const kind of [COLLAR, CUSP, FUNNEL]) assert.ok(seen.has(kind), `no end of the kind ${kind}`);
});

test('where two tiles lie over one place, a hair to either side of a line that they share, both have the same ink for it: which of them is drawn last is a matter of the list', () => {
  // (a tile is laid a little over its sides, for the numbers of a card are not to leave a gap between two. 22f's has nothing in it but what lies beyond its waist, and took a place on this side of that for its own, which does not change: a row of texels along the waist had
  // the ink of up to a tenth of a unit from there, a dashed line through the plumes on the band, for good on a print that is stopped. The tests of the map left such a tile out. Found by eye, Wed 30 Dec 2026)
  const card = shader(SLIDE_FS), R = rng(12); let twice = 0;
  for (const sig of ['22f', 'oo', 'o2', '*2223', 'oi', '22*i', 'off', '23x', 'oof', '***']) for (const way of ['Length', 'Twist']) {
    const m = makeModel(parseSignature(sig)); refresh(m); const c = { ...cutsOf(m)[0] }, a = buildFluidDomain(m), mid = middleOf(m); if (way === 'Twist' && !twists(c)) continue;
    if (way === 'Twist') setTw(m, c.id, (c.tw || 0) + 0.06, true); else setLen(m, c.id, c.len * 1.2, true); refresh(m);
    const b = buildFluidDomain(m), pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), { map: { hexes }, tiles: [all] } = slideBetween(m, a, pa, b, pb, waysBetween(a, pa, b, pb), mid), told = hexes.map(hexagonTold), laid = hexes.map((h) => coverOf(h).length > 0), near = all.filter((t) => t.A[8] < Math.cosh(2)); let n = 0;
    for (let i = 0; i < 120; i++) {
      const t = near[Math.floor(R() * near.length)], h = hexes[t.y]; if (!laid[t.y]) continue; const k = Math.floor(R() * h.m), on = onSide(h, k, 0.05 + 0.9 * R()), by = 0.0038 * (R() - 0.5), P = apply(t.A, unitPt([0, 1, 2].map((j) => on[j] + by * h.lines[k][j]))), read = [];
      for (const q of all) {
        if (!laid[q.y] || q.A[8] * P[2] > 80) continue; const p = apply(inv(q.A), P); if (p[2] > 12) continue;
        card.set(told[q.y]); if (!card.call('isBeside', p)) read.push(unitPt(apply(q.B, card.call('slideOnto', p, q.par ? -1 : 1))));
      }
      if (read.length > 1) n++; for (const q of read) assert.ok(dist(q, read[0]) < (sig === '22f' ? 2e-5 : 2.6e-3), `${sig}, a ${way}: ${by.toFixed(4)} over side ${k} two tiles have the ink of two places, ${(230 * dist(q, read[0])).toFixed(1)} px apart`);
    }
    twice += n; assert.ok(n > 15, `${sig}, a ${way}: ${n} places under two tiles`);
  }
  assert.ok(twice > 700, `${twice} places`);
});

test('and the shader of the window has its charts as the window has them', () => {
  const card = shader(SLIDE_WINDOW_FS), R = rng(4);
  for (const mode of [WIN_DISC, WIN_UHP, WIN_BAND]) for (let i = 0; i < 20; i++) {
    const w = mode === WIN_UHP ? [3 * R() - 1.5, 0.1 + 2 * R()] : mode === WIN_BAND ? [4 * R() - 2, 2.6 * R() - 1.3] : [1.2 * R() - 0.6, 1.2 * R() - 0.6]; card.set({ uWinMode: mode });
    const p = fromWin(mode, ...w, [0, 0, 1]), q = card.call('fromWindow', w), v = card.call('toWindow', p), u = toWin(mode, ...p, [0, 0]);
    assert.ok(Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-4 * p[2] && Math.hypot(v[0] - u[0], v[1] - u[1]) < 1e-5 && Math.hypot(u[0] - w[0], u[1] - w[1]) < 1e-9, `chart ${mode}: ${w}`);
  }
});

test('the flow goes over with the ink: a short step along it on the new piece is, where the map takes it, one along the flow of the piece before, and as long', () => {
  // (turned some other way each plume would set off askew as the fluid goes over, and no picture of a stopped print has it. The pass is read as a whole, at the pixels of a sieve, with a flow on the old piece that is another at each of its places)
  const run = glsl(SLIDE_FS.replace(/flat in/g, 'uniform')), RES = 2048, cols = (M) => [0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => M[i]), full = (l, n, z) => Array.from({ length: n }, (_, i) => l[i] || z).flat(), on = (z) => fromWin(WIN_DISC, ...z, [0, 0, 1]), flow = ([u, v]) => [0.25 + 0.3 * u - 0.2 * v, 0.5 * u * v - 0.3, 0, 1];
  /** The two ways of the disc at a place of it, a unit long on the plane. */
  const across = (z) => [[1e-5, 0], [0, 1e-5]].map(([x, y]) => { const a = on([z[0] + x, z[1] + y]), b = on([z[0] - x, z[1] - y]); return a.map((v, i) => ((v - b[i]) * (1 - z[0] ** 2 - z[1] ** 2)) / 4e-5); });
  let n = 0;
  for (const sig of ['oo', 'o2', '*2223', 'oi', 'off', '23x', 'ff']) for (const way of ['Length', 'Twist']) {
    const m = makeModel(parseSignature(sig)); refresh(m); const c = { ...cutsOf(m)[0] }, a = buildFluidDomain(m), mid = middleOf(m); if (way === 'Twist' && (m.st.elementary || !twists(c))) continue;
    if (way === 'Twist') setTw(m, c.id, (c.tw || 0) + 0.06, true); else setLen(m, c.id, c.len * 1.15, true); refresh(m);
    const b = buildFluidDomain(m), pa = picToDomMatrix(m, a), pb = picToDomMatrix(m, b), s = slideBetween(m, a, pa, b, pb, waysBetween(a, pa, b, pb), mid), onto = byTiles(s), says = `${sig}, a ${way}`;
    const buf = new Float32Array(16 * MAX_FLUID_WALLS), w4 = 4 * MAX_FLUID_WALLS, { count, inradiusCosh } = packHypWallBuf(a.walls, MAX_FLUID_WALLS, w4, buf), walls = (k) => Array.from(buf.subarray(k * w4, (k + 1) * w4));
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const at = [i, j].map((k) => Math.floor(((k + 0.5) * RES) / 9) + 0.5), z = [0, 1].map((k) => b.domCenter[k] + ((at[k] / RES) * 2 - 1) * b.domHalf[k]), P = on(z); if (!(Math.hypot(...z) < 0.9)) continue;
      const t = s.tiles[0].find((t) => { const h = s.map.hexes[t.y], p = apply(inv(t.A), P); return !h.m || (!h.isFlat && h.lines.every((l) => mdot(p, l) > 0.05)); }); if (!t) continue;
      const h = s.map.hexes[t.y], I = cols(I3), told = {
        uSrc: { at: flow, size: [256, 256] }, uOldInradiusCosh: inradiusCosh, uWallCount: count, uMaxFoldSteps: 24, uOldDomCenter: a.domCenter, uOldDomHalf: a.domHalf, uRes: 256, uNewDomCenter: b.domCenter, uNewDomHalf: b.domHalf, uNewSquare: [0, 0, RES], uWallW: walls(0), uWallInv0: walls(1), uWallInv1: walls(2), uWallInv2: walls(3),
        uSides: h.m, uRigid: h.isRigid ? 1 : 0, uLine: full(h.lines.map((l, k) => [...l, h.sines[k]]), MOST_SIDES, [0, 0, 0, 0]), uCorner: full(h.corners.map((v, k) => [...v, h.sides[k].ratio]), MOST_SIDES, [0, 0, 0, 0]), uSide: full(h.sides.map((v) => [v.ch, v.sh, v.whole]), MOST_SIDES, [0, 0, 0]),
        uEnd: full(h.ends.map((e) => [e.kind, e.side, e.by, e.wide]), 3, [0, 0, 0, 0]), uEndTo: full(h.ends.map((e) => cols(e.K)), 3, I), uEndFrom: full(h.ends.map((e) => cols(e.Ki)), 3, I), vHome: cols(inv(t.A)), vStood: cols(t.B), vWay: t.par ? -1 : 1,
      };
      const Q = onto(P), place = run({ ...told, uAsk: 2 }, at).o, stood = toWin(WIN_DISC, ...Q, [0, 0]); assert.ok(Math.hypot(place[0] - stood[0], place[1] - stood[1]) < 1e-5, `${says}: the place ${z} was at ${stood}, and is read at ${place}`);
      const { o } = run({ ...told, uAsk: 1 }, at), w = across(z), next = onto(unitPt(P.map((x, k) => x + 1e-4 * (o[0] * w[0][k] + o[1] * w[1][k])))), { q, M } = foldPoint(a, Q, 60), step = apply(M, next).map((x, k) => (x - q[k]) * 1e4);
      const zq = toWin(WIN_DISC, ...q, [0, 0]), want = flow([0, 1].map((k) => (zq[k] - a.domCenter[k]) / (2 * a.domHalf[k]) + 0.5)), got = across(zq).map((v) => mdot(step, v)); n++;
      assert.ok(Math.hypot(got[0] - want[0], got[1] - want[1]) < 0.01, `${says}, at ${z}: the ink goes by ${got}, where it went by ${want}`);
    }
  }
  assert.ok(n > 500, `${n} places`);
});
