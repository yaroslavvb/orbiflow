// The Draw print's moving things (src/draw-motion.js) and the drawing itself (src/draw-model.js), without a screen.
//
// His words (typed Sat 12 Dec 2026): "I should be able to deploy some common animating elements, like spinning
// wheels, or also maybe cannons which shoot balls in some directions … Without constraints, the animation can just
// continue symmetrically without looping, but once I start adding constraints, looping kicks in … there is an extra
// button called 'Solve,' which does the Newton steps and solves for the orbit. Until then, it just shows something
// approximate."
//
// THE LAW the print is held to is the Clocks' own, for a moving thing: what a copy of the value v shows at the time
// t is what the home copy showed the part τ(v) of the period earlier. The view draws by it (draw-view.js); here the
// parts it is made of are checked: the folded way of a ball, the times, and that a solved cannon's ball comes in at
// a copy of the cannon, along its aim, at the moment that copy fires.
import test from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';

import { apply3, describeIso } from '../src/tc-group.js';
import { makeModel, parseSignature, setLen, rangeOf } from '../src/model.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { buildClocks } from '../src/clocks.js';
import { fixPoint, fixDir, dist, step, heading, left, toward, turned, someDir, inPiece, alongFlight, angleTo } from '../src/draw-geom.js';
import {
  DRAW_PERIOD, copyTime, wheelTurn, wheelSeam, closeWheel, cannonWay, ballsAt, ringsAt, strokeWay, beadsAt, alongStroke, closing, solveCannon, gapsOf,
  closedOf, restand, closesSomewhere, pieceDefect, closedWithin, CLOSED_TOL,
} from '../src/draw-motion.js';
import {
  createDrawing, makeStroke, makeElement, addItem, replaceItem, replaceItems, removeItems, undo, redo, canUndo, canRedo, clearDrawing, hitItems, reachFrom,
  packDrawing, unpackDrawing, thinLine, starterDrawing, strokeLength, foldItem, foldedItems, unfolded,
} from '../src/draw-model.js';
import { lay, SURFACES, rnd } from './_draw-helpers.js';

const T = DRAW_PERIOD;
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('the time a copy shows: the home copy\'s, its part of the period earlier; in a loop within the period', () => {
  close(copyTime(10, 0, T, false), 10, 0, 'the home copy, free');
  close(copyTime(10, 1 / 3, T, false), 10 - T / 3, 1e-12, 'a third of a period earlier');
  for (const t of [0, 0.3, 5.9, 6, 6.1, 100.25, -2.5]) for (const tau of [0, 0.25, 0.5, 2 / 3]) {
    const u = copyTime(t, tau, T, true);
    assert.ok(u >= 0 && u < T, `in a loop the time lies within the period (${u})`);
    close(((t - tau * T - u) / T) - Math.round((t - tau * T - u) / T), 0, 1e-9, 'and differs from the free time by whole periods');
  }
});

test('a wheel: its turn, its seam in a loop, and the nearest speed that closes', () => {
  const w = { type: 'wheel', n: 5, speed: 1, phase: 0.1, r: 0.3 };
  close(wheelTurn(w, 0, T), 2 * Math.PI * 0.1, 1e-12, 'its turn at the start');
  close(wheelTurn(w, T, T) - wheelTurn(w, 0, T), 2 * Math.PI, 1e-12, 'one turn a period');
  close(wheelSeam(w), 0, 1e-12, 'a whole turn a period closes');
  close(wheelSeam({ ...w, speed: 0.4 }), 0, 1e-12, 'and so do two spokes of five (the wheel looks the same a spoke on)');
  assert.ok(Math.abs(wheelSeam({ ...w, speed: 0.47 })) > 0.05, 'a speed between does not');
  for (const sp of [0.47, -1.33, 2.02, 0.01, -0.02, 7.49]) {
    const c = closeWheel({ ...w, speed: sp });
    close(wheelSeam(c), 0, 1e-12, `closed from ${sp}`);
    assert.ok(Math.abs(c.speed - sp) <= 0.5 / w.n + 1e-12 || Math.abs(sp) < 0.5 / w.n, `the nearest such speed (${c.speed} from ${sp})`);
    assert.ok(c.speed !== 0 && Math.sign(c.speed) === Math.sign(sp), 'a wheel that turned still turns, the same way');
  }
  assert.equal(closeWheel({ ...w, speed: 0 }).speed, 0, 'a wheel that stood stands');
});

test('a cannon\'s balls: one every n-th of a period, each for its life, the same picture a period later', () => {
  const { set } = lay('*442');
  const el = { type: 'cannon', q: fixPoint('E', set.p0), dir: [1, 0, 0], n: 3, speed: 2, life: 1.5, phase: 0.25, r: 0.05 };
  const way = cannonWay(set, el, T);
  close(way.len, 3, 1e-12, 'the way is a ball\'s speed times its life');
  close(way.every, T / 3, 1e-12, 'a ball every third of a period');
  for (const u of [0, 0.4, 1.7, 5.99, 6.3, 20.1]) {
    const b = ballsAt(el, way, u);
    // a life of a period and a half at three balls a period: four or five in the air
    assert.ok(b.length === 4 || b.length === 5, `${b.length} balls in the air at ${u}`);
    for (const x of b) { assert.ok(x.k >= 0 && x.k < 1 && x.s >= 0 && x.s <= way.len, 'each within its life and its way'); close(x.s, way.len * x.k, 1e-9, 'as far along as its life has gone'); }
    for (let i = 1; i < b.length; i++) close(b[i - 1].k - b[i].k, (T / 3) / way.life, 1e-9, 'the balls are a third of a period apart');
    const later = ballsAt(el, way, u + T, []);
    assert.deepEqual(later.map((x) => Math.round(x.s * 1e9)), b.map((x) => Math.round(x.s * 1e9)), 'a period later the balls stand where they stood');
  }
  const rings = ringsAt({ type: 'pulse', n: 2, speed: 1, life: 0.75, phase: 0 }, 2.9, T);
  assert.ok(rings.length >= 1 && rings.every((r) => r.rho >= 0 && r.rho <= 0.75 + 1e-9 && r.k < 1), 'a pulse\'s rings grow for their life');
});

/** A cannon stood at P with the heading D, as the piece has it. */
const cannonAt = (set, locate, P, D, opts) => foldItem(makeElement(set.kind, 'cannon', P, D, opts), set, locate);

test('Solve, on every kind of surface: the ball comes in at a copy of the cannon, along its aim, as that copy fires', () => {
  let solved = 0, tried = 0;
  const byKind = { H: 0, E: 0, S: 0 };
  for (const sig of SURFACES) {
    const { set, locate } = lay(sig), kind = set.kind, r = rnd(sig.length * 977 + 13);
    let here = 0;
    for (let trial = 0; trial < 5; trial++) {
      const P = fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), 0.5 * (set.room || 0.3) * r()));
      const reach = kind === 'E' ? 2.5 * (set.scale || 1) : kind === 'S' ? 2.2 : 2.6;
      const el0 = cannonAt(set, locate, P, turned(kind, P, someDir(kind, P), 6.3 * r()), { n: 2, speed: reach * (0.6 + r()), life: 1 });
      assert.equal(el0.closed, null, `${sig}: a cannon as he stood it is not closed`);
      const res = solveCannon(set, locate, el0, T);
      tried++;
      assert.ok(res.steps.length >= 1 && Number.isFinite(res.steps[0].gap), `${sig}: where it began is told`);
      assert.ok(res.ok, `${sig}: cannon ${trial} is solved (${res.why})`);
      solved++; here++; byKind[kind]++;
      const el = res.el, way = cannonWay(set, el, T);
      // each of Newton's steps brought the ball nearer
      for (let i = 1; i < res.steps.length; i++) assert.ok(res.steps[i].gap < res.steps[i - 1].gap, `${sig}: step ${i} is nearer (${res.steps[i].gap} from ${res.steps[i - 1].gap})`);
      assert.ok(res.gap < 1e-6, `${sig}: solved to ${res.gap}`);
      assert.ok(inPiece(set, el.q, 1e-7), `${sig}: the solved cannon stands in the piece`);
      // the end of the way, in the piece, against the cannon there and in the pieces next door
      const end = alongFlight(kind, way.legs, way.len);
      let best = Infinity, turn = 0;
      for (const g of [null, ...set.walls.map((w) => w.g)]) {
        const y = g ? fixPoint(kind, apply3(g, el.q)) : el.q, e = g ? fixDir(kind, y, apply3(g, el.dir)) : el.dir;
        const d = dist(kind, end.x, y);
        if (d < best) { best = d; turn = angleTo(kind, end.x, end.d, e); }
      }
      assert.ok(best < 1e-5, `${sig}: the ball ends on a copy of the cannon (${best} off)`);
      assert.ok(Math.abs(turn) < 1e-5, `${sig}: along that copy's aim (${turn} off)`);
      // the moment: a whole number of the times between two balls (no offset in time is on here)
      close(el.life * el.n, Math.round(el.life * el.n), 1e-9, `${sig}: the ball's life is a whole number of the times between balls`);
      assert.ok(el.life > 0 && el.speed > 0 && Math.abs(el.speed * el.life - el.closed.len) < 1e-9, `${sig}: its speed carries it the closed way in its life`);
      // where it stood is near where it stands, as the plane has it: no farther than its ball flew or the next copy is
      const was = fixPoint(kind, apply3(el0.h, el0.q)), now = fixPoint(kind, apply3(el.h, el.q));
      assert.ok(dist(kind, was, now) < (kind === 'E' ? 3 * (set.scale || 1) : 3), `${sig}: the cannon is near where he stood it (${dist(kind, was, now)})`);
      // a ball at the end of its life and the next copy's ball at its beginning are one ball
      const b = ballsAt(el, way, 0.123);
      assert.ok(b.length === Math.round(el.life * el.n), `${sig}: as many balls in the air as its life holds (${b.length})`);
      // the drawing keeps the cannon where it stands, not folded; folded again it is closed, and no thing says so but its way
      const kept = unfolded(kind, el), again = foldItem(kept, set, locate);
      assert.ok(!('closed' in kept) && !('q' in kept) && !('h' in kept), `${sig}: what is kept has no word of the piece`);
      assert.ok(again.closed && again.closed.gap < 1e-5 * Math.max(1, again.closed.len), `${sig}: kept and folded again, the cannon is closed (${again.closed && again.closed.gap})`);
      assert.ok(dist(kind, again.q, el.q) < 1e-7, `${sig}: and stands where Solve stood it`);
      // stored as text and read back, closed still
      const dr = createDrawing();
      addItem(dr, kept);
      const back = unpackDrawing(JSON.parse(JSON.stringify(packDrawing(dr, kind))), kind);
      assert.ok(back && back.items.length === 1 && foldItem(back.items[0], set, locate).closed, `${sig}: read back from the store, the cannon is closed still`);
    }
    assert.equal(here, 5, `${sig}: Solve closes every one of five cannons (${here})`);
  }
  assert.equal(solved, tried, `every cannon is solved (${solved} of ${tried})`);
  assert.ok(byKind.H && byKind.E && byKind.S, 'on all three kinds of surface');
});

// The rule is the class, not the sixteen surfaces above: every surface of the catalogue, cannons stood anywhere in
// the piece and beyond its middle, short ones and long ones. (The first Solve closed 798 of 1120 such cannons, 8 of
// 40 on `ooo`: it took its steps on the folded way, from five lengths, and moved the cannon across its aim only.)
const CATALOGUE = JSON.parse(readFileSync(new URL('../data/famous-orbifolds.json', import.meta.url), 'utf8')).entries.filter((e) => e.kind !== 'bad').map((e) => e.ascii);
/** A cannon stood at random: anywhere within one and a half of the piece's room of its own point, its ball flying 0.15 to 2.75 units. */
function anyCannon(set, locate, r) {
  const kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1;
  const P = fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), (set.room || 0.3) * 1.5 * r()));
  return cannonAt(set, locate, P, turned(kind, P, someDir(kind, P), 6.3 * r()), { n: 2, speed: unit * (0.15 + 2.6 * r() * r()), life: 1 });
}

test('Solve, on every surface of the catalogue: every cannon closes, each step nearer, and it is closed still when it is kept and folded again', () => {
  let tried = 0, far = 0, farAt = '';
  const kinds = new Set();
  assert.ok(CATALOGUE.length >= 90, `the catalogue is read (${CATALOGUE.length} surfaces)`);
  for (const sig of CATALOGUE) {
    const { set, locate } = lay(sig), kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1, r = rnd(sig.length * 7919 + sig.charCodeAt(0));
    assert.ok(closesSomewhere(set), `${sig}: a way closes somewhere on it`);
    kinds.add(kind);
    for (let trial = 0; trial < 6; trial++) {
      const el0 = anyCannon(set, locate, r), res = solveCannon(set, locate, el0, T);
      tried++;
      assert.ok(res.ok, `${sig}: cannon ${trial} (its ball flying ${(el0.speed / unit).toFixed(2)}) is solved (${res.why})`);
      for (let i = 1; i < res.steps.length; i++) assert.ok(res.steps[i].gap < res.steps[i - 1].gap, `${sig}: step ${i} is nearer (${res.steps[i].gap} from ${res.steps[i - 1].gap})`);
      const el = res.el, len = el.speed * el.life;
      assert.ok(res.gap <= closedWithin(set, len), `${sig}: closed to ${res.gap}, as near as the surface is exact (${closedWithin(set, len)})`);
      assert.ok(inPiece(set, el.q, 1e-7), `${sig}: the solved cannon stands in the piece`);
      close(el.life * el.n, Math.round(el.life * el.n), 1e-9, `${sig}: its ball's life is a whole number of the times between balls`);
      // kept as he would have drawn it, and folded again: closed, with no word kept that says so
      const again = foldItem(unfolded(kind, el), set, locate);
      assert.ok(again.closed, `${sig}: cannon ${trial}, kept and folded again, is closed still (${closing(set, locate, again.q, again.dir, len, 1).gap} against ${closedWithin(set, len)})`);
      // how far it was moved: told by Solve, and the same as the plane has it
      const was = fixPoint(kind, apply3(el0.h, el0.q)), now = fixPoint(kind, apply3(el.h, el.q)), moved = dist(kind, was, now) / unit;
      close(moved, res.moved / unit, 1e-6 + 30 * pieceDefect(set), `${sig}: moved as far as Solve says`);
      if (moved > far) { far = moved; farAt = sig; }
    }
  }
  assert.ok(kinds.has('H') && kinds.has('E') && kinds.has('S'), 'on all three kinds of surface');
  // (the farthest are on the surfaces that run out without end, where the only ways that close lie far in: `fff` 3.07)
  assert.ok(far < 4, `no cannon is moved out of sight (the farthest ${far.toFixed(2)}, on ${farAt}; ${tried} cannons)`);
});

test('where no way closes: on a flat pattern round one centre Solve has nothing to do, and says so', () => {
  for (const sig of ['4.', '*5.', '1.']) {
    const { set, locate } = lay(sig), r = rnd(sig.length + 3);
    assert.equal(closesSomewhere(set), false, `${sig}: no symmetry slides a line along itself`);
    for (let trial = 0; trial < 4; trial++) {
      const el0 = anyCannon(set, locate, r), res = solveCannon(set, locate, el0, T);
      assert.equal(res.ok, false, `${sig}: nothing is solved`);
      assert.equal(res.why, 'no way closes on this surface', `${sig}: and the reason is given`);
      assert.equal(res.el, el0, `${sig}: the cannon is left as it stood`);
      const g = gapsOf([el0], set, locate, false);
      assert.ok(g.cannons[0].never && !g.cannons[0].closed && g.worst === 0, `${sig}: its cannon is not counted as open`);
    }
  }
  // every other kind of flat pattern has a slide: the friezes and the wallpapers, with mirrors or without
  for (const sig of ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i', '∞∞', 'o', 'xx', '**', '2222', '*442', '333', '22x', '4*2']) {
    assert.equal(closesSomewhere(lay(sig).set), true, `${sig}: a way closes somewhere`);
  }
});

test('how exact a surface is: most to the last digit, a surface with handles as its solver left it; closed is no finer than that', () => {
  for (const sig of ['*532', '532', '*442', '2222', 'o', '*237', '433']) {
    const { set } = lay(sig);
    assert.ok(pieceDefect(set) < 1e-12, `${sig}: its walls make a group to the last digits (${pieceDefect(set)})`);
    close(closedWithin(set, 0.3), CLOSED_TOL * (set.kind === 'E' ? (set.scale || 1) : 1), 1e-18, `${sig}: closed is ${CLOSED_TOL} of a unit, for a short way`);
    close(closedWithin(set, 7 * (set.kind === 'E' ? (set.scale || 1) : 1)), 7 * CLOSED_TOL * (set.kind === 'E' ? (set.scale || 1) : 1), 1e-15, `${sig}: and by its length for a long one`);
  }
  // (the handles' shapes come from a solver: two ways round to one copy differ by a part in 10⁵ on `oooo`)
  const { set, locate } = lay('oooo'), d = pieceDefect(set);
  assert.ok(d > 1e-7 && d < 1e-2, `oooo: its walls make a group to ${d} only`);
  assert.ok(closedWithin(set, 1) >= 20 * d && closedWithin(set, 1) > CLOSED_TOL, 'and closed is counted by that');
  assert.equal(pieceDefect(set), d, 'worked out once for a piece');
  // a way folded through its walls is polished on the folded way itself: closed far below the surface's own seams
  const r = rnd(41);
  for (let trial = 0; trial < 4; trial++) {
    const res = solveCannon(set, locate, anyCannon(set, locate, r), T);
    assert.ok(res.ok && res.gap < 1e-6, `oooo: cannon ${trial} closes to ${res.gap}, finer than the surface's own ${d}`);
  }
});

test('an arrival before the half-period offset closes at an earlier shot and survives a reload', () => {
  const { set, locate, tc } = lay('o', 't2.1.0');
  const { g } = set.walls.find(w => tc.vals[w.vi].t === 1);
  const len = Math.hypot(g[2], g[5]), aim = [g[2] / len, g[5] / len, 0];
  for (const n of [3, 4, 6, 8, 12]) {
    const life = 0.5 - 1 / n;
    const el = cannonAt(set, locate, set.p0, aim, { n, speed: len / life, life });
    assert.ok(el.closed, `${n} shots: the destination also fires one shot before the offset`);
    const solved = solveCannon(set, locate, el);
    assert.ok(solved.ok, solved.why);
    close(solved.el.life, life, 1e-9, 'Solve uses the offset stored on the surface');
    const dr = createDrawing();
    addItem(dr, unfolded('E', solved.el));
    const copy = unpackDrawing(JSON.parse(JSON.stringify(packDrawing(dr, 'E'))), 'E');
    assert.ok(foldItem(copy.items[0], set, locate).closed);
  }
});

// (the last digit chose which of the two was asked, and where that one ran backwards or fired half a period later the way was
//  called open: the bar said "closed in 4 steps", and the ball ended in mid air. Fri 25 Dec 2026)
test('a cannon on a mirror, aimed along it, has two copies in every place, and its way is closed by whichever of them fires as its ball comes in', () => {
  let onOne = 0, halves = 0;
  // stood on each mirror that costs time: solved, and closed however little it stands off the mirror to either side
  for (const [sig, text] of [['*432', 't2.1.1.1'], ['*432', 't6.r3.r3.r3'], ['*442', 't2.1.1.1'], ['*632', 't2.1.1.1'], ['*632', 't2.r0.r0.r0'], ['**', 't2.1.1.0'], ['3*3', 't2.1.0'], ['*237', 't2.1.1.1'], ['*642', 't2.r0.r0.r0'], ['*2223', 't2.1.1.1.1']]) {
    const { set, locate, tc } = lay(sig, text), kind = set.kind, unit = kind === 'E' ? (set.scale || 1) : 1, p0 = fixPoint(kind, set.p0);
    const mirrors = set.walls.filter((wl) => describeIso(kind, wl.g).type === 'mirror'), off = (x) => Math.min(...mirrors.map((wl) => dist(kind, x, fixPoint(kind, apply3(wl.g, x))) / 2));
    let here = 0;
    for (const wl of mirrors.filter((x) => tc.vals[x.vi].t || tc.vals[x.vi].r)) {
      const to = toward(kind, p0, fixPoint(kind, apply3(wl.g, p0))), foot = fixPoint(kind, step(kind, p0, to.d, to.s / 2)), along = left(kind, foot, heading(kind, p0, to.d, to.s / 2));
      const res = solveCannon(set, locate, cannonAt(set, locate, foot, along, { n: 1, speed: 2.2 * unit, life: 1 }), T);
      assert.ok(res.ok, `${sig} ${text}: ${res.why}`);
      if (off(res.el.q) > 1e-7 * unit) continue;           // (a way beside the mirror asked less of it)
      here++;
      for (const hair of [-1e-9, 0, 1e-9]) {
        const q = fixPoint(kind, step(kind, res.el.q, left(kind, res.el.q, res.el.dir), hair * unit));
        assert.ok(closedOf(set, locate, { ...res.el, q }), `${sig} ${text}: solved on a mirror, and open ${hair} beside it`);
      }
      // (one of the two fires half a period after the other, and the ball may come in as either does: so of a speed that fits the one or the other nothing is changed)
      if (tc.vals[wl.vi].r) continue;
      for (const life of [1, 1.5, 2, 2.5]) {
        const again = solveCannon(set, locate, { ...res.el, closed: null, life, speed: res.el.closed.len / life }, T);
        assert.ok(again.ok && Math.abs(again.el.life - life) < 1e-9, `${sig} ${text}: a ball that comes in after ${life} of a period is given ${again.el?.life}`);
        halves++;
      }
    }
    assert.ok(here >= 1, `${sig} ${text}: a way along a mirror closes`);
    onOne += here;
  }
  assert.ok(onOne >= 20 && halves >= 40, `${onOne} ways along mirrors, ${halves} speeds that fit`);
  // and stood anywhere, solved, and laid again as the drawing keeps it
  for (const [sig, text] of [['*432', 't6.r3.r3.r3'], ['*432', 't2.1.1.1'], ['*223', 't4.r0.r0.2']]) {
    const { set, locate } = lay(sig, text), kind = set.kind, r = rnd(text.length * 977 + sig.length);
    for (let trial = 0; trial < 40; trial++) {
      const res = solveCannon(set, locate, anyCannon(set, locate, r), T);
      if (!res.ok) continue;
      const dr = createDrawing();
      addItem(dr, unfolded(kind, res.el));
      const back = unpackDrawing(JSON.parse(JSON.stringify(packDrawing(dr, kind))), kind);
      assert.ok(foldItem(back.items[0], set, locate).closed, `${sig} ${text}: cannon ${trial} is closed still when it is laid again`);
    }
  }
});

test('search exhaustion does not imply that the surface has no closed paths', () => {
  const { set, locate } = lay('o');
  const el = cannonAt(set, locate, set.p0, [1, 0, 0], { n: 1, speed: 1, life: 1 });
  const limited = solveCannon(set, locate, el, T, { runs: 0 });
  assert.equal(limited.ok, false);
  assert.match(limited.why, /No closed path found/);
  assert.equal(limited.el, el);
  assert.ok(solveCannon(set, locate, el).ok);
});

test('Solve under an offset in time: the ball comes in when the copy it reaches fires, that copy\'s offset counted', () => {
  let opened = 0;
  for (const [sig, text] of [['2222', 't2.1.0.0'], ['*442', 't2.1.0.0'], ['333', 't3.1.2'], ['433', 't3.0.1'], ['332', 't3.1.2'], ['*237', 't2.1.1.1']]) {
    let laid;
    try { laid = lay(sig, text); } catch (e) { assert.fail(`${sig} ${text}: ${e.message}`); }
    const { set, locate, tc } = laid, kind = set.kind, r = rnd(text.length * 31 + sig.length);
    assert.ok(tc && tc.m > 1, `${sig} ${text}: an offset in time is on`);
    const tauOf = (hv) => tc.vals[hv].t / tc.m;
    const keptOnes = [];
    let done = 0;
    for (let trial = 0; trial < 8; trial++) {
      const P = fixPoint(kind, step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), 0.4 * (set.room || 0.3) * r()));
      const reach = kind === 'E' ? 2.5 * (set.scale || 1) : kind === 'S' ? 2.2 : 2.6;
      const el0 = cannonAt(set, locate, P, turned(kind, P, someDir(kind, P), 6.3 * r()), { n: 2, speed: reach * (0.6 + r()), life: 1 });
      const res = solveCannon(set, locate, el0, T, { tauOf });
      if (!res.ok) continue;
      done++;
      const el = res.el, tau = tauOf(el.closed.hv);
      // its life, less the offset of the copy it reaches, is a whole number of the times between balls
      const whole = (el.life - tau) * el.n;
      close(whole, Math.round(whole), 1e-9, `${sig} ${text}: the life less the offset ${tau} is whole (${whole})`);
      assert.ok(el.life > 0, 'and it has a life');
      // the value Solve named is the value of the copy the way's last leg reaches, or of a piece next door to it
      const way = cannonWay(set, el, T), last = way.legs[way.legs.length - 1];
      const nextDoor = [last.hv, ...set.walls.map((w) => set.mul[last.hv * set.N + w.vi])];
      assert.ok(nextDoor.includes(el.closed.hv), `${sig} ${text}: the copy reached is the last leg's or one next door`);
      // kept and folded again under the same assignment, it is closed, on the same copy
      const kept = unfolded(kind, el), again = foldItem(kept, set, locate);
      assert.ok(again.closed && again.closed.hv === el.closed.hv, `${sig} ${text}: kept and folded again, closed on the same copy`);
      keptOnes.push({ kept, tau, n: el.n });
    }
    assert.ok(done >= 2, `${sig} ${text}: some cannons are solved (${done})`);
    // with the offsets taken away the same cannon's ball still comes in at a copy, but no longer as it fires, where
    // the offset was no whole number of the times between two balls: it is open again, and nothing had to be told
    const plain = lay(sig);
    for (const k of keptOnes) {
      const f = foldItem(k.kept, plain.set, plain.locate), fits = Math.abs(k.tau * k.n - Math.round(k.tau * k.n)) < 1e-9;
      assert.equal(!!f.closed, fits, `${sig} ${text}: without the offsets a cannon timed for the offset ${k.tau} is ${fits ? 'closed still' : 'open again'}`);
      if (!fits) opened++;
    }
  }
  assert.ok(opened >= 1, `some cannon was opened by taking its offsets away (${opened})`);
});

test('how far from closing: a solved cannon has no gap, an unsolved one has, and a wheel\'s seam counts in a loop only', () => {
  const { set, locate } = lay('*442'), kind = 'E';
  const P = fixPoint(kind, [set.p0[0] + 0.03, set.p0[1] + 0.02, 1]);
  const c0 = cannonAt(set, locate, P, [Math.cos(0.5), Math.sin(0.5), 0], { n: 2, speed: 2.2 * (set.scale || 1), life: 1 });
  const w0 = foldItem(makeElement(kind, 'wheel', P, null, { n: 6, speed: 0.4, r: 0.1 }), set, locate);
  const free = gapsOf([c0, w0], set, locate, false), loop = gapsOf([c0, w0], set, locate, true);
  assert.ok(free.cannons[0].gap > 1e-3 && !free.cannons[0].closed, 'the cannon as he stood it does not close');
  assert.equal(free.wheels[0].seam, 0, 'free, a wheel of any speed has no seam');
  assert.ok(loop.wheels[0].seam > 0.01, 'in a loop it has');
  const res = solveCannon(set, locate, c0, T);
  assert.ok(res.ok, 'the cannon is solved');
  const after = gapsOf([res.el, closeWheel(w0)], set, locate, true);
  assert.ok(after.cannons[0].closed && after.cannons[0].gap < 1e-6 && after.wheels[0].seam < 1e-12 && after.worst < 1e-6, `solved, nothing is left open (${after.worst})`);
  const cl = closing(set, locate, res.el.q, res.el.dir, res.el.speed * res.el.life, 1);
  assert.ok(cl.gap < 1e-6, 'and the way closes when it is flown again');
  assert.ok(closedOf(set, locate, res.el) && !closedOf(set, locate, c0), 'closedOf says the same of both');
  // a thing moved by a step of Solve is stood in the piece again, in the copy it has come to
  const moved = restand(set, locate, c0, step(kind, c0.q, c0.dir, 3.7 * (set.scale || 1)), c0.dir);
  assert.ok(inPiece(set, moved.q, 1e-9), 'restood in the piece');
  assert.ok(dist(kind, fixPoint(kind, apply3(moved.h, moved.q)), fixPoint(kind, apply3(c0.h, step(kind, c0.q, c0.dir, 3.7 * (set.scale || 1))))) < 1e-9, 'where it was moved to');
  assert.equal(moved.hv, locate(fixPoint(kind, apply3(moved.h, set.p0))).vi, 'with the value of the copy it is in');
});

test('the drawing: things are kept as drawn and folded for the piece; undo, redo, the eraser, and the text it is stored as', () => {
  for (const sig of ['*532', '*442', '2222', '*237', '433', 'oo']) {
    const { set, locate } = lay(sig), kind = set.kind, dr = createDrawing();
    const c = fixPoint(kind, set.p0), d = someDir(kind, c), span = kind === 'E' ? 2 * (set.scale || 1) : 2, pts = [];
    for (let i = 0; i <= 40; i++) { const p = step(kind, c, turned(kind, c, d, 0.3), (span * i) / 40); pts.push(p[0], p[1], p[2]); }
    const st = addItem(dr, makeStroke(kind, pts, { ink: '#ff0000', w: 0.03, a: 0.8 }));
    assert.ok(st && st.raw.length === pts.length && st.ink === '#ff0000' && !('parts' in st), `${sig}: a stroke is kept as it was drawn`);
    const fs = foldItem(st, set, locate);
    assert.ok(fs.parts.length >= 1 && fs.of === st, `${sig}: and folded for the piece`);
    close(strokeLength(kind, fs), span, 1e-6 * Math.max(1, span), `${sig}: as long as it was drawn`);
    assert.equal(foldItem(st, set, locate), fs, `${sig}: folded once for a piece`);
    const far = step(kind, c, d, 0.9 * span);
    const wheel = addItem(dr, makeElement(kind, 'wheel', far, null, { ink: 'c1', r: 0.1 }));
    const fw = foldItem(wheel, set, locate);
    assert.ok(inPiece(set, fw.q, 1e-7), `${sig}: a wheel stood far off stands in the piece`);
    assert.ok(dist(kind, fixPoint(kind, apply3(fw.h, fw.q)), far) < 1e-6, `${sig}: and its symmetry carries it back to where he stood it`);
    assert.equal(fw.hv, locate(far).vi, `${sig}: with the value of the copy he stood it in`);
    const cannon = addItem(dr, makeElement(kind, 'cannon', c, d, { ink: 'c0' }));
    assert.equal(dr.items.length, 3);
    const items = () => foldedItems(dr, set, locate);
    assert.equal(items(), items(), `${sig}: the folded list is kept while nothing changes`);
    assert.ok(reachFrom(items(), kind, set.p0) > 0, 'the drawing reaches somewhere');
    // undo and redo
    assert.ok(canUndo(dr) && !canRedo(dr));
    const before = items();
    undo(dr); assert.equal(dr.items.length, 2); assert.ok(canRedo(dr)); assert.equal(items().length, 2); assert.notEqual(items(), before);
    redo(dr); assert.equal(dr.items.length, 3); assert.equal(dr.items[2].id, cannon.id);
    // the eraser: at a point of the stroke, as the plane has it, anywhere along it (and from a copy of it)
    const onStroke = step(kind, c, turned(kind, c, d, 0.3), 0.6 * span);
    // (a small piece has a copy of the cannon near every point: what is asked is that the stroke is among what is found)
    assert.ok(hitItems(items(), set, locate, onStroke, 0.01).includes(st.id), `${sig}: the eraser finds the stroke`);
    if (set.walls.length) assert.ok(hitItems(items(), set, locate, fixPoint(kind, apply3(set.walls[0].g, onStroke)), 0.01).includes(st.id), `${sig}: and from a copy of it`);
    assert.ok(hitItems(items(), set, locate, far, 0.01).includes(wheel.id), `${sig}: and the wheel at its place`);
    assert.equal(removeItems(dr, [st.id]), 1); assert.equal(dr.items.length, 2);
    undo(dr); assert.equal(dr.items.length, 3, 'the eraser is a step of undo');
    // a change of a thing is a step too
    assert.ok(replaceItem(dr, wheel.id, { ...wheel, speed: 3 }));
    assert.equal(dr.items.find((x) => x.id === wheel.id).speed, 3);
    assert.ok(replaceItems(dr, [[wheel.id, { ...wheel, speed: 2 }], [cannon.id, { ...cannon, n: 4 }]]), 'several changes at once');
    undo(dr); assert.equal(dr.items.find((x) => x.id === wheel.id).speed, 3, 'are one step');
    undo(dr); assert.equal(dr.items.find((x) => x.id === wheel.id).speed, 1);
    // stored and read back: the same drawing
    const text = JSON.stringify(packDrawing(dr, kind)), back = unpackDrawing(JSON.parse(text), kind);
    assert.ok(back && back.items.length === 3, `${sig}: read back`);
    assert.ok(!/"h":|"hv":|"parts":/.test(text), `${sig}: the text has no word of the piece or its symmetries`);
    for (let i = 0; i < 3; i++) {
      const a = dr.items[i], b = back.items[i], fa = foldItem(a, set, locate), fb = foldItem(b, set, locate);
      assert.equal(b.type, a.type); assert.equal(b.ink, a.ink);
      if (a.type === 'stroke') { assert.equal(fb.parts.length, fa.parts.length); close(strokeLength(kind, fb), strokeLength(kind, fa), 1e-4, 'the stroke'); assert.deepEqual(fb.parts.map((p) => p.hv), fa.parts.map((p) => p.hv)); }
      else { assert.ok(dist(kind, fa.q, fb.q) < 1e-7, 'the thing\'s place'); assert.equal(fb.hv, fa.hv); assert.equal(b.n, a.n); assert.equal(b.speed, a.speed); }
    }
    assert.equal(unpackDrawing(JSON.parse(text), kind === 'E' ? 'H' : 'E'), null, 'a drawing is for its own kind of surface');
    assert.ok(clearDrawing(dr) && dr.items.length === 0 && canUndo(dr), 'cleared, and undo brings it back');
    undo(dr); assert.equal(dr.items.length, 3);
  }
});

test('THE LAW: the copy he drew in shows a thing as he drew it, under any assignment', () => {
  for (const [sig, text] of [['*442', 'c2.1.0.0'], ['2222', 't2.1.0.0'], ['*532', 'c2.1.1.1'], ['433', 't3.0.1'], ['*237', 'c2.1.1.1'], ['333', 'c3.1.1_t3.1.2']]) {
    const { set, locate } = lay(sig, text), kind = set.kind, N = set.N, inv = set.tc.inv, r = rnd(sig.length * 7 + text.length);
    assert.ok(N > 1, `${sig} ${text}: more than one value`);
    const srcOf = (vi, hv) => set.mul[vi * N + inv[hv]];
    // a stroke a few pieces long, begun some way off: every part of it, where it was drawn, is read at the value 0
    const c = step(kind, set.p0, turned(kind, set.p0, someDir(kind, set.p0), 6.3 * r()), kind === 'E' ? 2.2 * (set.scale || 1) : 1.9);
    const d = turned(kind, c, someDir(kind, c), 6.3 * r()), span = kind === 'E' ? 3 * (set.scale || 1) : 2.5, pts = [];
    for (let i = 0; i <= 60; i++) { const p = step(kind, c, d, (span * i) / 60); pts.push(p[0], p[1], p[2]); }
    const fs = foldItem(makeStroke(kind, pts, {}), set, locate), seen = new Set();
    for (const part of fs.parts) {
      seen.add(part.hv);
      if (part.pts.length < 6) continue;
      // (a point inside the part, as the plane has it: the copy it lies in is the copy that shows it as drawn)
      const mid = [0, 1, 2].map((k) => (part.pts[k] + part.pts[part.pts.length - 3 + k]) / 2), at = fixPoint(kind, apply3(part.h, fixPoint(kind, mid)));
      const loc = locate(at);
      assert.equal(srcOf(loc.vi, part.hv), 0, `${sig} ${text}: where it was drawn, a part is shown as drawn`);
    }
    assert.ok(seen.size > 1, `${sig} ${text}: the stroke runs through copies of more than one value`);
    // a wheel: the copy he stood it in reads the value 0, and a copy next door reads that wall's value, turned about it
    const fw = foldItem(makeElement(kind, 'wheel', c, d, {}), set, locate), vi = locate(c).vi;
    assert.equal(srcOf(vi, fw.hv), 0, `${sig} ${text}: the wheel, where he stood it`);
    for (const wl of set.walls) {
      // the copy across the wall wl of the copy he stood it in
      const there = fixPoint(kind, apply3(fw.h, apply3(wl.g, fw.q))), v2 = locate(there).vi;
      assert.equal(v2, set.mul[fw.hv * N + wl.vi], `${sig} ${text}: the copy across a wall has the wall's value after the wheel's`);
    }
  }
});

test('a drawing is wrapped anew when a slider reshapes the surface: every part in the piece, nothing torn, as long as it was', () => {
  for (const sig of ['3333', 'oo', 'o2', '22222', '2*33']) {
    const m = makeModel(parseSignature(sig)), kind = 'H';
    const fresh = () => { const base = baseFluidDomain(m), set = buildClocks(tcGroup(base), null, null, !!(base.rosette || base.hasFunnel)); return { set, locate: (x) => tcLocate(set.tc, x) }; };
    const first = fresh(), c = fixPoint(kind, first.set.p0), d = turned(kind, c, someDir(kind, c), 0.9), pts = [];
    for (let i = 0; i <= 90; i++) { const p = step(kind, c, turned(kind, c, d, 0.25 * Math.sin(i / 11)), (3.2 * i) / 90); pts.push(p[0], p[1], p[2]); }
    const dr = createDrawing();
    const st = addItem(dr, makeStroke(kind, pts, { w: 0.02 })), wheel = addItem(dr, makeElement(kind, 'wheel', step(kind, c, d, 2.1), d, { r: 0.2 }));
    const long = strokeLength(kind, foldItem(st, first.set, first.locate));
    const id = Object.keys(m.st.cuts)[0], R = rangeOf(m), v0 = m.st.cuts[id].len;
    let shapes = 0;
    for (const v of [R.lo + 0.02, 0.5 * (R.lo + v0), 0.5 * (v0 + R.hi), R.hi - 0.02]) {
      setLen(m, Number(id), v);
      const { set, locate } = fresh();
      shapes++;
      const items = foldedItems(dr, set, locate), fs = items[0], fw = items[1];
      close(strokeLength(kind, fs), long, 1e-5, `${sig}: at the length ${v.toFixed(2)} the stroke is as long as it was drawn`);
      for (let k = 0; k < fs.parts.length; k++) {
        const part = fs.parts[k];
        for (let i = 0; i < part.pts.length; i += 3) assert.ok(inPiece(set, part.pts.slice(i, i + 3), 1e-6), `${sig}: part ${k} lies in the piece as it is now`);
        if (k) {
          const a = fs.parts[k - 1], ea = fixPoint(kind, apply3(a.h, a.pts.slice(-3))), sb = fixPoint(kind, apply3(part.h, part.pts.slice(0, 3)));
          assert.ok(dist(kind, ea, sb) < 1e-5, `${sig}: parts ${k - 1} and ${k} meet`);
        }
      }
      assert.ok(inPiece(set, fw.q, 1e-6) && dist(kind, fixPoint(kind, apply3(fw.h, fw.q)), wheel.at) < 1e-6, `${sig}: the wheel stands in the piece, where he stood it`);
    }
    assert.equal(shapes, 4);
    // (and what is kept did not change)
    assert.equal(dr.items[0], st); assert.equal(dr.rev, 2);
  }
});

test('a stroke thinned keeps its ends and stays within the tolerance; a first drawing stands in the piece', () => {
  const pts = [];
  for (let i = 0; i <= 200; i++) pts.push(i / 200, 0.05 * Math.sin(i / 10), 1);
  const thin = thinLine('E', pts, 0.002);
  assert.ok(thin.length < pts.length / 3 && thin.length >= 6, `thinned from ${pts.length / 3} points to ${thin.length / 3}`);
  assert.deepEqual(thin.slice(0, 3), pts.slice(0, 3)); assert.deepEqual(thin.slice(-3), pts.slice(-3));
  assert.equal(makeStroke('E', [0.1, 0.2, 1], {}).raw.length, 3, 'one point is a dot');
  assert.equal(makeStroke('E', [], {}), null, 'no point is nothing');
  for (const sig of SURFACES) {
    const { set, locate } = lay(sig), kind = set.kind;
    const dr = starterDrawing(kind, set.q || set.p0, set.room || 0.3);
    assert.ok(dr.items.length === 3 && dr.starter && !canUndo(dr), `${sig}: a wheel, a cannon and a stroke to begin with, and no step of undo`);
    const items = foldedItems(dr, set, locate);
    for (const it of items) {
      if (it.type === 'stroke') for (const p of it.parts) for (let i = 0; i < p.pts.length; i += 3) assert.ok(inPiece(set, [p.pts[i], p.pts[i + 1], p.pts[i + 2]], 1e-6), `${sig}: the stroke lies in the piece`);
      else assert.ok(inPiece(set, it.q, 1e-6), `${sig}: the ${it.type} stands in the piece`);
    }
    const bead = foldItem(makeStroke(kind, dr.items[0].raw, { beads: 3, speed: 1 }), set, locate);
    const way = strokeWay(kind, bead), b = beadsAt(bead, way, 1.3, T);
    assert.equal(b.length, 3);
    for (const x of b) { const at = alongStroke(kind, way, x.s); assert.ok(inPiece(set, fixPoint(kind, at.x), 1e-6), `${sig}: a bead runs on the stroke`); }
  }
});
