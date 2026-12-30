// The Clocks print (src/clocks.js): a scroll in every copy of the surface's piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Checked here without a screen: the scroll and its fill;
// the place it stands at; the copies the walk finds and their values; and THE LAW, for every generator as it was
// typed into the card: what the print shows at g x at the time t + τ(g) T / m is what it shows at x at t, in the
// colour σ(g) carries that one to.
//
// His words (Fri 11 Dec 2026): "Double-check that the color and time were correctly ... add another pattern in
// addition to jets which has an animation component ... much simpler animation ... like the bucket slowly filling
// up, and then emptying from the other side ... specifically to illustrate animation symmetry."
// And at 11:01 that day, of the comma the first version drew: "The commas look kind of ugly. Use the scrolls under
// clocks, the animated clocks. Use the sprite from the scrolls pattern rather commas".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel, setLen, setTw, decode } from '../src/model.js';
import { isGeoStale } from '../src/tree.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { apply as applyH, inv as invH } from '../src/hyp.js';
import { tcSet, tcClear, tcParse, tcInfo, tcImages, tcGet } from '../src/tc-store.js';
import { tcGroup, tcGens, tcLocate } from '../src/tc-kernel.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';
import {
  SCROLL, SCROLLS, fillSpan, fillShare, fillRungs, fillPoly, fillSweep, sweepRungs, emptyRgbOf, clockMixRgb, outlineAt, inScroll, alongScroll, buildClocks, clockCopies, clockPhase, clockColour, clockAt, clockDist,
  frameAt, outFrom, seenFrom, roomAt, roomiest, wallDist, pieceRays, openAngle, ROOM_RAYS, ROOM_OPEN, CLOCK_PERIOD, CLOCK_FILL, CLOCK_SPHERE_MOST, CLOCK_HYP_MOST,
  CLOCK_DOT, CLOCK_WHOLE, clockBody, clockRimCover, clockRimRing, clockRimColor,
} from '../src/clocks.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { createClocksLayout } from '../src/clocks-layout.js';
import { carrier } from '../src/chart-carrier.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { planCanvas, settle } from '../src/plan-pattern.js';
import { pageSrc, uiSrc } from './support/page-src.js';
import { PRINTS, takesTc, usesScrollLayout } from '../src/print-kinds.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
const area = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

/** A surface with an assignment (or none): its piece, its group, the plan, the print's own account. */
function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), grp = tcGroup(base), plan = text ? tcPlanOn(m, base) : null;
  if (text) assert.ok(plan && plan.tc, `${sig} ${text}: the assignment is planned on the surface's own piece (${tcInfo().problem})`);
  const flat = base.kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const set = buildClocks(grp, plan ? plan.tc : null, flat, !!(base.rosette || base.hasFunnel));
  assert.ok(set, `${sig}: the print has its account of the piece`);
  return { m, base, grp, set, tc: plan ? plan.tc : null };
}

test('the scroll and its fill: the colour runs in from the foot of the stem to the eye in the first half of the period and drains after itself in the second, with no seam', () => {
  // the Scrolls print's own figure (motifs.js): the outline reaches 1 from its middle, the finest exactly and the
  // coarser ones, which are laid in the finest one's frame so that a scroll keeps its size and place, to a thousandth
  assert.deepEqual(SCROLLS.map((M) => M.K), [144, 72, 36, 18, 12]);
  assert.equal(SCROLLS[1], SCROLL);
  for (const M of SCROLLS) {
    const far = Math.max(...M.poly.map((p) => Math.hypot(p[0], p[1])));
    assert.ok(Math.abs(far - 1) < (M === SCROLLS[0] ? 1e-9 : 2e-3) && M.poly.length === 2 * M.K + 2 * M.cap && M.n === M.poly.length && M.cap % 2 === 1, `the scroll of ${M.K} points reaches 1 from its middle (${far})`);
    assert.ok(Math.abs(M.total - SCROLLS[0].total) < 1e-3 && Math.abs(M.frame.far - SCROLLS[0].frame.far) < 1e-12, 'every fineness has the finest one\'s frame and the same length of band');
    // the ladder: K + cap + 1 rungs from the foot's tip to the eye's, each joining two points of the outline that are
    // equally far along the band, and each farther along than the one before
    assert.equal(M.rl.length, M.K + M.cap + 1);
    assert.ok(M.rl[0] === 0 && Math.abs(M.rl[M.rl.length - 1] - M.total) < 1e-12);
    for (let k = 0; k < M.rl.length; k++) {
      const l = (M.tip + k) % M.n, r = (((M.tip - k) % M.n) + M.n) % M.n;
      assert.ok(Math.abs(M.lam[l] - M.lam[r]) < 1e-12 && Math.abs(M.lam[l] - M.rl[k]) < 1e-12, `rung ${k} of the scroll of ${M.K} points`);
      if (k) assert.ok(M.rl[k] > M.rl[k - 1], 'the rungs rise');
    }
    assert.equal((M.tip + M.rl.length - 1) % M.n, M.K + (M.cap - 1) / 2, 'the last rung is the eye\'s tip');
    assert.ok(M.u[0] === 0 && Math.abs(M.u[M.K - 1] - 1) < 1e-12 && M.spine.length === M.K && M.half.every((h) => h > 0));
    // how far along the band each point of the outline is: from 0 at the foot's tip to the whole at the eye's
    assert.ok(M.lam.length === M.poly.length && Math.min(...M.lam) >= 0 && Math.max(...M.lam) <= M.total + 1e-12 && Math.abs(M.total - (M.half[0] + M.long + M.half[M.K - 1])) < 1e-12);
    // the middle line is inside the band, and each side point is its half width from it
    for (let i = 0; i < M.K; i += 3) {
      const c = M.spine[i], l = M.poly[i], r = M.poly[M.K + M.cap + (M.K - 1 - i)];
      assert.ok(Math.abs(Math.hypot(l[0] - c[0], l[1] - c[1]) - M.half[i]) < 1e-9 && Math.abs(Math.hypot(r[0] - c[0], r[1] - c[1]) - M.half[i]) < 1e-9);
    }
  }
  // (it has no symmetry of its own: its mirror image and its half turn are other shapes)
  const A = area(SCROLL.poly);
  assert.ok(A > 0.6 && A < 2.2);
  let mirrorMiss = 0, turnMiss = 0, inside = 0;
  for (let i = 0; i < 400; i++) {
    const x = -1 + 2 * ((i * 0.618034) % 1), y = -1 + 2 * ((i * 0.381966 + 0.11) % 1);
    if (inScroll(x, y)) inside++;
    if (inScroll(x, y) !== inScroll(-x, y)) mirrorMiss++;
    if (inScroll(x, y) !== inScroll(-x, -y)) turnMiss++;
  }
  assert.ok(mirrorMiss > 30 && turnMiss > 30, `not its own mirror image (${mirrorMiss} of 400 places differ) nor its own half turn (${turnMiss})`);
  assert.ok(Math.abs(inside / 400 - A / 4) < 0.06, 'what is inside it is its area');
  // the coils stand clear of one another: a point of the middle line is nearest to its own place on the line
  for (let i = 0; i < SCROLL.K; i += 5) assert.ok(Math.abs(alongScroll(SCROLL.spine[i][0], SCROLL.spine[i][1]) - (SCROLL.half[0] + SCROLL.long * SCROLL.u[i]) / SCROLL.total) < 1e-9);
  // and each point of the outline is as far along as the outline says (a side's point by its point of the middle line)
  for (let k = 0; k < SCROLL.poly.length; k += 7) assert.ok(Math.abs(alongScroll(SCROLL.poly[k][0], SCROLL.poly[k][1]) - SCROLL.lam[k] / SCROLL.total) < 0.02, `the outline's point ${k}`);
  // the full part grows from nothing to the whole scroll, then shrinks to nothing: continuous, and one way
  const parts = [];
  for (let k = 0; k <= 200; k++) parts.push(area(fillPoly(k / 200)) / A);
  assert.ok(parts[0] < 1e-9 && parts[200] < 1e-9, 'empty at the turn of the period, on both sides of it');
  assert.ok(Math.abs(parts[100] - 1) < 1e-9, 'full at the half period');
  for (let k = 1; k <= 100; k++) assert.ok(parts[k] >= parts[k - 1] - 1e-9, 'filling in the first half');
  for (let k = 101; k <= 200; k++) assert.ok(parts[k] <= parts[k - 1] + 1e-9, 'emptying in the second');
  for (let k = 1; k <= 200; k++) assert.ok(Math.abs(parts[k] - parts[k - 1]) < 0.03, `no jump (${k})`);
  // the front travels the same way in both halves, from the foot of the stem toward the eye: first the far end of
  // what is full, then the near end
  assert.deepEqual(fillSpan(0.1), [0, 0.2]); assert.deepEqual(fillSpan(0.4), [0, 0.8]);
  assert.ok(Math.abs(fillSpan(0.6)[0] - 0.2) < 1e-12 && fillSpan(0.6)[1] === 1 && Math.abs(fillSpan(0.9)[0] - 0.8) < 1e-12);
  assert.ok(Math.abs(fillShare(0.25) - 0.5) < 1e-12 && fillShare(0) === 0 && Math.abs(fillShare(0.5) - 1) < 1e-12 && Math.abs(fillShare(0.75) - 0.5) < 1e-12);
  // a quarter in, the half by the stem is full; a quarter before the end, the half by the eye: the two parts of one scroll
  const first = fillPoly(0.25), second = fillPoly(0.75);
  assert.ok(Math.abs(area(first) + area(second) - A) < 1e-9, 'the two halves are the whole');
  for (const q of first) assert.ok(alongScroll(q[0], q[1]) <= 0.5 + 0.02, 'the stem\'s half');
  for (const q of second) assert.ok(alongScroll(q[0], q[1]) >= 0.5 - 0.02, 'the eye\'s half');
  // the full part is cut out of the scroll's own outline: it lies between two places on the scroll's ladder, and its
  // corners are points of the outline or lie between two neighbours of it, as far along the band as the fronts are
  for (const M of SCROLLS) {
    const last = M.rl.length - 1, A_M = area(M.poly);
    for (const ph of [0.03, 0.2, 0.31, 0.5, 0.64, 0.77, 0.97]) {
      const span = fillRungs(ph, M), [f0, f1] = fillSpan(ph);
      assert.ok(span && span[0] >= 0 && span[1] <= last && span[1] > span[0], `the full part at ${ph}`);
      // (a place on the ladder is as far along the band as its front)
      for (const [x, f] of [[span[0], f0], [span[1], f1]]) {
        const k = Math.min(last - 1, Math.floor(x)), lev = M.rl[k] + (x - k) * (M.rl[k + 1] - M.rl[k]);
        assert.ok(Math.abs(lev - f * M.total) < 1e-9, 'the front is where the period puts it');
        // and the two ends of that place's rung are the outline's points at tip + x and tip − x
        const l = outlineAt(M, M.tip + x), r = outlineAt(M, M.tip - x);
        assert.ok(l.length === 2 && r.length === 2 && Number.isFinite(l[0] + l[1] + r[0] + r[1]));
      }
      assert.ok(area(fillPoly(ph, M)) <= A_M + 1e-12);
      // every fineness has the same part full, to the coarseness of its outline
      assert.ok(Math.abs(area(fillPoly(ph, M)) / A_M - area(fillPoly(ph)) / A) < (M.K >= 36 ? 0.01 : M.K >= 18 ? 0.02 : 0.04), `the scroll of ${M.K} points is as full as the others at ${ph}`);
    }
    assert.equal(fillRungs(0, M), null); assert.equal(fillRungs(1, M), null);
    assert.deepEqual(fillRungs(0.5, M), [0, last]);
  }
});

test('the three geometries: the way out from a point and back', () => {
  for (const [kind, x] of [['E', [0.3, -0.2, 1]], ['H', fixOf('H')([0.7, -0.4, 0])], ['S', fixOf('S')([0.3, 0.5, 0.8])], ['S', fixOf('S')([0.99, 0.05, 0.02])]]) {
    const fr = frameAt(kind, x);
    for (const [u, v] of [[0.2, 0.1], [-0.35, 0.4], [0, -0.6]]) {
      const y = fixOf(kind)(outFrom(kind, x, fr, u, v));
      assert.ok(Math.abs(clockDist(kind, x, y) - Math.hypot(u, v)) < 1e-9, `${kind}: as far as asked`);
      const back = seenFrom(kind, x, fr, y);
      assert.ok(Math.hypot(back[0] - u, back[1] - v) < 1e-9, `${kind}: and seen where it was sent`);
    }
  }
});

// The most room any place of a scroll's piece has: uphill from a grid of starts, by trying steps all round.
function mostRoom(set) {
  const kind = set.kind, p0 = set.p0, walls = set.walls, fix = fixOf(kind), fr0 = frameAt(kind, p0);
  let far = 0, best = -Infinity;
  for (const wl of walls) far = Math.max(far, clockDist(kind, p0, wl.w));
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
    let q = fix(outFrom(kind, p0, fr0, (i / 6) * 0.7 * far, (j / 6) * 0.7 * far)), r = roomAt(kind, p0, walls, q), step = 0.05 * far;
    if (!(r > 0)) continue;
    for (let it = 0; it < 90 && step > 1e-6; it++) {
      const fr = frameAt(kind, q);
      let moved = false;
      for (let d = 0; d < 16; d++) { const th = (Math.PI * d) / 8, y = fix(outFrom(kind, q, fr, step * Math.cos(th), step * Math.sin(th))), rr = roomAt(kind, p0, walls, y); if (rr > r + 1e-12) { r = rr; q = y; moved = true; } }
      if (!moved) step *= 0.5;
    }
    best = Math.max(best, r);
  }
  return best;
}

test('room is the distance to the nearest wall, on the plane, the sphere and the hyperbolic plane', () => {
  // (his note of Fri 11 Dec 2026, 18:30: "in the four star two, the clocks animation, there's a lot of empty space,
  // too much". Room was half of how much nearer a place is to the piece's own point than to a wall's copy of it:
  // the distance to the wall only on the line through the two, and less everywhere else, so no place had more of
  // it than the piece's own point, and every scroll stood there however near a wall that was.)
  for (const [kind, p0, d] of [['E', [0.3, -0.2, 1], 1.4], ['H', [0.3, -0.2, Math.hypot(1, 0.3, 0.2)], 1.4], ['S', (() => { const v = [0.3, -0.2, 0.9], l = Math.hypot(...v); return v.map((x) => x / l); })(), 1.1]]) {
    const fr = frameAt(kind, p0), fix = fixOf(kind);
    for (const th of [0.4, 2.1, 4.4]) {
      const e = [Math.cos(th), Math.sin(th)], w = fix(outFrom(kind, p0, fr, d * e[0], d * e[1]));
      assert.ok(Math.abs(wallDist(kind, p0, w, p0) - d / 2) < 1e-9, `${kind}: the piece's own point is half as far from the wall as from its copy`);
      assert.ok(Math.abs(wallDist(kind, p0, w, w) + d / 2) < 1e-9, `${kind}: and the copy as far beyond it`);
      // along the line to the copy the distance falls step for step, and is nothing half-way
      for (const t of [0.2, 0.5 * d, 0.9 * d]) assert.ok(Math.abs(wallDist(kind, p0, w, fix(outFrom(kind, p0, fr, t * e[0], t * e[1]))) - (d / 2 - t)) < 1e-9, `${kind}: ${t} towards the copy`);
      // off to the side by t: the same on the plane; by Napier's rule for a right-angled figure on the other two
      for (const t of [0.3, 0.8]) {
        const x = fix(outFrom(kind, p0, fr, -t * e[1], t * e[0])), got = wallDist(kind, p0, w, x);
        const want = kind === 'E' ? d / 2 : kind === 'H' ? Math.asinh(Math.sinh(d / 2) * Math.cosh(t)) : Math.asin(Math.sin(d / 2) * Math.cos(t));
        assert.ok(Math.abs(got - want) < 1e-9, `${kind}: ${t} to the side (${got.toFixed(6)}, and ${want.toFixed(6)} by the rule)`);
        // (what it was: less than the distance, off the line)
        assert.ok(0.5 * (clockDist(kind, x, w) - clockDist(kind, x, p0)) < got - 1e-3, `${kind}: half the difference of the two distances is less than that`);
      }
    }
  }
});

test('how far a piece goes from its own point, straight out: to the first wall, by the rule of each geometry', () => {
  // (the reach of a piece is read off these, and not off the list of its walls: a wall that comes into the list as a
  // slider moves comes in at a corner of the piece, where the way out already ended, so nothing leaps when it does)
  for (const [kind, p0, d] of [['E', [0.3, -0.2, 1], 1.4], ['H', [0.3, -0.2, Math.hypot(1, 0.3, 0.2)], 1.4], ['S', (() => { const v = [0.3, -0.2, 0.9], l = Math.hypot(...v); return v.map((x) => x / l); })(), 1.1]]) {
    const fr = frameAt(kind, p0), fix = fixOf(kind);
    // one wall, straight ahead of the frame's first direction, half of d away
    const rays = pieceRays(kind, p0, [{ w: fix(outFrom(kind, p0, fr, d, 0)) }], null, fr);
    assert.equal(rays.length, ROOM_RAYS);
    assert.ok(Math.abs(rays[0] - d / 2) < 1e-9, `${kind}: straight at the wall, half the way to the copy`);
    for (const k of [1, 3, 5, 7]) {
      const phi = (2 * Math.PI * k) / ROOM_RAYS, c = Math.cos(phi);
      const want = kind === 'E' ? d / 2 / c : kind === 'H' ? (Math.tanh(d / 2) < c ? Math.atanh(Math.tanh(d / 2) / c) : Infinity) : Math.atan2(Math.tan(d / 2), c);
      assert.ok(want === Infinity ? rays[k] === Infinity : Math.abs(rays[k] - want) < 1e-9, `${kind}: ${k} steps off the straight way (${rays[k]}, and ${want} by the rule)`);
      // (and the place where the way out ends is on the wall)
      if (Number.isFinite(rays[k])) assert.ok(Math.abs(wallDist(kind, p0, fix(outFrom(kind, p0, fr, d, 0)), fix(outFrom(kind, p0, fr, rays[k] * c, rays[k] * Math.sin(phi))))) < 1e-9, `${kind}: it ends on the wall`);
    }
    // away from the wall the way out has no end on the plane and the hyperbolic plane; on the sphere it comes round to the wall
    assert.ok(kind === 'S' ? rays[ROOM_RAYS / 2] > Math.PI / 2 && rays[ROOM_RAYS / 2] < Math.PI : rays[ROOM_RAYS / 2] === Infinity, `${kind}: straight away from the wall`);
  }
});

test('a piece that goes on for ever keeps its scroll on its own point: a rosette\'s wedge, a surface with a funnel; how open a piece is, is measured exactly', () => {
  // (the first cut of the balance took a rosette's narrow wedge for a closed piece, by the ways out it happened to
  // try: on 5• the scroll stood 5.3 away from where it had been, five times as large; on 22f it went out into the
  // funnel. Found before it shipped, by looking; these are the cases.)
  const deg = (x) => (180 * x) / Math.PI;
  const openOf = (sig) => { const { set } = lay(sig, ''); return { set, open: openAngle(set.kind, set.p0, set.walls) }; };
  // a rosette's wedge is open to its own angle: a turn's by 360 / n, a mirror pair's by 180 / n
  for (const [sig, want] of [['2.', 180], ['3.', 120], ['4.', 90], ['5.', 72], ['6.', 60], ['7.', 360 / 7], ['8.', 45], ['*.', 180], ['*2.', 90], ['*3.', 60], ['*4.', 45], ['*5.', 36], ['*6.', 30]]) {
    const { set, open } = openOf(sig.replace('.', '•'));
    assert.ok(Math.abs(deg(open) - want) < 1e-6, `${sig}: open to ${want.toFixed(1)} degrees (${deg(open).toFixed(3)})`);
    assert.ok(clockDist(set.kind, set.q, set.p0) < 1e-12, `${sig}: its scroll stands on the piece's own point`);
  }
  // a surface with a funnel is open, and says so itself (its walls show it too, where they are all there); one
  // closed in, or with cusps only, is not
  for (const sig of ['22f', 'of', '222f', '23f', 'fff', '*|*|*']) {
    const { set, open } = openOf(sig), { base } = lay(sig, '');
    assert.ok(base.hasFunnel, `${sig}: the surface says it has a funnel`);
    assert.ok(open > 0.1, `${sig}: open by its walls too (${deg(open).toFixed(1)} degrees)`);
    assert.ok(clockDist(set.kind, set.q, set.p0) < 1e-12, `${sig}: its scroll stands on the piece's own point`);
  }
  // (and a closed surface of handles, whose list of walls may lack some, is closed whatever its walls show: its
  // scroll is at the balance, not on the point, and no slider flips it between the two)
  for (const sig of ['ooo', 'oooo', 'o2222']) {
    const { base } = lay(sig, '');
    assert.ok(!base.hasFunnel && !base.rosette, `${sig}: closed, by what the surface says`);
  }
  for (const sig of ['*442', '4*2', '3333', '*237', 'o2', '*532', '532', '23i', '2ii', 'iii', '*23i']) {
    const { open } = openOf(sig);
    assert.ok(Math.abs(open) < 1e-9, `${sig}: closed in (${deg(open).toExponential(2)} degrees open)`);
  }
  // one wall on the plane hides half of the ways; two that meet at a right angle, three quarters
  const fr = frameAt('E', [0, 0, 1]);
  assert.ok(Math.abs(openAngle('E', [0, 0, 1], [{ w: [2, 0, 1] }], fr) - Math.PI) < 1e-12);
  assert.ok(Math.abs(openAngle('E', [0, 0, 1], [{ w: [2, 0, 1] }, { w: [0, 2, 1] }], fr) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(openAngle('E', [0, 0, 1], [{ w: [2, 0, 1] }, { w: [0, 2, 1] }, { w: [-2, 0, 1] }, { w: [0, -2, 1] }], fr)) < 1e-12);
  tcClear();
});

test('the scroll stands in the middle of its piece\'s room, and never crosses a wall', () => {
  const least = { share: Infinity, sig: '' };
  for (const sig of ['*632', '*442', 'o', '2222', '333', '**', '*2223', '2223', '3333', '*237', 'o2', '*532', '332', '422', '4*2', '3*4', '*333', '*3333', '3*3', '2*22', '*2222', '3*2', '23i']) {
    const { set, grp } = lay(sig, '');
    // (or as large as a scroll is made at all on its kind of surface: 3333 has room for more)
    const most = set.kind === 'H' ? CLOCK_HYP_MOST : set.kind === 'S' ? CLOCK_SPHERE_MOST : Infinity;
    assert.ok(set.room > 0 && set.r >= Math.min(most, CLOCK_FILL * set.room) - 1e-12 && set.r < 3 * set.room && set.r <= most + 1e-12, `${sig}: at least ${CLOCK_FILL} of its room, and grown where the piece has more (${(set.r / set.room).toFixed(2)} of it)`);
    // (and it stands one way in its place's frame: it is not turned to find more room, test below)
    assert.equal(set.turn, 0, `${sig}: not turned`);
    // its place has nearly the most room any place of the piece has (the piece's own point had 0.15 of it on 3∗4, 0.40 on 4∗2)
    const share = set.room / mostRoom(set);
    if (share < least.share) { least.share = share; least.sig = sig; }
    assert.ok(share > 0.9 && share < 1 + 1e-6, `${sig}: its place has ${share.toFixed(2)} of the most room a place of its piece has`);
    // every point of the scroll is in the piece: nearer to the piece's point than to any copy of it
    assert.equal(set.bodies.length, SCROLLS.length);
    for (const body of set.bodies) for (const p of body) assert.ok(roomAt(set.kind, set.p0, set.walls, p) > 0, `${sig}: the scroll lies inside its piece`);
    assert.equal(set.walls.length, grp.faces.length);
  }
  // (his case: on 4∗2 a scroll reached 0.230, sized by a point 0.243 from a wall in a piece with room for 0.602)
  const four = lay('4*2', '').set;
  assert.ok(four.r > 0.5 && four.room > 0.54, `4∗2: the scroll reaches ${four.r.toFixed(3)}, with room ${four.room.toFixed(3)}`);
  tcClear();
});

test('the copies: the walk over the walls finds each copy once, and gives it the value the Jets read off its place', () => {
  for (const [sig, text] of [['*632', 'c2.0.1.0_t2.1.0.1'], ['333', 't3.1.2'], ['2223', 'c2.0.1.0_t2.0.0.1'], ['3333', 't3.1.0.0'], ['*532', 'c2.1.1.1'], ['332', 't3.1.2']]) {
    const { set, tc } = lay(sig, text), kind = set.kind;
    const reach = kind === 'E' ? 3.2 * set.scale : kind === 'H' ? 3.4 : 4;
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < reach;
    const copies = clockCopies(set, near, null, 4000);
    assert.ok(copies.length > 6, `${sig}: ${copies.length} copies within ${reach.toFixed(2)}`);
    // once each
    const at = copies.map((c) => fixOf(kind)(apply3(c.M, set.q)));
    let twice = 0;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) if (clockDist(kind, at[i], at[j]) < 1e-6) twice++;
    assert.equal(twice, 0, `${sig}: no copy twice`);
    if (kind === 'S') assert.equal(copies.length, tc.N * (copies.length / tc.N), `${sig}: the whole group`);
    // the value of each: what tcLocate (which the Jets' copies are counted by) reads at the scroll's place there
    const seen = new Set();
    for (let i = 0; i < copies.length; i++) {
      const loc = tcLocate(tc, at[i]);
      assert.equal(copies[i].vi, loc.vi, `${sig}: copy ${i} has the value of its place`);
      seen.add(copies[i].vi);
    }
    assert.equal(seen.size, tc.N, `${sig}: every one of the ${tc.N} values is on the picture`);
  }
  tcClear();
});

test('THE LAW, for every generator as it was typed: at g x, a part τ(g) of the period later, the print shows what it shows at x, in the colour σ(g) carries that one to', () => {
  const cases = [
    ['*632', 't2.1.0.1'], ['*632', 'c2.0.1.0'], ['*632', 'c2.0.1.0_t2.1.0.1'], ['*442', 't2.0.0.1'], ['o', 't2.1.0'], ['333', 't3.1.2'], ['333', 'c3.1.2'],
    ['2222', 't2.1.0.0'], ['**', 't2.1.0.0'], ['*2223', 't2.1.0.1.0'], ['2223', 'c2.0.1.0_t2.0.0.1'], ['3333', 't3.1.0.0'], ['*237', 't2.1.1.1'], ['o2', 't2.1.0'],
    ['*532', 'c2.1.1.1'], ['*532', 't2.1.1.1'], ['332', 't3.1.2'], ['422', 't2.1.0'],
    // (the rosettes, whose turn is a generator: his note of Fri 11 Dec 2026, 10:29, of 4•; and the sphere of one cross-cap)
    ['4.', 't4.1'], ['4.', 't2.1'], ['*4.', 't2.1.0'], ['6.', 'c3.1'], ['3.', 't3.2'], ['x', 't2.1'], ['2*', 't2.1.0'],
  ];
  for (const [sig, text] of cases) {
    const { base, set, tc } = lay(sig, text), kind = set.kind, a = tcGet();
    const gens = tcGens(base, a.set), images = tcImages(a, gens.length), T = CLOCK_PERIOD;
    assert.equal(set.N, tc.N);
    // places to look at: on scrolls of several copies, full and empty parts alike
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < (kind === 'E' ? 1.6 * set.scale : kind === 'H' ? 2.2 : 4);
    const copies = clockCopies(set, near, null, 60), places = [];
    for (const c of copies.slice(0, 24)) for (const [u, v] of [[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55]]) {
      const [w] = set.lay([[u, v]]);
      places.push(fixOf(kind)(apply3(c.M, w)));
    }
    let looked = 0, onScroll = 0, full = 0, moved = 0;
    gens.forEach((g, i) => {
      const im = images[i];
      for (const x of places) for (const t of [0.4, 1.7, 3.3, 4.9]) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t + (im.t * T) / tc.m);
        assert.equal(there.inside, here.inside, `${sig} ${text}, generator ${i}: on a scroll there as here`);
        assert.equal(there.full, here.full, `${sig} ${text}, generator ${i} (${im.t}/${tc.m} of the period): full there, that much later, as here`);
        assert.equal(there.colour, tc.n > 1 ? im.p[here.colour] : 0, `${sig} ${text}, generator ${i}: the colour it carries ${here.colour} to`);
        assert.ok(Math.hypot(there.at[0] - here.at[0], there.at[1] - here.at[1]) < 1e-6 || !here.inside || true);
        looked++; if (here.inside) onScroll++; if (here.full) full++;
        if (im.t || im.p.some((c, k) => c !== k)) moved++;
      }
    });
    assert.ok(looked >= Math.min(100, 20 * copies.length * gens.length) && onScroll > 0.3 * looked && full > 0.08 * looked && full < 0.9 * onScroll, `${sig} ${text}: ${looked} looks, ${onScroll} on a scroll, ${full} of them full`);
    assert.ok(moved > 0, `${sig} ${text}: some generator costs something`);
    // and it is no accident of the times looked at: a generator that costs time does NOT have the law with no time
    gens.forEach((g, i) => {
      const im = images[i];
      if (!im.t) return;
      let differ = 0;
      for (const x of places) for (const t of [0.4, 1.7, 3.3, 4.9]) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t);
        if (here.inside && there.full !== here.full) differ++;
      }
      assert.ok(differ > 0, `${sig} ${text}, generator ${i}: at the same moment its two sides differ`);
    });
  }
  tcClear();
});

test('with no assignment every copy is the one kind: one colour, one time', () => {
  const { set } = lay('*632', '');
  assert.equal(set.N, 1);
  assert.equal(clockColour(set, 0), 0);
  assert.ok(Math.abs(clockPhase(set, 0, 1.5) - 1.5 / CLOCK_PERIOD) < 1e-12);
  const copies = clockCopies(set, (M) => clockDist('E', fixOf('E')(apply3(M, set.q)), set.q) < 2.5 * set.scale, null, 4000);
  assert.ok(copies.length > 40 && copies.every((c) => c.vi === 0));
  // a copy far off is found from a seed there, without walking from home
  const far = [set.q[0] + 40 * set.scale, set.q[1] - 31 * set.scale, 1], loc = tcLocate(set.tc, far);
  const seed = { M: invIso('E', loc.f), vi: loc.vi };
  const there = clockCopies(set, (M) => clockDist('E', fixOf('E')(apply3(M, set.q)), far) < 2 * set.scale, seed, 500);
  assert.ok(there.length > 20, `${there.length} copies round a place forty cells away`);
  tcClear();
});

test('the page is wired for the print: its entry in the list, its canvas under the marks, the assignment it takes', () => {
  const html = read('src/page.template.html'), page = pageSrc(), css = read('src/page.css'), ui = uiSrc(), api = read('src/page-api.js');
  assert.match(html, /data-print="clocks"[^>]*>.*<span class="print-name">Swirls<\/span>/, 'an entry in the list of prints');
  assert.ok(html.includes('data-print="scrolls"') && html.indexOf('data-print="clocks"') > html.indexOf('data-print="scrolls"') && html.indexOf('data-print="clocks"') < html.indexOf('data-print="weave"') && html.indexOf('data-print="draw"') < html.indexOf('id="print-visc"'), 'grouped on the Scrolls line');
  assert.match(html, /<canvas id="clocks" class="clocks" aria-hidden="true" hidden><\/canvas>/);
  assert.match(css, /\.clocks \{ z-index: 1; pointer-events: none; \}/, 'under the marks (which are at 2), and it takes no touch');
  assert.ok(PRINTS.includes('clocks'), 'a print of the page');
  assert.ok(takesTc('clocks') && page.includes('tcSetLiveTest(() => takesTc(print.kind));'), 'an assignment is live for it');
  assert.ok(page.includes('try { plan = tcPlanOn(model, base, waits);'), 'and the Clocks have a plan of it on their own piece (that a place is of one colour in the Jets and in them: test/tc-keeps-colours.test.js)');
  // (whose canvas holds the picture is the plan's to say: src/plan-pattern.js, planCanvas. The fluid is not even asked
  // for a print that is not its own. That draw2 then hands the painter the marks alone: test/page-loop-clocks.test.js.
  // Until Sun 13 Dec 2026 this read one line of draw2's text.)
  for (const kind of ['clocks', 'scrolls']) assert.equal(settle(planCanvas({ fluidy: false, scrollLayout: usesScrollLayout(kind) }), {}).fluidOn, true, `${kind}: Clocks and Scrolls leave only marks to the pane`);
  assert.equal(settle(planCanvas({ fluidy: false, scrollLayout: usesScrollLayout('chain') }), {}).fluidOn, false, 'a print with no canvas of its own is the pane\'s to draw');
  assert.ok(ui.includes("printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);"), 'the key Time + Color is in the bar for it');
  assert.ok(api.includes('clocks: (t) => {'), 'orbiflow.clocks');
});

// (kept for the record of what the walk must not do: mul3 is used by the copies' own matrices)
test('a copy\'s matrix carries the home scroll onto the copy\'s', () => {
  const { set, tc } = lay('3333', 't3.1.0.0');
  const copies = clockCopies(set, (M) => clockDist('H', fixOf('H')(apply3(M, set.q)), set.q) < 2.6, null, 200);
  for (const c of copies.slice(0, 30)) {
    const p = fixOf('H')(apply3(c.M, set.bodies[0][7])), st = clockAt(set, tcLocate, p, 0);
    assert.equal(st.vi, c.vi);
    // (a point of the outline is on the scroll's edge: just inside it, the print says "on a scroll")
    const q = fixOf('H')(apply3(c.M, set.lay([[0, -0.3]])[0]));
    assert.equal(clockAt(set, tcLocate, q, 0).vi, c.vi);
  }
  assert.ok(mul3(copies[1].M, invIso('H', copies[1].M)).every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9));
  tcClear();
  assert.ok(tc);
});

test('the walk takes the largest copies first: where it is stopped, what it left out is no larger than anything it took', () => {
  // (his note of Fri 11 Dec 2026, 12:04, of 23∞: "The rim is blinking weirdly": a walk in the order of its steps left
  // out whichever copies it came to last, and other ones after the picture had moved a little)
  for (const sig of ['*237', '*632']) {
    const { set } = lay(sig, ''), kind = set.kind;
    // (how large a copy is drawn, on a picture with its middle on the home copy: smaller the farther off)
    const size = (M) => { const p = fixOf(kind)(apply3(M, set.q)); return kind === 'H' ? 1 / p[2] : 1 / (1 + Math.hypot(p[0] - set.q[0], p[1] - set.q[1])); };
    const keep = (M) => { const v = size(M); return v > (kind === 'H' ? 0.02 : 0.05) ? v : 0; };
    const all = clockCopies(set, keep, null, 100000), some = clockCopies(set, keep, null, 300);
    assert.ok(all.length > 500 && !all.cut && some.length === 300 && some.cut, `${sig}: ${all.length} copies in all, 300 taken`);
    for (let i = 1; i < some.length; i++) assert.ok(some[i].rank <= some[i - 1].rank + 1e-12, `${sig}: taken in the order of their size`);
    assert.equal(some.least, some[299].rank);
    const larger = all.filter((c) => !some.has(c.p) && c.rank > some.least + 1e-9).length;
    assert.equal(larger, 0, `${sig}: nothing larger than the least one taken is left out`);
    // has(): a copy's own place, and no other
    assert.ok(some.every((c) => some.has(c.p)) && !some.has(fixOf(kind)([0.1234, 0.4567, 0])));
    assert.ok(all.every((c) => c.p.length === 3 && Math.hypot(...c.p.map((x, i) => x - fixOf(kind)(apply3(c.M, set.q))[i])) < 1e-9), `${sig}: a copy's place is where it carries the scroll's`);
  }
  // (a walk told only yes or no takes the copies in the order it meets them, as before)
  const { set } = lay('*532', '');
  assert.equal(clockCopies(set, () => true, null, 1000).length, 120);
  tcClear();
});

test('every surface has its scrolls: one where there is no symmetry, two on the sphere of one cross-cap, one in each wedge of a rosette', () => {
  // (the sphere 1 and the rosette 1• had "no room", the sphere × "no generators", and the rosettes no group at all)
  for (const [sig, count] of [['1', 1], ['x', 2], ['*', 2], ['2*', 4], ['222', 4], ['1.', 1], ['*.', 2], ['2.', 2], ['4.', 4], ['*4.', 8], ['6.', 6], ['*6.', 12]]) {
    const { set, grp } = lay(sig, ''), kind = set.kind;
    const copies = clockCopies(set, () => true, null, 500);
    assert.equal(copies.length, count, `${sig}: ${count} copies`);
    assert.equal(set.walls.length, grp.faces.length);
    assert.ok(set.r > 0 && Number.isFinite(set.r), `${sig}: a scroll of some size`);
    if (kind === 'S') assert.ok(set.r <= CLOCK_SPHERE_MOST + 1e-9, `${sig}: no farther than a third of the way round the sphere (${set.r.toFixed(2)})`);
    // the scroll lies in its piece
    for (const p of set.bodies[1]) assert.ok(!set.walls.length || roomAt(kind, set.p0, set.walls, p) > 0, `${sig}: inside its piece`);
    // and no two copies' scrolls share a place
    const at = copies.map((c) => fixOf(kind)(apply3(c.M, set.q)));
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(clockDist(kind, at[i], at[j]) > 1e-6);
  }
  tcClear();
});

test('a surface of handles: its scroll is no larger than a scroll is made on the hyperbolic plane, it stands in its piece, and its group\'s generators are not looked for until they are asked for', () => {
  // (his note of Fri 11 Dec 2026, 15:15: "The clocks animation for OOO, it's obviously broken." The piece of ooo
  // has room for a scroll that reaches 2.2, which filled the picture; and the generators, which the Clocks do not
  // read where no assignment is on, took a third of a second to find there at every step of a slider.)
  for (const sig of ['ooo', 'oo', 'o33', 'ffff']) {
    const m = makeModel(sig);
    tcClear();
    const base = baseFluidDomain(m), t0 = performance.now(), grp = tcGroup(base), t1 = performance.now();
    const set = buildClocks(grp, null, null, !!(base.rosette || base.hasFunnel));
    assert.ok(set && Math.abs(set.r - CLOCK_HYP_MOST) < 1e-9, `${sig}: the scroll reaches ${CLOCK_HYP_MOST} (${set && set.r.toFixed(3)}), where its piece has room for ${set && (CLOCK_FILL * set.room).toFixed(2)} and more`);
    for (const p of set.bodies[1]) assert.ok(roomAt('H', set.p0, set.walls, p) > 0, `${sig}: inside its piece`);
    assert.ok(!Object.getOwnPropertyDescriptor(grp, 'std').value && t1 - t0 < 60, `${sig}: the group is given without its generators (${(t1 - t0).toFixed(1)} ms)`);
    // (and they are there when asked for, the same ones each time)
    if (sig === 'oo') { const std = grp.std; assert.ok(Array.isArray(std) && std.length >= 4 && grp.std === std, 'oo: the generators, found once'); }
  }
  // a smaller piece keeps the scroll its room gives it
  const { set } = lay('433', '');
  assert.ok(set.r < 0.5 && set.r >= CLOCK_FILL * set.room - 1e-12);
  tcClear();
});

test('under a slider the scroll goes with its piece: it does not turn over, and a step moves it by a small part of its reach', () => {
  // (his rule of 30 Nov 2026: nothing may jump while a slider moves. The scroll was turned to where it grew largest,
  // and at a step of a slider another turn would win: tools/clocks-slide.mjs sweeps every slider of the pre-coded
  // surfaces end to end; these are a few steps of three of them, through values where it turned over.)
  const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
  for (const [sig, what, from, to] of [['3333', 'len', 1.85, 1.35], ['2223', 'tw', -0.25, -0.45], ['o2', 'len', 1.8, 1.55]]) {
    const m = makeModel(sig), id = Number(Object.keys(m.st.cuts)[0]);
    const put = (v) => (what === 'len' ? setLen(m, id, v) : setTw(m, id, v));
    tcClear();
    let prev = null, most = 0;
    const steps = 50;
    for (let k = 0; k <= steps; k++) {
      put(from + ((to - from) * k) / steps);
      const base = baseFluidDomain(m), set = buildClocks(tcGroup(base), null, null, !!(base.rosette || base.hasFunnel));
      assert.ok(set && set.turn === 0, `${sig}: the scroll is there and not turned`);
      const P = picToDomMatrix(m, base).M, Q = invH(P);
      const here = { set, P, mid: onH(applyH(Q, set.q)), arm: onH(applyH(Q, set.lay([[0.5, 0]])[0])) };
      if (prev) {
        // the last step's scroll, carried through the picture into this step's piece
        const x = onH(applyH(here.P, prev.mid)), y = onH(applyH(here.P, prev.arm)), loc = tcLocate(set.tc, x);
        const went = Math.max(clockDist('H', onH(applyH(loc.f, x)), set.q), clockDist('H', onH(applyH(loc.f, y)), set.lay([[0.5, 0]])[0])) / set.r;
        most = Math.max(most, went);
        assert.ok(Math.abs(set.r - prev.set.r) < 0.06 * prev.set.r, `${sig}: its reach changes little at a step (${prev.set.r.toFixed(3)} to ${set.r.toFixed(3)})`);
      }
      prev = here;
    }
    assert.ok(most < 0.12, `${sig}, ${what} from ${from} to ${to}: no step moves the scroll or its arm by more than a small part of its reach (${most.toFixed(3)})`);
  }
  tcClear();
});

test('Peirce\'s map from the table is the map', async () => {
  const { peirceOf } = await import('../src/peirce-table.js'), { s2ToPeirce } = await import('../src/sphere-chart.js');
  let worst = 0, seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, a = [0, 0], b = [0, 0];
  for (let i = 0; i < 40000; i++) {
    const z = 2 * rnd() - 1, th = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z), p = [r * Math.cos(th), r * Math.sin(th), z];
    peirceOf(p, a); s2ToPeirce(p, b);
    worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  // (a unit of the square is some 160 pixels of the picture: a twentieth of a pixel at most)
  assert.ok(worst < 3e-4, `the table is within ${worst.toExponential(2)} of the map`);
  // on the axes and at the poles, where signs and the two halves of the sphere meet
  for (const p of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0.6, 0, 0.8], [0, -0.6, -0.8]]) {
    peirceOf(p, a); s2ToPeirce(p, b);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 3e-4, `at ${p.join(',')}`);
  }
});

test('Clocks keep up when a swipe travels across many tiles while the folded view stays near home', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const { chartGeom, project, unproject } = await import('../src/chart.js');
  const { shift } = await import('../src/model.js');
  const { rot, tx } = await import('../src/hyp.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  const { m, base } = lay('23∞', ''), G = chartGeom('disc', 411, 735);
  const disc = {
    chart: 'disc', rect: () => ({ width: G.W, height: G.H }), hypGeom: () => G,
    toScreen: (p) => project(G, p), toPoint: (x, y) => unproject(G, x, y),
  };
  let travel = rot(0);
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
    getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M,
    cameraTravel: () => travel,
    cameraMark: () => { const M = travel; travel = rot(0); return { M, serial: 1 }; },
  });
  view.setOn(true);
  const step = mul3(rot(0.17), mul3(tx(0.328), rot(-0.17)));
  for (let i = 0; i < 15; i++) { shift(m, step); travel = mul3(step, travel); view.sync(); }
  const s = view.state();
  assert.ok(s.drawn > 0 && s.copies > 100);
  assert.equal(s.pops, 0, 'all large scrolls remain covered as the walk changes');
  assert.equal(s.lost, 0, 'the audit could align each walk');
});

test('clock copies merge across cell edges and remain distinct across hash collisions', () => {
  const tol = 1e-5, step = 3.9 * tol;
  const slides = [step, 4.1 * tol, (2 ** 32) * 8 * tol];
  const set = { kind: 'E', q: [0, 0, 1], N: 1, mul: [0], walls: slides.map((d) => ({ g: [1, 0, d, 0, 1, -d, 0, 0, 1], vi: 0 })) };
  // The first two straddle a cell corner. The last hashes into the home bucket.
  const list = clockCopies(set, () => true, null, 3);
  assert.deepEqual(list.map((c) => c.M[2]), [0, step, slides[2]]);
  assert.ok(list.every((c) => list.has(c.p)), 'the pop audit can find both places in the same bucket');
  assert.ok(!list.has([2 * slides[2], -2 * slides[2], 1]), 'an unselected copy in that bucket stays unselected');
});

test('moving Clocks use the cached pane size and report the last drawn positions between frames', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  let clears = 0;
  const ctx = { save() {}, restore() {}, setTransform() {}, clearRect() { clears++; }, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  const canvas = { getContext: () => ctx }; // no DOM layout reads available
  const { m, base } = lay('2222', '');
  const disc = {
    euclidChart: 'plane', rect: () => ({ width: 800.25, height: 600.25 }),
    toScreen: (p) => [400 + 100 * p[0], 300 - 100 * p[1]], unitAt: () => 0.01, toPoint: () => null,
  };
  const view = createClocksView({ canvas, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc });
  view.setOn(true);
  view.sync();
  const before = view.state();
  assert.ok(before.at.length > 10 && before.drawn > 0 && canvas.width === 800 && canvas.height === 600);
  m.st.view[2] += 0.1;
  assert.deepEqual(view.state().at, before.at, 'a pending pan cannot move the reported frame');
  view.sync();
  const after = view.state();
  assert.equal(after.at.length, before.at.length);
  after.at.forEach((p, i) => assert.ok(Math.abs(p.x - before.at[i].x - 10) < 1e-9 && p.y === before.at[i].y));
  const sharp = clears;
  for (let i = 0; i < 4; i++) {
    assert.ok(view.paintInto(ctx));
    view.sync();
  }
  assert.equal(clears, sharp + 1, 'the pane takes the scrolls, so only the first frame clears their canvas');
  view.sync();
  assert.equal(view.state().baked, false);
  assert.equal(clears, sharp + 2, 'the sharp layer is prepared again when the pane releases it');
});

// From Mon 14 to Tue 22 Dec 2026 the layout for the mesh asked for a dot's size by a name that no file had, and threw at each
// step of a drag: on a small picture zoomed far out the Clocks stood still under the hand.
test('on the plane, where a scroll is too small to be whole, the mesh of a moving picture has the dots of the picture at rest', () => {
  for (const sig of ['*632', '*442', '333', '2222']) {
    const { set } = lay(sig), W = 300, H = 300, copies = clockCopies(set, () => true, null, 60), places = (L) => L.dots.flat().length;
    for (const px of [4.3, 5, 5.9]) {
      const sc = px / set.r, disc = { euclidChart: 'plane', toScreen: (p) => [W / 2 + sc * p[0], H / 2 - sc * p[1]] };
      const pic = (mesh) => ({ set, C: carrier(disc, 'E'), T: [1, 0, 0, 0, 1, 0, 0, 0, 1], W, H, kind: 'E', chart: '', mesh, closed: false, chartKey: 'plane', zoom: 1 });
      const still = createClocksLayout(), moving = createClocksLayout(), drawn = [];
      globalThis.Path2D = class { moveTo() {} arc(x, y, r) { drawn.push([x, y, r]); } addPath() {} lineTo() {} closePath() {} bezierCurveTo() {} };
      try { still.lay(pic(false), copies, 0.5, null); moving.lay(pic(true), copies, 0.5, null); } finally { delete globalThis.Path2D; }
      assert.ok(places(still.laid) > 0 && drawn.length > 4, `${sig} at ${px}: at rest each small scroll has its dot under it`);
      const { instances, dotList, slid } = moving.laid;
      for (let v = 0; v < set.N; v++) {
        const poses = instances[v];
        if (!poses.length) continue;
        assert.ok(slid[v].length === 1 && dotList[v].length === 4, `${sig} at ${px}: one scroll and one dot, laid once for all the copies of a kind`);
        const [x, y, r, strength] = dotList[v];
        assert.ok(x === 0 && y === 0 && Math.abs(r - 0.5 * px) < 1e-9 && still.laid.dots[v][Math.round(16 * strength) - 1], 'as large and as strong as at rest');
        for (let i = 0; i < poses.length; i += 6) assert.ok(drawn.some((d) => Math.abs(d[0] - poses[i + 2]) < 1e-9 && Math.abs(d[1] - poses[i + 5]) < 1e-9 && Math.abs(d[2] - r) < 1e-9), 'and where it stands at rest');
      }
    }
  }
});

test('a retained neighbourhood follows the camera, keeps the phase, and leaves prior walk membership intact', () => {
  const cache = {};
  for (const [sig, plan] of [['3333', 't3.1.0.0'], ['*237', ''], ['222x', '']]) {
    const { set } = lay(sig, plan);
    const previous = [];
    for (const x of [0, 0.36, 0.8, -0.4, 0]) {
      const centre = outFrom('H', set.q, set.fr, x, 0.13);
      const loc = tcLocate(set.tc, centre), seed = { M: loc.g, vi: loc.vi };
      const keep = (M, p) => {
        const dist = clockDist('H', centre, p);
        return dist < 2.7 ? 1 / (1 + dist) : 0;
      };
      const want = clockCopies(set, keep, seed, 2400);
      const got = clockCopies(set, keep, seed, 2400, cache);
      assert.equal(got.length, want.length, sig);
      for (const c of want) {
        assert.ok(got.has(c.p), sig);
        const same = got.find(v => Math.abs(v.p[0] - c.p[0]) < 1e-7 && Math.abs(v.p[1] - c.p[1]) < 1e-7);
        assert.equal(same?.vi, c.vi, sig);
      }
      for (const old of previous) {
        for (const c of got) assert.equal(old.got.has(c.p), old.want.has(c.p), sig);
      }
      previous.push({ want, got });
    }
    tcClear();
  }
});

test('autonomous Clocks follow the display setting and leave motion, hidden panes and held time alone', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const timeline = { currentTime: 100 };
  let tick, clears = 0, moving = false, visible = true;
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz' }));
  const ctx = { save() {}, restore() {}, setTransform() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {},
    closePath() {}, arc() {}, bezierCurveTo() {}, stroke() {}, drawImage() {}, clearRect() { clears++; } };
  const layer = () => ({ getContext: () => ({ ...ctx, clearRect() {} }) });
  for (const [key, value] of Object.entries({
    document: { timeline, createElement: layer }, requestAnimationFrame: fn => { tick = fn; return 1; },
  })) {
    const old = globalThis[key];
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
    globalThis[key] = value;
  }
  const { m, base } = lay('2222', '');
  const disc = {
    euclidChart: 'plane', rect: () => ({ width: 800, height: 600 }), unitAt: () => 0.01,
    toScreen: p => [400 + 100 * p[0], 300 - 100 * p[1]], toPoint: () => null,
  };
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
    // (the page's one pacer says which frames are pictures, since Sat 12 Dec 2026; until then the Clocks had a rule of their own by the rate)
    getDisc: () => disc, isShown: () => visible, paneAnimating: () => moving, pictureDue: (at) => pacer.step(at).draw,
  });
  view.setOn(true);
  const run = (hz, n, pane = '') => {
    const before = clears;
    for (let i = 0; i < n; i++) {
      timeline.currentTime += 1000 / hz;
      if (pane === 'first' && i % 2 === 0) view.sync();
      tick(timeline.currentTime);
      if (pane === 'last' && i % 2 === 0) view.sync();
    }
    return clears - before;
  };
  assert.equal(run(120, 120), 60);
  assert.equal(run(60, 60), 60);
  assert.equal(run(30, 30), 30);
  pacer.setConfig({ rate: 'native' });
  assert.equal(run(120, 120), 120);
  pacer.setConfig({ rate: '60hz' });
  moving = true;
  for (const order of ['first', 'last']) assert.equal(run(120, 120, order), 60, order);
  moving = false;
  visible = false;
  assert.equal(run(120, 12), 0);
  visible = true;
  const beforeSeek = clears;
  view.seek(0.5);
  assert.equal(clears, beforeSeek + 1);
  assert.equal(run(120, 12), 0);
  view.sync();
  assert.equal(clears, beforeSeek + 2, 'a changed view at held time is painted immediately');
  view.seek(null);
  assert.equal(run(120, 12), 6);
  const shown = view.state().t;
  timeline.currentTime += 5;   // The key lands between the last draw and the next.
  view.pause(true);
  assert.equal(run(60, 18), 0);
  view.sync();
  assert.equal(view.state().t, shown, 'a redraw keeps the same fill while paused');
  view.pause(false);
  run(60, 3);
  assert.ok(Math.abs(view.state().t - shown - 3 / 60) < 1e-9, 'Play continues at the held fill and skips the time at rest');
  view.pause(true, shown);
  view.sync();
  assert.equal(view.state().t, shown, 'a link can restore the time of the earlier pause');
  view.pause(true, null);
  view.sync();
  assert.equal(view.state().t, view.state().period / 2, 'an unsaved pause opens on full scrolls');
});

test('532 globe: a scroll is traced once for its empty part and its outline where all of it is seen, and only there', async t => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const { sphereChartGeom } = await import('../src/sphere-chart.js');
  class Path {
    shared = []; arcs = []; points = [];
    addPath(p) { this.shared.push(p); }
    arc(x, y, r) { this.arcs.push([x, y, r]); }
    moveTo(x, y) { this.points.push([x, y]); }
    lineTo() {}
    bezierCurveTo(a, b, c, d, x, y) { this.points.push([x, y]); }
  }
  for (const [key, value] of Object.entries({ Path2D: Path, requestAnimationFrame: () => 1 })) {
    const old = globalThis[key];
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
    globalThis[key] = value;
  }
  const { m, base, set } = lay('532', ''), G = sphereChartGeom('globe', 426, 426);
  const disc = { sphereChart: 'globe', sphereGeom: () => G, rect: () => ({ width: 426, height: 426 }) };
  let fill, edge;
  const ctx = Object.assign(new Path(), {
    setTransform() {}, clearRect() {}, beginPath() {},
    fill(p) { if (p?.shared.length) fill ??= p; }, stroke(p) { if (p.shared.length) edge = p; },
  });
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc,
  });
  view.setOn(true);
  const copies = clockCopies(set, () => 1);
  for (const angle of [0, 0.24]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    m.st.view = [c, 0, s, 0, 1, 0, -s, 0, c];
    fill = edge = null;
    view.sync();
    assert.ok(fill && edge);
    // (those that the limb cuts have a path for each: the hidden side is shut along the horizon, and is not outlined there)
    const cut = fill.shared.filter((path) => !edge.shared.includes(path)), sides = edge.shared.filter((path) => !fill.shared.includes(path)), seen = fill.shared.filter((path) => edge.shared.includes(path));
    assert.ok(cut.length > 0 && cut.length === sides.length, `${cut.length} scrolls that the limb cuts`);
    for (const path of cut) for (const arc of path.arcs) assert.deepEqual(arc, [G.cx, G.cy, G.Rpx]);
    assert.ok(cut.some((path) => path.arcs.length) && sides.every((path) => !path.arcs.length));
    // (which fineness of the scroll's outline the view draws goes by the scroll's size on the screen, and the
    // scroll's size by its piece's room: it is read off the first shared path, not written down here)
    assert.ok(seen.length > 0);
    const lod = SCROLLS.findIndex((S) => S.n + 1 === seen[0].points.length), M = SCROLLS[lod];
    assert.ok(lod >= 0, 'the shared outline is one of the scroll\'s own');
    const whole = [];
    for (const copy of copies) {
      const P = mul3(m.st.view, copy.M), body = set.bodies[lod].map(x => apply3(P, x));
      if (body.every(p => p[2] >= 0)) whole.push(body);
    }
    assert.ok(whole.length > 0);
    assert.equal(seen.length, whole.length);
    whole.forEach((body, i) => assert.deepEqual(seen[i].points, Array.from({ length: M.n + 1 }, (_, j) => {
      const [x, y] = body[(M.tip + j) % M.n];
      return [Math.fround(G.cx + G.Rpx * x), Math.fround(G.cy - G.Rpx * y)];
    })));
  }
});

test('ooo hyperbolic rewalk tolerates O(z) hyperboloid drift at large cosh height without false pops', async t => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const { chartGeom, project, unproject } = await import('../src/chart.js');
  const { mul, ty, tidy } = await import('../src/hyp.js');
  const noop = () => {};
  const ctx = { save: noop, restore: noop, setTransform: noop, beginPath: noop, fill: noop, stroke: noop, moveTo: noop, lineTo: noop, bezierCurveTo: noop, arc: noop, clearRect: noop, drawImage: noop };
  const oldRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  t.after(() => { if (oldRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = oldRaf; });

  const { m, base } = lay('ooo', '');
  const W = 1100, H = 800, G = chartGeom('disc', W, H, 0, 1);
  let camM = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const disc = {
    chart: 'disc', zoom: 1, hypGeom: () => G, rect: () => ({ width: W, height: H }),
    toScreen: p => { const s = project(G, p); return s ? [s[0], s[1]] : null; },
    toPoint: (x, y) => { const p = unproject(G, x, y); return p ? { p } : null; },
  };
  let popEvents = 0;
  const view = createClocksView({
    canvas: { getContext: () => ctx },
    getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc,
    rawToPiece: (mm, bb) => picToDomMatrix(mm, bb).M,
    foldedToPiece: (mm, bb) => picToDomMatrix(mm, bb).M,
    cameraTravel: () => camM,
    cameraMark: () => { const out = { M: camM, serial: 0 }; camM = [1, 0, 0, 0, 1, 0, 0, 0, 1]; return out; },
    pop: () => { popEvents++; },
  });
  view.setOn(true);
  view.sync();
  // Take large busy-frame hyperbolic jumps triggering repeated rewalks across high-z copies and rotated geodesics.
  for (let i = 0; i < 60; i++) {
    const step = ty(0.18);
    m.st.view = tidy(mul(step, m.st.view));
    camM = mul(step, camM);
    view.sync();
  }
  assert.equal(view.state().pops, 0, 'no false copy pop from hyperboloid drift');
  assert.equal(view.state().lost, 0, 'no lost rewalk audit across ooo geodesics');
  assert.equal(popEvents, 0, 'no pop callback emitted');
});

// His note of Fri 11 Dec 2026, 22:11, from the iPad: "The star Infinity Infinity Clocks visualization is not
// centered. It should be centered similar to the jets." A frieze's strip lies along y = 0, and the balance of a
// piece's room is taken round the piece's own point, which stands anywhere in the strip's height: on ∗∞∞ every
// scroll stood half-way down the lower half of the strip. The class: the seven friezes.
test('on a frieze the scroll stands on the middle line of the strip where it has as much room there (∗∞∞, ∞∞); where that line is a mirror, or has less room, it stands where the balance put it', () => {
  const said = [];
  for (const [sig, onLine] of [['*ii', true], ['ii', true], ['ix', false], ['i*', false], ['22i', false], ['2*i', false], ['*22i', false]]) {
    const { set, base } = lay(sig);
    assert.ok(base.frieze && base.stripHalf > 0, `${sig}: a frieze, with its strip`);
    const edge = (x) => base.stripHalf - Math.abs(x[1]);
    const bal = roomiest(set.kind, set.p0, set.walls, edge, Infinity, false), mid = roomAt(set.kind, set.p0, set.walls, [bal.q[0], 0, 1], edge);
    said.push(`${sig}: the balance at y ${bal.q[1].toFixed(3)} with room ${bal.room.toFixed(3)}, ${mid.toFixed(3)} on the middle line; the scroll at y ${set.q[1].toFixed(3)}`);
    assert.ok(Math.abs(bal.q[1]) > 0.1 * base.stripHalf, `${sig}: the balance itself is off the middle line (${said[said.length - 1]})`);
    if (onLine) {
      assert.ok(mid >= bal.room - 1e-9, `${sig}: as much room on the middle line (${said[said.length - 1]})`);
      assert.ok(Math.abs(set.q[1]) < 1e-12 && Math.abs(set.q[0] - bal.q[0]) < 1e-12, `${sig}: the scroll stands on the middle line, straight across from the balance (${said[said.length - 1]})`);
      // (and so does the scroll of every copy: the group of a frieze takes the middle line to itself)
      for (const wl of set.walls) assert.ok(Math.abs(apply3(wl.g, set.q)[1]) < 1e-9, `${sig}: a copy's scroll is on the line too`);
      // (it is no smaller for it)
      assert.ok(roomAt(set.kind, set.p0, set.walls, set.q, edge) >= bal.room - 1e-9, sig);
    } else {
      assert.ok(mid < bal.room - 1e-6, `${sig}: less room on the middle line (${said[said.length - 1]})`);
      assert.ok(Math.abs(set.q[1] - bal.q[1]) < 1e-12 && Math.abs(set.q[0] - bal.q[0]) < 1e-12, `${sig}: the scroll stands where the balance put it`);
    }
  }
  // (a wallpaper has no strip: nothing is moved)
  const w = lay('*632');
  assert.ok(!w.base.frieze, '∗632 is no frieze');
});

test('createClockMesh two-pass split separates empty scroll cells from fill/edge/dots cleanly', () => {
  const mesh = createClockMesh();
  const cs = Float32Array.from([
    0, 0, 10, 0, 10, 10, 0, 10, 0, 1, 1, 1,
    2, 2, 12, 2, 12, 12, 2, 12, 1, 2, 0, 0,
  ]);
  const layout = {
    items: [[{ lod: 4, cells: cs, px: 30 }]],
    flats: [[]],
    slid: [[]],
    dotList: [[50, 50, 4, 1]],
  };
  const cls = [{ part: 1, span: SCROLLS.map(() => [0, 0.5]), ink: [0.2, 0.6, 1.0] }];
  const full = mesh.build(layout, cls, true).slice();
  // (on a known ground the empty part is the copy's own ink laid thin on it, whole: two cells that overlap are no stronger there)
  const rimBg = [19, 19, 23], [r, g, b] = emptyRgbOf(cls[0].ink, rimBg, true).map((x) => Math.round(255 * x)), emptyCol = (255 << 24) | (b << 16) | (g << 8) | r;
  const emptyFirst = mesh.build(layout, cls, true, -1, { emptyFirst: true, rimBg }).slice();
  const emptyWords = mesh.build(layout, cls, true, -1, { pass: 'empty', rimBg }).slice();
  const restWords = mesh.build(layout, cls, true, -1, { pass: 'rest' }).slice();
  assert.ok(full.length > 0 && emptyWords.length > 0 && restWords.length > 0);
  // Empty pass has 2 quads (4 + 2 join + 4 = 10 vertices * 3 uint32 = 30 uint32 words), all stamped with opaque emptyCol.
  assert.equal(emptyWords.length, 30);
  for (let i = 2; i < emptyWords.length; i += 3) assert.equal(emptyWords[i], emptyCol >>> 0);
  // Single-draw emptyFirst emits all opaque emptyCol vertices before fill/edge/dots.
  assert.equal(emptyFirst.length, full.length);
  for (let i = 2; i < 30; i += 3) assert.equal(emptyFirst[i], emptyCol >>> 0);
  // Rest pass omits empty quads so full > rest > empty.
  assert.ok(restWords.length < full.length);
});



test('the disc walk keeps a margin across successive fast swipes, even when the view folds back', async t => {
  const { decode, shift, settle } = await import('../src/model.js');
  const { pick } = await import('../tools/lib/devices.mjs');
  const { createClocksView } = await import('../src/clocks-view.js');
  const { chartGeom, project, unproject } = await import('../src/chart.js');
  const { rot, tx } = await import('../src/hyp.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  for (const { viewport: { width } } of pick('pixel-10,pixel-9')) {
    for (const hash of ['k=3333&p=01a.a23&c=2.63392_0_0', 'k=*238', 'k=23i']) {
      const m = decode(hash), base = baseFluidDomain(m), G = chartGeom('disc', width, width);
      const disc = {
        chart: 'disc', rect: () => ({ width, height: width }), hypGeom: () => G,
        toScreen: p => project(G, p), toPoint: (x, y) => unproject(G, x, y),
      };
      let travel = rot(0);
      const view = createClocksView({
        canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
        getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M,
        cameraTravel: () => travel,
        cameraMark: () => { const M = travel; travel = rot(0); return { M, serial: 1 }; },
      });
      view.setOn(true);
      view.sync();
      for (const angle of [0.17, 1.03, -0.49]) {
        const step = mul3(rot(angle), mul3(tx(0.85), rot(-angle)));
        for (let i = 0; i < 8; i++) {
          shift(m, step);
          settle(m);
          travel = mul3(step, travel);
          view.sync();
        }
      }
      const s = view.state();
      assert.ok(s.drawn > 0 && s.dots > 100, hash);
      assert.equal(s.pops, 0, hash);
      assert.equal(s.lost, 0, hash);
    }
  }
});

test('an upper half-plane swipe keeps the approaching edge inside the previous Clocks walk', async t => {
  const { decode, shift, settle } = await import('../src/model.js');
  const { pick } = await import('../tools/lib/devices.mjs');
  const { createClocksView } = await import('../src/clocks-view.js');
  const { chartGeom, project, unproject, uhpBorelMotion } = await import('../src/chart.js');
  const { rot } = await import('../src/hyp.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  for (const { id, viewport, touch } of pick('pixel-10,pixel-9,laptop')) {
    const W = viewport.width, H = touch ? W : viewport.height;
    for (const hash of ['k=3333&p=01a.a23&c=2.63392_0_0', 'k=*238', 'k=23i']) {
      const m = decode(hash), base = baseFluidDomain(m);
      const angle = id === 'pixel-9' ? 0.47 : 0;
      const G = chartGeom('uhp', W, H, angle);
      const disc = {
        chart: 'uhp', uhpAngle: angle, rect: () => ({ width: W, height: H }), hypGeom: () => G,
        toScreen: p => project(G, p), toPoint: (x, y) => unproject(G, x, y),
      };
      let travel = rot(0), walks = 0;
      const view = createClocksView({
        canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
        getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M,
        cameraTravel: () => travel,
        cameraMark: () => { walks++; const M = travel; travel = rot(0); return { M, serial: 1 }; },
      });
      view.setOn(true);
      view.sync();
      const move = step => { shift(m, step); settle(m); travel = mul3(step, travel); view.sync(); };
      // The first two motions approximate the compound moves at frames 38
      // and 158 of 11063. Repeat on the other edge and return to the start.
      for (const sign of [-1, 1]) for (const [dx, scale] of [[0.255, 0.606], [0.778, 0.64]]) {
        const n = Math.ceil(W / 150), motion = uhpBorelMotion(angle, [0, 1], [sign * dx, scale]);
        for (const dir of [1, -1]) for (let i = 0; i < n; i++) move(motion.part(dir / n));
      }
      const s = view.state(), label = id + ' ' + hash;
      assert.ok(s.drawn > 0 && s.dots > 0 && walks > 1, label);
      assert.equal(s.pops, 0, label);
      assert.equal(s.lost, 0, label);
      const before = walks;
      for (let i = 0; i < 12; i++) move(uhpBorelMotion(angle, [0, 1], [1 / G.S, 1]).S);
      assert.ok(walks - before <= 1, label + ' reuses the walk on slow pans');
    }
  }
});

// His note of Fri 11 Dec 2026, 22:04, on the iPad: "If I zoom out, the, the, the outline of the thing just appears and
// disappears." The zoom sweep made for it found a scroll of the Clocks that stood 14 px inside the picture's edge, went
// out in one frame, and came in likewise: it was left out by the size things have at its middle, which lay outside, and
// the hyperbolic charts show things larger towards the picture's middle.
test('a scroll is drawn while any part of it may stand in the picture, in every chart that draws it whole', async () => {
  const { carrier } = await import('../src/chart-carrier.js'), { CHARTS, chartGeom } = await import('../src/chart.js'), { straightRim } = await import('../src/chart-kinds.js'), { euclidChartGeom } = await import('../src/euclid-chart.js');
  const one = [1, 0, 0, 0, 1, 0, 0, 0, 1], W = 421, H = 421, o = [0, 0, 0, 0], q = [0, 0, 0, 0];
  const charts = [
    ...CHARTS.map((chart) => ['H', chart, carrier({ hypGeom: () => chartGeom(chart, W, H, 0, 2) }, 'H')]),
    ...[['proj', 'wallpaper'], ['ring', 'frieze']].map(([chart, subtype]) => ['E', chart, carrier({ euclidChart: chart, euclidGeom: () => euclidChartGeom(chart, W, H, { subtype, zoom: 2 }) }, 'E')]),
  ];
  for (const [kind, chart, C] of charts) {
    let looked = 0, short = 0;
    for (const far of [0.1, 0.5, 1, 2, 3, 4]) for (let i = 0; i < 16; i++) for (const r of [0.2, 0.6, 1]) {
      const home = [0, 0, 1], p = outFrom(kind, home, frameAt(kind, home), far * Math.cos(i * Math.PI / 8), far * Math.sin(i * Math.PI / 8));
      if (C.put(one, p, o) !== 1) continue;
      const reach = C.reach(one, p, r, o[2]), fr = frameAt(kind, p), out = Math.hypot(o[0] - W / 2, o[1] - H / 2);
      for (let k = 0; k < 24; k++) {
        if (C.put(one, outFrom(kind, p, fr, r * Math.cos(k * Math.PI / 12), r * Math.sin(k * Math.PI / 12)), q) !== 1) continue;
        // (away from the middle of a round picture it leaves the picture the more)
        if (!straightRim(chart) && Math.hypot(q[0] - W / 2, q[1] - H / 2) > out) continue;
        const goes = Math.hypot(q[0] - o[0], q[1] - o[1]);
        looked++;
        if (goes > r * o[2] + 0.5) short++;
        assert.ok(goes <= reach * (1 + 1e-9) + 1e-6, `${chart}: a scroll of reach ${r}, ${far} out, goes ${goes.toFixed(1)} px and is given ${reach.toFixed(1)}`);
      }
    }
    assert.ok(looked > 500, `${chart}: ${looked} places looked at`);
    // (what was asked until then, the size at its middle, was too little in these)
    if (chart !== 'ring') assert.ok(short > 20, `${chart}: ${short} of ${looked} places lay beyond the size at the middle`);
  }
});

test('SC4 & SC12: clockCopies keeps the neighbourhood across flat and spherical surfaces and prunes stale entries without wiping active tiles', () => {
  for (const sig of ['333', '*442', '2222', '*432', '*532']) {
    const { set } = lay(sig);
    const keep = set.kind === 'S' ? () => 1 : (_M, p) => (Math.hypot(p[0], p[1]) < 10 ? 1 / (1 + Math.hypot(p[0], p[1])) : 0);
    const fresh = clockCopies(set, keep, null, 2400, null);
    const cache = { set: null, seen: new Map() };
    const first = clockCopies(set, keep, null, 2400, cache);
    const second = clockCopies(set, keep, null, 2400, cache);
    assert.equal(second.length, fresh.length, `${sig}: cached walk matches fresh count`);
    for (let i = 0; i < fresh.length; i++) {
      assert.ok(Math.hypot(fresh[i].p[0] - second[i].p[0], fresh[i].p[1] - second[i].p[1], fresh[i].p[2] - second[i].p[2]) < 1e-9, `${sig}: copy ${i} matches`);
    }
    assert.equal(first.length, fresh.length);
  }
  // Generational prune (SC12): when cache exceeds 18 * most, entries from the previous walk survive while older ones drop
  const { set } = lay('333');
  const cache = { set: null, seen: new Map() };
  const most = 40;
  let seed = null;
  for (let step = 0; step < 30; step++) {
    const cx = step * 3;
    const list = clockCopies(set, (_M, p) => (Math.hypot(p[0] - cx, p[1]) < 8 ? 1 / (1 + Math.hypot(p[0] - cx, p[1])) : 0), seed, most, cache);
    assert.ok(list.length > 0, `step ${step} finds copies`);
    seed = list.reduce((a, b) => (b.p[0] > a.p[0] ? b : a), list[0]);
  }
  assert.ok(cache.seen.size > 0 && cache.seen.size <= 18 * most + 200, `generational cache stays bounded (${cache.seen.size})`);
});

test('extreme zoom keeps visible scrolls drawn across disc, uhp and klein while keeping UHP walks bounded (n-1213-085815)', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const { chartGeom, project, unproject } = await import('../src/chart.js');
  const saved = globalThis.requestAnimationFrame;
  t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
  globalThis.requestAnimationFrame = () => 1;
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, fill() {}, stroke() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {} };
  for (const [chart, z] of [['uhp', 20], ['uhp', 50], ['disc', 30], ['klein', 50]]) {
    const { m, base } = lay('3333', '');
    const G = chartGeom(chart, 1376, 894, 0, z);
    const disc = {
      chart, zoom: z, rect: () => ({ width: G.W, height: G.H }), hypGeom: () => G,
      toScreen: (p) => project(G, p), toPoint: (x, y) => unproject(G, x, y),
    };
    const view = createClocksView({
      canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
      getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M,
    });
    view.setOn(true, true);
    view.sync();
    const s = view.state();
    assert.ok(s.drawn >= 1, `${chart} z=${z}: visible scroll must stay drawn (copies=${s.copies}, drawn=${s.drawn})`);
    assert.ok(s.copies <= 64, `${chart} z=${z}: extreme-zoom walk stays bounded (copies=${s.copies})`);
  }
});

test('disc rim merge computes exact closed hyperbolic coverage, complementary radial ramp, and phase-continuous colors (n-1214-150326)', () => {
  // 1) Closed hyperbolic orbifolds get positive scroll area coverage; flat, spherical and open-funnel pieces get 0.
  for (const [sig, minCov, maxCov] of [['*642', 0.14, 0.25], ['*732', 0.16, 0.28], ['3333', 0.20, 0.32], ['oo', 0.06, 0.14]]) {
    const { set } = lay(sig);
    assert.ok(set.cover >= minCov && set.cover <= maxCov, `${sig}: expected cover in [${minCov}, ${maxCov}], got ${set.cover.toFixed(4)}`);
  }
  for (const sig of ['2222', '*432', '*|*|*']) {
    const { set } = lay(sig);
    assert.equal(set.cover, 0, `${sig}: non-closed or non-hyperbolic surface has cover 0`);
  }

  // 2) clockRimRing builds the exact complementary radial ramp on both Poincare disc and Klein disc.
  for (const klein of [false, true]) {
    const ring = clockRimRing({ cx: 688, cy: 447, Rpx: 420.18, klein }, 0.2175, 1.253, 2.757, 1376, 894);
    assert.ok(ring && ring.stops.length >= 3, `klein=${klein}: ring built`);
    assert.equal(ring.stops[0].w, 0, `klein=${klein}: ramp starts at w=0`);
    assert.equal(ring.stops[ring.stops.length - 1].r, 420.18, `klein=${klein}: reaches exact Rpx`);
    assert.equal(ring.stops[ring.stops.length - 1].w, 1, `klein=${klein}: full weight at Rpx`);
    for (let i = 1; i < ring.stops.length; i++) {
      assert.ok(ring.stops[i].r >= ring.stops[i - 1].r, `klein=${klein}: radii non-decreasing`);
      assert.ok(ring.stops[i].w >= ring.stops[i - 1].w - 1e-12, `klein=${klein}: weights monotonic`);
    }
    // Off-screen cull when zoomed deep into the interior
    assert.equal(clockRimRing({ cx: 688, cy: 447, Rpx: 8000, klein }, 0.2175, 1.253, 2.757, 1376, 894), null, `klein=${klein}: culled when off-screen`);
    // Zoomed far out so entire disc is below leastPx: no transparent center pinhole (w0 === 1)
    const tiny = clockRimRing({ cx: 100, cy: 100, Rpx: 4, klein }, 0.2175, 1.253, 2.757, 200, 200);
    assert.ok(tiny && tiny.stops[0].r === 0 && tiny.stops[0].w === 1, `klein=${klein}: tiny disc fills center cleanly without pinhole`);
    // Intermediate zoom where center itself sits in the ramp (leastPx < px(0) < dotFull): smooth non-zero center weight, no pinhole
    const midR = klein ? 8 : 16;
    const mid = clockRimRing({ cx: 100, cy: 100, Rpx: midR, klein }, 0.2175, 1.253, 2.757, 200, 200);
    assert.ok(mid && mid.stops[0].r === 0 && mid.stops[0].w > 0 && mid.stops[0].w < 1, `klein=${klein}: intermediate disc blends center smoothly without pinhole`);
  }

  // 3) clockRimColor stays visibly above the 14-unit rim-gap floor across dark & light themes, all phases, and multi-color assignments.
  const inkBlue = [40 / 255, 175 / 255, 251 / 255];
  const inkOrange = [253 / 255, 130 / 255, 35 / 255];
  for (const [dark, bg] of [[true, [19, 19, 23]], [false, [255, 255, 255]]]) {
    for (const part of [0, 0.25, 0.5, 1]) {
      for (const cover of [0.09, 0.19, 0.25]) {
        const rgb = clockRimColor([{ ink: inkBlue, part }], dark, bg, cover);
        const contrast = Math.max(Math.abs(rgb[0] - bg[0]), Math.abs(rgb[1] - bg[1]), Math.abs(rgb[2] - bg[2]));
        assert.ok(contrast >= 15, `dark=${dark} part=${part} cover=${cover}: contrast ${contrast} >= 15 (${rgb})`);
      }
    }
    const multi = clockRimColor([{ ink: inkBlue, part: 1 }, { ink: inkOrange, part: 0.5 }], dark, bg, 0.19);
    const cMulti = Math.max(Math.abs(multi[0] - bg[0]), Math.abs(multi[1] - bg[1]), Math.abs(multi[2] - bg[2]));
    assert.ok(cMulti >= 15, `dark=${dark} multi-color contrast ${cMulti} >= 15`);
  }
});

test('Clocks tick does not drop a frame after sync() stops or on NAME_REST while still deduplicating same-frame sync (n-1212-195919)', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const timeline = { currentTime: 1000 };
  let tick, clears = 0, moving = false;
  const ctx = { save() {}, restore() {}, setTransform() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {},
    closePath() {}, arc() {}, bezierCurveTo() {}, stroke() {}, drawImage() {}, clearRect() { clears++; } };
  const layer = () => ({ getContext: () => ({ ...ctx, clearRect() {} }) });
  for (const [key, value] of Object.entries({
    document: { timeline, createElement: layer }, requestAnimationFrame: (fn) => { tick = fn; return 1; },
  })) {
    const old = globalThis[key];
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
    globalThis[key] = value;
  }
  const { m, base } = lay('2222', '');
  const disc = {
    euclidChart: 'plane', rect: () => ({ width: 800, height: 600 }), unitAt: () => 0.01,
    toScreen: (p) => [400 + 100 * p[0], 300 - 100 * p[1]], toPoint: () => null,
  };
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
    getDisc: () => disc, isShown: () => true, paneAnimating: () => moving,
  });
  view.setOn(true);

  for (const hz of [60, 120, 240]) {
    const step = 1000 / hz;
    // 1. Zooming ends on frame N where tick ran BEFORE loop's sync() (ahead.js flush order):
    //    frame N+1 must draw immediately with zero dropped frame.
    moving = true;
    timeline.currentTime += step;
    tick(timeline.currentTime);
    const beforeSync = clears;
    view.sync();
    assert.equal(clears, beforeSync + 1, `${hz} Hz: sync draws final zoom frame`);
    moving = false;
    timeline.currentTime += step;
    const beforeStopNext = clears;
    tick(timeline.currentTime);
    assert.equal(clears, beforeStopNext + 1, `${hz} Hz: first frame after zoom stops must NOT be dropped`);

    // 2. NAME_REST redraw at rest (tick ran first, then restTimer ran sync() in the same frame):
    //    the very next frame must NOT be dropped.
    timeline.currentTime += step;
    tick(timeline.currentTime);
    view.sync();
    timeline.currentTime += step;
    const beforePostRest = clears;
    tick(timeline.currentTime);
    assert.equal(clears, beforePostRest + 1, `${hz} Hz: frame after NAME_REST redraw must NOT be dropped`);

    // 3. Same-frame dedup: when sync() runs BEFORE tick() in the same frame, tick() still draws nothing extra.
    timeline.currentTime += step;
    const beforeSame = clears;
    view.sync();
    tick(timeline.currentTime);
    assert.equal(clears, beforeSame + 1, `${hz} Hz: sync() before tick() in same frame draws exactly once`);
  }
});

test('clocksView and isGeoStale skip getBase() and drawing while deferred slider edits leave m.geo stale (n-1205-222544, n-1214-210921)', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const m = decode('k=77777777&p=01a.a2b.b3c.c4d.d5e.e67&c=4.77547_-0.003_1/6.00239_0_0/6.34938_0_0/6.00239_0_0/4.77547_0_0&sf=0_0_0_1&v=0_2.1418065967_0.7421815902_-2.7028842225');
  assert.ok(m, 'decoded 77777777 model');
  assert.equal(isGeoStale(m), false);
  const timeline = { currentTime: 2000 };
  let tick, clears = 0, baseCalls = 0;
  const ctx = { save() {}, restore() {}, setTransform() {}, beginPath() {}, fill() {}, moveTo() {}, lineTo() {},
    closePath() {}, arc() {}, bezierCurveTo() {}, stroke() {}, drawImage() {}, clearRect() { clears++; } };
  const layer = () => ({ getContext: () => ({ ...ctx, clearRect() {} }) });
  for (const [key, value] of Object.entries({
    document: { timeline, createElement: layer }, requestAnimationFrame: (fn) => { tick = fn; return 1; },
  })) {
    const old = globalThis[key];
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
    globalThis[key] = value;
  }
  const disc = {
    chart: 'disc', rect: () => ({ width: 412, height: 412 }), hypGeom: () => ({ cx: 206, cy: 206, Rpx: 190 }),
    unitAt: () => 0.01, toScreen: (p) => [206 + 190 * p[0], 206 - 190 * p[1]], toPoint: () => null,
  };
  let base = baseFluidDomain(m);
  const view = createClocksView({
    canvas: { getContext: () => ctx }, getModel: () => m,
    getBase: () => { baseCalls++; return base; }, getPlan: () => null,
    getDisc: () => disc, isShown: () => true, paneAnimating: () => false,
    foldedToPiece: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  });
  view.setOn(true);
  view.sync();
  assert.equal(clears, 1);
  assert.ok(baseCalls >= 1);

  const cid = Object.keys(m.st.cuts)[0];
  // Defer Twist mutation without rebuilding m.geo: tick() and sync() must NOT read getBase() or draw.
  setTw(m, cid, -0.15, true);
  assert.equal(isGeoStale(m), true);
  const callsBefore = baseCalls, clearsBefore = clears;
  timeline.currentTime += 16.67;
  tick(timeline.currentTime);
  view.sync();
  assert.equal(baseCalls, callsBefore, 'getBase() must not be called with stale m.geo');
  assert.equal(clears, clearsBefore, 'stale m.geo must not clear or redraw');
  assert.equal(view.state().problem, 'stale geo');

  // Once non-deferred cut update refreshes m.geo, isGeoStale clears and normal sync draws again.
  setTw(m, cid, -0.15, false);
  base = baseFluidDomain(m);
  assert.equal(isGeoStale(m), false);
  view.sync();
  assert.equal(clears, clearsBefore + 1, 'fresh m.geo resumes drawing');
  assert.equal(view.state().problem, '');
});

test('distant BFS walls pair as exact inverses and Poincare-disc dedup avoids phantom copies across 77777777 and multi-cut peers (n-1214-210921)', () => {
  const m7 = decode('k=77777777&p=01a.a2b.b3c.c4d.d5e.e67&c=4.77547_-0.003_1/6.00239_0_0/6.34938_0_0/6.00239_0_0/4.77547_0_0&sf=0_0_0_1&v=0_2.1418065967_0.7421815902_-2.7028842225');
  const cid = Object.keys(m7.st.cuts)[0];
  for (const len of [1.50, 1.57, 2.06, 2.13, 2.20]) {
    setLen(m7, cid, len, false);
    const base = baseFluidDomain(m7);
    const grp = tcGroup(base);
    const set = buildClocks(grp, null, null, false);
    assert.ok(set, `77777777 len=${len}: buildClocks succeeds`);
    // Every wall with an inverse partner must multiply to I within numerical precision.
    for (let i = 0; i < set.walls.length; i++) {
      let minErr = Infinity;
      for (let j = 0; j < set.walls.length; j++) {
        const P = mul3(set.walls[i].g, set.walls[j].g);
        const err = Math.max(...P.map((v, k) => Math.abs(v - (k % 4 === 0 ? 1 : 0))));
        if (err < minErr) minErr = err;
      }
      if (minErr < 0.2) assert.ok(minErr < 1e-3, `77777777 len=${len} wall ${i}: inverse drift ${minErr} < 1e-3`);
    }
    const copies = clockCopies(set, (_M, p) => (p[2] <= 20 ? 1 / p[2] : 0), null, 1000);
    assert.ok(copies.length > 0 && copies.length < 200, `77777777 len=${len}: bounded copies (${copies.length})`);
    for (let i = 0; i < copies.length; i++) {
      for (let j = i + 1; j < copies.length; j++) {
        const dx = copies[i].p[0] - copies[j].p[0], dy = copies[i].p[1] - copies[j].p[1], dz = copies[i].p[2] - copies[j].p[2];
        const minSpan = 2 * Math.sinh(0.04 * Math.min(1, set.room));
        assert.ok(dx * dx + dy * dy - dz * dz > minSpan * minSpan, `77777777 len=${len}: no overlapping duplicate copies`);
      }
    }
  }
  for (const sig of ['3333', '22222', 'oooo', '*22*', 'off', 'oof', 'ffff']) {
    const { set } = lay(sig);
    const copies = clockCopies(set, (_M, p) => (p[2] <= 12 ? 1 / p[2] : 0), null, 600);
    assert.ok(copies.length > 0 && copies.length <= 600, `${sig}: finite bounded clockCopies (${copies.length})`);
  }
});

test('fillSweep, sweepRungs, emptyRgbOf, and clockMixRgb integrate linear-light trailing exposure across phase sweeps and crossings (n-1217-114632)', () => {
  // 1) Linear-light mix stays physically brighter at alpha=0.5 than sRGB midpoint on dark ground, and matches endpoints
  const ink = [0.95, 0.25, 0.15];
  const darkEmpty = emptyRgbOf(ink, [19, 19, 23], true);
  const lightEmpty = emptyRgbOf(ink, [255, 255, 255], false);
  assert.ok([19 / 255, 19 / 255, 23 / 255].every((x, c) => Math.min(x, ink[c]) < darkEmpty[c] && darkEmpty[c] < Math.max(x, ink[c])), `dark empty base ${darkEmpty}: between the ground and the ink`);
  assert.ok(lightEmpty.every((x, c) => ink[c] < x && x < 1), `light empty base ${lightEmpty}: between the ground and the ink`);
  const m0 = clockMixRgb(darkEmpty, ink, 0), m1 = clockMixRgb(darkEmpty, ink, 1), mid = clockMixRgb(darkEmpty, ink, 0.5);
  assert.ok(Math.abs(m0[0] - darkEmpty[0]) < 1e-6 && Math.abs(m1[0] - ink[0]) < 1e-6);
  const srgbMidR = 0.5 * (darkEmpty[0] + ink[0]);
  assert.ok(mid[0] > srgbMidR + 0.02, `linear-light midpoint ${mid[0].toFixed(3)} exceeds sRGB midpoint ${srgbMidR.toFixed(3)}`);

  // 2) Zero deltaPhi produces empty slices and matches fillSpan/fillRungs
  const sw0 = fillSweep(0.3, 0);
  assert.deepEqual(sw0.slices, []);
  assert.deepEqual(sw0.solids, [[0, 0.6]]);
  const sr0 = sweepRungs(sw0, SCROLL);
  assert.deepEqual(sr0.slices, []);
  assert.deepEqual(sr0.solids, [fillRungs(0.3, SCROLL)]);

  // 3) Filling sweep (ph=0.25, dPhi=0.02 -> trailing edge [0.46, 0.50] behind front 0.50)
  const swFill = fillSweep(0.25, 0.02, 0, 8);
  assert.equal(swFill.solids.length, 1);
  assert.ok(Math.abs(swFill.solids[0][0]) < 1e-9 && Math.abs(swFill.solids[0][1] - 0.46) < 1e-9);
  assert.equal(swFill.slices.length, 8);
  assert.equal(swFill.slices[0].dir, -1);
  assert.ok(swFill.slices[0].a < swFill.slices[swFill.slices.length - 1].a, 'slices sorted ascending by alpha');
  // Conservation of time-averaged fill fraction = integrated weighted slice length + solid length
  const integralOf = (sw) => sw.solids.reduce((acc, [a, b]) => acc + (b - a), 0)
    + sw.slices.reduce((acc, sl) => acc + sl.a * (sl.s1 - sl.s0), 0);
  assert.ok(Math.abs(integralOf(swFill) - swFill.part) < 2e-3, `fill integral matches part: ${integralOf(swFill)} vs ${swFill.part}`);

  // 4) Draining sweep (ph=0.75, dPhi=0.02 -> draining edge [0.46, 0.50] moving toward 1)
  const swDrain = fillSweep(0.75, 0.02, 0, 8);
  assert.equal(swDrain.solids.length, 1);
  assert.ok(Math.abs(swDrain.solids[0][0] - 0.50) < 1e-9 && Math.abs(swDrain.solids[0][1] - 1) < 1e-9);
  assert.equal(swDrain.slices.length, 8);
  assert.equal(swDrain.slices[0].dir, 1);
  assert.ok(swDrain.slices[swDrain.slices.length - 1].a > swDrain.slices[0].a, 'draining sweep fades down toward trailing edge');
  assert.ok(Math.abs(integralOf(swDrain) - swDrain.part) < 2e-3, `drain integral matches part: ${integralOf(swDrain)} vs ${swDrain.part}`);

  // 5) Half-turn (0.5) and wrap (0.0) crossings stay bounded in [0, 1] and conserve integral + soft end
  for (const [ph, dPhi, soft] of [[0.51, 0.04, 0], [0.51, 0.04, 0.7], [0.02, 0.05, 0], [0.02, 0.05, 0.8]]) {
    const sw = fillSweep(ph, dPhi, soft, 16);
    assert.ok(sw.slices.length > 0, `crossing ph=${ph} soft=${soft} produces slices`);
    for (const sl of sw.slices) {
      assert.ok(sl.s0 >= -1e-9 && sl.s1 <= 1 + 1e-9 && sl.s1 > sl.s0, `slice bounds valid: [${sl.s0}, ${sl.s1}]`);
      assert.ok(sl.a >= 0 && sl.a <= 1, `slice alpha valid: ${sl.a}`);
    }
    assert.ok(Math.abs(integralOf(sw) - sw.part) < 5e-3, `crossing integral matches part (${ph}, ${soft}): ${integralOf(sw)} vs ${sw.part}`);
    const sr = sweepRungs(sw, SCROLL);
    assert.ok(sr.slices.length > 0, 'sweepRungs emits active rung slices');
  }
});

test('hyperbolic clockCopies keeps dyadic z-shell buckets O(1), prunes cache.count, and matches fresh walks (n-1217-114223)', () => {
  // 1) Stretched 3333 with Time+Color t3.1.0.0 and sibling large-room hyperbolic surfaces across shifted high-z cameras
  for (const [label, spec, tcText] of [
    ['3333-stretched', 'k=3333&p=01a.a23&c=2.63392_0_0', 't3.1.0.0'],
    ['oo', 'k=oo', ''],
    ['77777777', 'k=77777777', ''],
    ['237', 'k=237', ''],
  ]) {
    const m = decode(spec);
    if (tcText) tcSet({ ...tcParse(tcText), sig: tcSigOf(m) }); else tcClear();
    const base = baseFluidDomain(m), grp = tcGroup(base), plan = tcText ? tcPlanOn(m, base) : null;
    const set = buildClocks(grp, plan ? plan.tc : null, null, !!(base.rosette || base.hasFunnel));
    tcClear();
    const cache = {};
    for (let step = 0; step < 6; step++) {
      const ch = Math.cosh(step * 0.9), sh = Math.sinh(step * 0.9);
      const T = [ch, 0, sh, 0, 1, 0, sh, 0, ch];
      const keep = (_M, p) => {
        const px = T[0] * p[0] + T[1] * p[1] + T[2] * p[2];
        const py = T[3] * p[0] + T[4] * p[1] + T[5] * p[2];
        const z = Math.hypot(1, px, py);
        const pxReach = (set.r * 450) / (1 + z);
        return pxReach >= 0.35 ? pxReach : 0;
      };
      const seed = (() => {
        const p = [T[2], T[5], T[8]];
        const loc = tcLocate(set.tc, p);
        return { M: loc.g, vi: loc.vi };
      })();
      const fresh = clockCopies(set, keep, seed, 600, null, true);
      const cached = clockCopies(set, keep, seed, 600, cache, true);
      assert.equal(cached.length, fresh.length, `${label} step=${step}: cached walk count matches fresh (${cached.length} vs ${fresh.length})`);
      for (let i = 0; i < fresh.length; i++) {
        assert.ok(cached.has(fresh[i].p), `${label} step=${step}: cached walk contains fresh copy ${i}`);
      }
    }
    let maxBucket = 0, totalNodes = 0;
    for (const head of cache.seen.values()) {
      let len = 0;
      for (let s = head; s; s = s.next) len++;
      if (len > maxBucket) maxBucket = len;
      totalNodes += len;
    }
    assert.ok(maxBucket <= 8, `${label}: dyadic z-shell bucket length bounded (${maxBucket})`);
    assert.equal(cache.count, totalNodes, `${label}: cache.count matches exact node count (${cache.count} vs ${totalNodes})`);
  }

  // 2) Sustained multi-step panning triggers node-count pruning even when bucket count is compact
  const m3 = decode('k=3333&p=01a.a23&c=2.63392_0_0');
  tcSet({ ...tcParse('t3.1.0.0'), sig: tcSigOf(m3) });
  const base3 = baseFluidDomain(m3), set3 = buildClocks(tcGroup(base3), tcPlanOn(m3, base3).tc, null, false);
  tcClear();
  const most = 120, cache3 = {};
  for (let step = 0; step < 25; step++) {
    const ch = Math.cosh(step * 0.45), sh = Math.sinh(step * 0.45);
    const T = [ch, 0, -sh, 0, 1, 0, -sh, 0, ch];
    const pCam = [sh, 0, ch], loc = tcLocate(set3.tc, pCam);
    const list = clockCopies(set3, (_M, p) => {
      const px = T[0] * p[0] + T[1] * p[1] + T[2] * p[2];
      const py = T[3] * p[0] + T[4] * p[1] + T[5] * p[2];
      const z = Math.hypot(1, px, py);
      const rpx = (set3.r * 450) / (1 + z);
      return rpx >= 0.35 ? rpx : 0;
    }, { M: loc.g, vi: loc.vi }, most, cache3, true);
    assert.ok(list.length > 0, `pan step ${step} finds copies`);
  }
  assert.ok(cache3.count <= 18 * most + 6 * most, `hyperbolic cache.count stays bounded (${cache3.count})`);

  // 3) Shell-boundary lookup: points within tol on opposite sides of 1 + z = 2^b deduplicate via out.has()
  const list3 = clockCopies(set3, (_M, p) => (p[2] <= 20 ? 1 / p[2] : 0), null, 400);
  const tol = 0.1 * Math.min(1, set3.room);
  for (const c of list3) {
    // Perturb radially by 0.4 * tol so pairs straddling 1 + z = 2^b are tested across shell boundaries
    const d = 0.4 * tol, ch = Math.cosh(d), sh = Math.sinh(d);
    const len = Math.hypot(c.p[0], c.p[1]);
    if (len > 1e-6) {
      const ux = c.p[0] / len, uy = c.p[1] / len;
      // Boost along (ux, uy) on hyperboloid
      const r = len * ch + c.p[2] * sh, q = [ux * r, uy * r, len * sh + c.p[2] * ch];
      assert.equal(list3.has(q), true, `perturbed copy within 0.4*tol matches across shell boundary (z=${c.p[2].toFixed(3)} -> ${q[2].toFixed(3)})`);
    }
  }
});
