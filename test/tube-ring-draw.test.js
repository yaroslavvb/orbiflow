// tube-ring-draw.test.js — a hand that draws on the conformal ring of a tube (src/ring-chart.js). What it draws is told by its steps, and a place of the ring may stand twenty-eight units from the top, where the numbers of a step have no digit left; and over
// the seam below a step was the whole way back round. So its places are told from nearer, by whole rounds of the pattern (src/ring-copies.js, handRound), and the pen, the things that stand and their two places go by those (src/draw-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { standOnBand, waistLength } from '../src/band-line.js';
import { carrier, underHand } from '../src/chart-carrier.js';
import { chartGeom, scalesAt, unproject } from '../src/chart.js';
import { dist, distToStretch, fixPoint, foldLine, runLength } from '../src/draw-geom.js';
import { createDrawHand } from '../src/draw-hand.js';
import { addItems, createDrawing, endOf, foldedItems, replaceItem } from '../src/draw-model.js';
import { ringCopies } from '../src/euclid-chart.js';
import { picToPieceRaw } from '../src/fluid-domain.js';
import { makeModel, setLen } from '../src/model.js';
import { alongRing, besideWaist, ringRadiusAt, setRingRound, shorterRound } from '../src/ring-chart.js';
import { handRound, repeatsUnder } from '../src/ring-copies.js';
import { apply3, invIso, mul3 } from '../src/tc-group.js';
import { tcClear } from '../src/tc-store.js';
import { lay, rnd } from './_draw-helpers.js';

const TUBES = ['ff', 'fx', 'f*', '22f'], LENGTHS = [0.8, 2.4, 5, 7], SIZES = [[1427, 963], [448, 875]], DEG = Math.PI / 180, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], none = () => {};
/** A tube of that Length on its ring, under an assignment or none, with a hand on it: what the page's Draw has of both (draw-ui.js, draw-view.js). `at(turn, r)`: the place so many degrees round from the top and r px from the middle. */
function bench(sig, len, [w, h] = SIZES[0], law = '') {
  const m = makeModel(sig); setLen(m, Object.keys(m.st.cuts)[0], len); standOnBand(m);
  const on = lay(sig, law, m), toPieceM = picToPieceRaw(m, on.base), toPicM = invIso('H', toPieceM);
  setRingRound(waistLength(m), ringCopies(repeatsUnder(on.tc, toPieceM, waistLength(m))));
  const G = chartGeom('ring', w, h, 0, 1), C = carrier({ hypGeom: () => G }, 'H'), o = [0, 0, 0, 0], placeAt = (x, y) => unproject(G, x, y), round = handRound(on.set, { toPicM, toPieceM }, C.tube);
  const frame = () => ({ kind: 'H', set: on.set, locate: on.locate, toPiece: (p) => fixPoint('H', apply3(toPieceM, p)), screenAt: (X, by = 0) => (C.put(by ? mul3(toPicM, round.from(by)) : toPicM, X, o) === 1 ? [o[0], o[1]] : null), round, ...underHand(C, placeAt) });
  const ui = { chosen: { tool: 'pen', ink: '#ff0000', sizePx: 9, alpha: 1, beads: 0, spokes: 6, turns: 1, balls: 2, rings: 2 }, cur: createDrawing(), kind: 'H', liveRev: 0, pickedId: null, pickedM: null, pickedBy: 0 };
  const acts = {
    pick: (id, M = null, by = 0) => Object.assign(ui, { pickedId: id, pickedM: M, pickedBy: by }), pickedItem: () => ui.cur.items.find((x) => x.id === ui.pickedId) || null, mine: none, changed: none, showPicked: none,
    addMade: (items, by) => { addItems(ui.cur, items); acts.pick(items.at(-1).id, null, by); }, putInPlace: (id, next) => replaceItem(ui.cur, id, next),
  };
  const hand = createDrawHand({ ui, parts: { keep: { frame, folded: () => foldedItems(ui.cur, on.set, on.locate) }, acts }, view: { setLive: none }, redraw: none });
  const goes = (way) => { const p = way.map(([x, y]) => placeAt(x, y)); hand.start(p[0], 1, way[0], 0, { pointerType: 'mouse' }); for (let i = 1; i < way.length; i++) hand.move(p[i - 1], p[i], 1, way[i], 0, null); hand.end(1, way.length === 1, p.at(-1), 1, way.at(-1)); };
  /** A place of the picture as the piece has it, by the nearest of the places that show the same. */
  const home = ([x, y]) => { const { p } = placeAt(x, y), s = alongRing(p); return onPiece(fixPoint('H', apply3(toPieceM, besideWaist(s - G.len * Math.round(s / G.len), p[1])))); }, onPiece = (q) => fixPoint('H', apply3(on.locate(q).f, q));
  /** How far a place of the piece lies from another one of it, over a wall too. */
  const apart = (a, b) => Math.min(...[a, ...on.set.walls.map((wl) => fixPoint('H', apply3(wl.g, a)))].map((x) => dist('H', x, b)));
  return { m, on, G, ui, frame, round, goes, home, onPiece, apart, at: (turn, r) => [G.cx + r * Math.sin(turn * DEG), G.cy - r * Math.cos(turn * DEG)], pxAt: ([x, y]) => scalesAt(G, placeAt(x, y).p)[0], placeAt };
}
const eachBench = (go, law) => { for (const sig of TUBES) for (const len of LENGTHS) for (const size of SIZES) go(bench(sig, len, size, law), `${sig} ${len} long on ${size.join(' by ')}`); };

// (a line round the ring was told by places as far as twenty-eight units off. Of a Length of 5 on, one that went over the seam at the bottom was a few px long, or lay across the picture)
test('the pen on the ring: round it, over the seam at the bottom and on, twice round, straight out and in a loop: the strokes that are kept lie on the hand\'s way, all of it, and are as wide', () => {
  const said = []; let many = 0;
  eachBench((B, what) => {
    const { G, on } = B, { hole, Rpx } = G, out = (f) => Rpx * (hole + f * (1 - hole));
    for (const [name, from, by, d] of [['round', -40, 80, 0], ['round', 140, 80, 0.2], ['round', 220, -80, -0.5], ['twice', 60, 760, 0.4], ['out', 180, 0, 0], ['out', 47, 0, 0], ['loop', 180, 0, 0.1]]) {
      const r = ringRadiusAt(G, Math.atan(Math.sinh(d))), room = Math.min(30, 0.3 * (Rpx - r), 0.6 * (r - hole * Rpx)), n = name === 'loop' ? 28 : name === 'out' ? 12 : Math.ceil((Math.abs(by) * DEG * r) / 14), is = `${what}, ${name} from ${from} degrees by ${by}, ${d} off the waist`;
      const way = Array.from({ length: n + 1 }, (_, i) => { if (name !== 'loop') return name === 'out' ? B.at(from, out(0.3 + (0.4 * i) / n)) : B.at(from + (by * i) / n, r); const a = 13 * i * DEG, c = B.at(from, r); return [c[0] + room * Math.cos(a), c[1] + room * Math.sin(a)]; });
      const had = B.ui.cur.items.length, steps = B.ui.cur.past.length; B.goes(way);
      const made = B.ui.cur.items.slice(had), parts = made.flatMap((it) => foldLine(on.set, on.locate, it.raw));
      many += made.length > 1; assert.equal(B.ui.cur.past.length, steps + 1, `${is}: one step of undo`);
      const near = (q) => { let least = Infinity; for (const x of [q, ...on.set.walls.map((wl) => fixPoint('H', apply3(wl.g, q)))]) for (const { pts } of parts) for (let i = 3; i + 2 < pts.length; i += 3) least = Math.min(least, distToStretch('H', x, pts.slice(i - 3, i), pts.slice(i, i + 3))); return least; };
      const off = Math.max(...way.map((P) => B.pxAt(P) * near(B.home(P)))), long = made.reduce((s, it) => s + runLength('H', it.raw), 0);
      const whole = way.slice(1).reduce((s, P, i) => { const [a, b] = [B.placeAt(...way[i]).p, B.placeAt(...P).p]; return s + dist('H', besideWaist(0, a[1]), besideWaist(shorterRound(G, alongRing(b) - alongRing(a)), b[1])); }, 0);
      if (off > 1 || Math.abs(long - whole) > 0.02 * whole + 0.02) said.push(`${is}: ${off.toFixed(1)} px beside the hand's way, and ${long.toFixed(2)} units long, for ${whole.toFixed(2)}`);
      if (made.some((it) => Math.abs(it.w * B.pxAt(way[0]) - 9) > 1e-6)) said.push(`${is}: ${made.map((it) => it.w * B.pxAt(way[0]))} px wide`);
    }
  });
  assert.deepEqual(said, []); assert.ok(many > 20, `${many} lines that went on past what one line's numbers carry`);
});

test('a wheel, a cannon and a pulse stand where the hand stood them, over the seam too, and are as large; a tap on any copy round the ring brings the two places to that one, and by them it is carried and sized there', () => {
  const said = [], near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); let n = 0;
  eachBench((B, what) => {
    const { G, ui } = B, r = ringRadiusAt(G, 0.15), turned = ([x, y], k) => { const a = (2 * Math.PI * k) / G.repeats, c = Math.cos(a), s = Math.sin(a); return [G.cx + (x - G.cx) * c - (y - G.cy) * s, G.cy + (x - G.cx) * s + (y - G.cy) * c]; };
    for (const type of ['wheel', 'cannon', 'pulse']) for (const [from, to] of [[176, 188], [-61, -74]]) {
      Object.assign(ui, { cur: createDrawing(), pickedId: null, pickedM: null, pickedBy: 0 }); ui.chosen.tool = type;
      const A = B.at(from, r), E = B.at(to, r), is = `${what}, a ${type} from ${from} degrees to ${to}`;
      B.goes([A, ...[0.25, 0.5, 0.75].map((f) => B.at(from + f * (to - from), r)), E]);
      const it = () => ui.cur.items[0], seen = (X) => B.frame().screenAt(fixPoint('H', apply3(ui.pickedM || I, X)), ui.pickedBy), middle = () => seen(it().at), end = () => seen(endOf('H', it())), long = () => (type === 'wheel' ? it().r : type === 'cannon' ? it().speed / 4 : it().speed);
      const [a, b] = [B.placeAt(...A).p, B.placeAt(...E).p], far = dist('H', besideWaist(0, a[1]), besideWaist(shorterRound(G, alongRing(b) - alongRing(a)), b[1])); n++;
      if (ui.cur.items.length !== 1 || B.apart(B.onPiece(it().at), B.home(A)) * B.pxAt(A) > 0.3 || Math.abs(long() - far) > 1e-3 * far + 1e-5) { said.push(`${is}: ${ui.cur.items.length} stand, ${it() && long()} large, for ${far}`); continue; }
      if (near(middle(), A) > 0.3 || near(end(), E) > 0.6) said.push(`${is}: its two places are shown at ${middle()} and ${end()}, for ${A} and ${E}`);
      for (const k of [3, -2, 4]) {
        const [P, Q] = [turned(A, k), turned(E, k)]; B.goes([P]);
        if (near(middle(), P) > 0.4 || near(end(), Q) > 0.8) { said.push(`${is}: tapped ${k} repeats on, they are shown at ${middle()} and ${end()}, for ${P} and ${Q}`); continue; }
        // (a little round, and out toward the rim: a place of the ring as another one goes from there)
        const beside = ([x, y], deg, out) => { const u = x - G.cx, v = G.cy - y, far = Math.hypot(u, v); return B.at(Math.atan2(u, v) / DEG + deg, far + out * (G.Rpx - far)); };
        const to2 = beside(P, 3, 0.1); B.goes([P, beside(P, 1.5, 0.05), to2]);
        if (ui.cur.items.length !== 1 || near(middle(), to2) > 0.5) said.push(`${is}: carried there, it is shown at ${middle()}, for ${to2}`);
        const e = end(), e2 = beside(e, to > from ? 4 : -4, 0.05); B.goes([e, e2]);
        if (ui.cur.items.length !== 1 || near(end(), e2) > 0.8) said.push(`${is}: sized there, its end is at ${end()}, for ${e2}`);
        // (and back, so that the next copy is where it was)
        B.goes([end(), e]); B.goes([middle(), P]);
      }
    }
  });
  assert.deepEqual(said, []); assert.ok(n > 150);
});

test('a place that is told nearer is the same place of the piece, in the same colors and at the same time', () => {
  const R = rnd(31); let n = 0, laws = 0;
  for (const [sig, law] of [['ff', 'c2.1'], ['ff', 'c3.1'], ['ff', 't3.1'], ['ff', 'c2.1_t2.1'], ['fx', 'c2.1'], ['fx', 't4.1'], ['f*', 'c2.1.0'], ['f*', 'c2.1.1_t2.1.0'], ['22f', 'c2.1.0'], ['22f', 'c2.0.1_t2.1.1']]) for (const len of [0.6, 1]) {
    const B = bench(sig, len, SIZES[0], law), { G, on, round } = B, seen = (p) => { const q = B.frame().toPiece(p), { f, vi } = on.locate(q); return { vi, q: fixPoint('H', apply3(f, q)) }; };
    laws++;
    for (let i = 0; i < 40; i++) {
      const p = besideWaist((R() - 0.5) * G.repeats * len, 2 * R() - 1), by = Math.round(3 * R() - 1.5), to = round.told(p, by); if (!to || !by) continue;
      const a = seen(p), b = seen(to); if (on.set.walls.some(({ g }) => dist('H', fixPoint('H', apply3(g, a.q)), a.q) < 1e-3)) continue;
      n++; assert.ok(B.apart(a.q, b.q) < 1e-6 && a.vi === b.vi, `${sig} ${law}, ${len} long: ${by} rounds nearer it is the copy ${b.vi}, for ${a.vi}, ${B.apart(a.q, b.q)} off`);
    }
  }
  assert.ok(n > 200 && laws === 20, `${n} places`);
});
test.after(() => { tcClear(); setRingRound(2.4); });
