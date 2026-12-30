// clocks-radial.test.js — the Clocks and the Scrolls in the four radial views of the hyperbolic plane (src/clocks-fold-gl.js, src/radial-chart.js, src/chart-carrier.js). His notes: Sun 20 Dec 2026, 11:24, "I think the
// log radial disk should replace the client disk", and Tue 22 Dec, 11:56, of the prints that he wants in the list, "maybe just, jets, clocks, weave, and fan". Two of those four had no radial view, and taking the Clocks or the
// Scrolls in one threw him back into Poincaré's disc: the Clocks on 20 Dec, the Scrolls on 22 Dec.
// What a pixel is told to be is held to the walk over the copies, and what the card draws there, by its own shader (test/_fold-card.js), to what stands under the pixel, looked up in the plane at 36 places of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToPieceRaw, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { apply3, invIso } from '../src/tc-group.js';
import { CLOCK_DOT, CLOCK_WHOLE, clocksOn, clockCopies, clockRimColor, inScroll } from '../src/clocks.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { pieceFrames } from '../src/print-canvas.js';
import { kindsAt } from '../src/clocks-paint.js';
import { carrier } from '../src/chart-carrier.js';
import { chartGeom, project, scalesAt, unproject } from '../src/chart.js';
import { FOLD_LEAST, FOLD_DOT_FULL, foldAt, foldOf, foldPicture } from '../src/clocks-fold-gl.js';
import { createClocksLayout } from '../src/clocks-layout.js';
import { lineRoom, markMost, mirrorInk4, mirrorPen } from '../src/marks.js';
import { areaOfState } from '../src/tree.js';
import { mdot } from '../src/hyp.js';
import { RADIAL_CHARTS, RADIAL_RANGE, radialRho, resetRadialParams, setRadialParam, startRadialParams } from '../src/radial-chart.js';
import { foldCard } from './_fold-card.js';

tcSetRetryMs(0);
const NO_EXPO = { open: 0, dPhi: 0, soft: 0, nSlices: 0 }, BG = [19, 19, 23], LAPTOP = [1427, 963], PHONE = [443, 771];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** A surface as the page has it under the Clocks in a radial view: its scrolls, the picture's frame against the piece's, and the chart. reach: the view's own number, or the one that the surface opens it with. */
function clocksOf(sig, { tc = '', chart = 'log', size = LAPTOP, reach = 0, zoom = 1 } = {}) {
  const m = makeModel(sig);
  tcClear();
  if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), plan = tc ? tcPlanOn(m, base) : null, on = plan && plan.tc ? plan.tc : null;
  const set = clocksOn(base, tcGroup(base), on), F = pieceFrames({ rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece }, m, base, on);
  tcClear();
  startRadialParams(areaOfState(m.st), true);
  if (reach) setRadialParam(chart, reach);
  const G = chartGeom(chart, size[0], size[1], 0, zoom);
  resetRadialParams();
  return { m, set, F, G };
}
const pictureOf = ({ set, F, G }, more = {}) => foldPicture({ set, G, T: F.toPieceM, W: G.W, H: G.H, dark: true, bg: BG, still: true, cls: kindsAt(set, true, 0), expo: NO_EXPO, closed: true, mirrors: false, ...more });
const CASES = [['*642', 'c2.0.0.1_t2.0.0.1'], ['3333', ''], ['3333', 't3.1.0.0'], ['oooooo', ''], ['of', ''], ['23i', ''], ['*23i', ''], ['4*3', ''], ['22f', ''], ['o×', '']];
/** Where a place of the picture lies on its scroll: { vi, u, v (the scroll's own frame, its reach as 1), far (how far it lies from the scroll's place, in the plane), room (from the nearest wall of the piece) }; null past the rim. */
function under({ set, F, G }, x, y) {
  const at = unproject(G, x, y);
  if (!at) return null;
  const p = apply3(F.toPieceM, at.p), loc = tcLocate(set.tc, p), h = apply3(loc.f, p), A = mdot(h, set.fr[0]), B = mdot(h, set.fr[1]), sh = Math.hypot(A, B), f = sh > 1e-9 ? Math.asinh(sh) / sh : 1;
  return { vi: loc.vi, u: (f * A) / set.r, v: (-f * B) / set.r, far: Math.asinh(sh), room: Math.min(...set.walls.map((wl) => (mdot(h, [0, 0, 1]) - mdot(h, wl.w)) / Math.sqrt(2 * (wl.w[2] - 1)))), p: at.p };
}
/** The part of the pixel at (x, y) of which `is` is true, by 36 places of it. */
function shareOf(S, x, y, is, dpr = 1) {
  let n = 0;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const at = under(S, x + ((i + 0.5) / 6 - 0.5) / dpr, y + ((j + 0.5) / 6 - 0.5) / dpr); if (at && is(at)) n++; }
  return n / 36;
}
const each = (go) => { for (const [sig, tc] of CASES) for (const chart of RADIAL_CHARTS) for (const reach of [0, 0.5 * (RADIAL_RANGE[chart].min + RADIAL_RANGE[chart].max)]) go(sig, tc, chart, reach); };

test('in a radial view a pixel is folded into the copy that the walk finds it in: the same place of the piece, the same kind', () => {
  let n = 0, inside = 0, walls = 0, whole = 0, worst = 0, lost = 0;
  each((sig, tc, chart, reach) => {
    const S = clocksOf(sig, { tc, chart, reach, size: n % 2 ? PHONE : LAPTOP }), pic = pictureOf(S), toss = tosses(7 + n);
    assert.ok(pic, `${sig} ${chart}`);
    for (let k = 0; k < 90; k++) {
      const a = 2 * Math.PI * toss(), r = 0.999 * Math.sqrt(toss()) * S.G.Rpx, x = S.G.cx + r * Math.cos(a), y = S.G.cy + r * Math.sin(a), at = under(S, x, y), got = foldAt(pic, x, y);
      // (what is too small to draw is not folded)
      if (!at || !got || S.set.r * Math.min(...scalesAt(S.G, at.p)) < 0.3) continue;
      // (deep in the arm of a cusp a pixel may have farther to go than it has steps: three in ten thousand over the catalogue in the soft disc, whose rim is the farthest out, and one in fifty thousand in Poincaré's)
      if (!got.home) { lost++; continue; }
      if (at.room < 1e-3) { walls++; continue; }
      assert.equal(got.kind, at.vi, `${sig} ${tc} ${chart}: the kind, ${at.room} from a wall`);
      // (in px of the way that the view has it the longer. The card has seven digits, and a far copy of a large tile loses most of them on its way home: the length of a dot is told there to some tenths of a px)
      const off = Math.hypot(got.at[0] - at.u, got.at[1] - at.v) * S.set.r * Math.max(...scalesAt(S.G, at.p));
      worst = Math.max(worst, off); if (got.size > CLOCK_DOT) whole = Math.max(whole, off);
      inside += inScroll(at.u, at.v); n++;
    }
  });
  assert.ok(n > 4500 && inside > 500 && walls < 0.01 * n && lost < 0.001 * n, `${n} pixels, ${inside} on a scroll, ${walls} on a wall, ${lost} not folded home`);
  assert.ok(whole < 0.1 && worst < 1, `a place is ${whole} px off on a scroll, and ${worst} on a dot`);
});

test('a copy has one size all over, the lesser of the two ways that the view has it; and how far a pixel stands from its place is told along the radius and across it', () => {
  let copies = 0, thin = 0;
  each((sig, tc, chart, reach) => {
    const S = clocksOf(sig, { tc, chart, reach }), pic = pictureOf(S), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0], two = [0, 0], C = carrier({ hypGeom: () => S.G }, 'H');
    const list = clockCopies(S.set, (_M, p) => (C.put(T, p, o) && Math.hypot(o[0] - S.G.cx, o[1] - S.G.cy) < S.G.Rpx && S.set.r * o[2] > 1 ? S.set.r * o[2] : 0), null, 60);
    for (const c of list) {
      C.put(T, c.p, o); C.both(T, c.p, two);
      const [x, y, k] = o, p = apply3(T, c.p), q = [p[0], p[1], Math.hypot(1, p[0], p[1])], say = project(S.G, q), scales = scalesAt(S.G, q);
      assert.ok(Math.hypot(x - say[0], y - say[1]) < 1e-6, 'the carrier has the place where the chart has it');
      assert.ok(Math.abs(two[0] - scales[0]) < 1e-6 && Math.abs(two[1] - scales[1]) < 1e-6 && Math.abs(k - Math.min(...scales)) < 1e-6, `${sig} ${chart}: ${two} and ${k} px to the unit, the chart has ${scales}`);
      const got = foldAt(pic, x, y);
      if (!got || !(Math.hypot(x - S.G.cx, y - S.G.cy) < 0.99 * S.G.Rpx)) continue;
      copies++; thin += two[0] > 3 * two[1];
      assert.equal(got.kind, c.vi);
      assert.ok(Math.hypot(...got.at) < 0.02 && Math.abs(got.size / (S.set.r * k) - 1) < 3e-3, `${sig} ${chart}: ${got.size} px for ${S.set.r * k}`);
      for (const w of [0.4, 2.1, 4.4]) {
        const by = [x + 0.2 * S.set.r * two[0] * Math.cos(w), y + 0.2 * S.set.r * two[1] * Math.sin(w)], g = foldAt(pic, ...by);
        if (!g || !g.home || Math.abs(g.size / got.size - 1) > 3e-3) continue;
        const along = Math.hypot(by[0] - S.G.cx, by[1] - S.G.cy) - Math.hypot(x - S.G.cx, y - S.G.cy), all = Math.hypot(by[0] - x, by[1] - y);
        assert.ok(Math.abs(g.pressed[0] - along) < 0.02 && Math.abs(g.pressed[1] - Math.sqrt(Math.max(0, all * all - along * along))) < 0.05 + 0.01 * all && Math.abs(g.way - all) < 0.05 + 0.01 * all, `${sig} ${chart}: ${g.pressed} for ${along} of ${all}`);
      }
    }
  });
  assert.ok(copies > 700 && thin > 100, `${copies} copies, ${thin} more than three times as long as wide`);
});

test('the card draws the scroll that stands there, pressed as the view has it: how much of a pixel it covers is how much of the pixel lies on it', () => {
  let n = 0, edges = 0, thin = 0, sum = 0, worst = 0;
  for (const [sig, chart, reach] of [['*642', 'log', 0], ['*642', 'soft', 0], ['3333', 'log', 0], ['3333', 'equi', 5], ['3333', 'area', 4.5], ['oooooo', 'log', 4], ['4*3', 'soft', 2.5], ['23i', 'equi', 0]]) {
    const S = clocksOf(sig, { chart, reach, size: [900, 900] }), pic = pictureOf(S), at = foldCard(pic, { more: { uLineA: 0 } }), toss = tosses(91 + n), ink = pic.cls[0].ink;
    for (let k = 0, found = 0; k < 9000 && found < 260; k++) {
      const x = Math.floor(toss() * 900) + 0.5, y = Math.floor(toss() * 900) + 0.5, u = under(S, x, y);
      if (!u || Math.hypot(u.u, u.v) > 1.02 || Math.hypot(x - S.G.cx, y - S.G.cy) > S.G.Rpx - 2) continue;
      const got = foldAt(pic, x, y);
      if (!(got.size > CLOCK_WHOLE + 0.5)) continue;
      const want = shareOf(S, x, y, (a) => a.vi === u.vi && inScroll(a.u, a.v)), c = at(x, y), has = (c[2] - BG[2] / 255) / (ink[2] - BG[2] / 255), [a, b] = scalesAt(S.G, u.p);
      found++; n++; edges += want > 0.05 && want < 0.95; thin += Math.max(a / b, b / a) > 2; sum += Math.abs(has - want); worst = Math.max(worst, Math.abs(has - want));
      assert.ok(Math.abs(has - want) < 0.3, `${sig} ${chart} at ${x}, ${y}: ${has.toFixed(2)} of the ink, ${want.toFixed(2)} of the pixel is scroll (${got.size.toFixed(1)} px)`);
    }
  }
  assert.ok(n > 1500 && edges > 120 && thin > 150, `${n} pixels, ${edges} on an edge, ${thin} where the view is pressed to a half and less`);
  assert.ok(sum / n < 0.02, `${(sum / n).toFixed(4)} off in the mean, ${worst.toFixed(2)} at the most`);
});

test('a small copy is a dot as long and as narrow as the view makes a round one of half its reach, no thinner than one sees, and goes over into the merged ring as it gets too small', () => {
  let n = 0, long = 0, sum = 0;
  for (const [sig, chart, reach] of [['3333', 'log', 7], ['3333', 'soft', 0], ['oooooo', 'log', 0], ['4*3', 'equi', 5], ['*642', 'soft', 0]]) {
    const S = clocksOf(sig, { chart, reach, size: [900, 900] }), pic = pictureOf(S), at = foldCard(pic, { more: { uLineA: 0, uRingN: 0 } }), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0], C = carrier({ hypGeom: () => S.G }, 'H'), ink = pic.cls[0].ink;
    const size = (p) => (C.put(T, p, o) ? S.set.r * o[2] : 0), list = clockCopies(S.set, (_M, p) => (size(p) > 1.9 ? size(p) : 0), null, 4000).filter((c) => size(c.p) < CLOCK_DOT - 0.05 && Math.hypot(o[0] - S.G.cx, o[1] - S.G.cy) < 0.97 * S.G.Rpx), toss = tosses(5 + n);
    assert.ok(list.length > 5, `${sig} ${chart}: ${list.length} dots`);
    for (let k = 0; k < 60; k++) {
      const c = list[Math.floor(toss() * list.length)], [x0, y0] = (C.put(T, c.p, o), o), two = C.both(T, c.p, [0, 0]), w = 2 * Math.PI * toss(), f = 0.62 * S.set.r * Math.sqrt(toss()), a = Math.atan2(y0 - S.G.cy, x0 - S.G.cx), e = [f * two[0] * Math.cos(w), f * two[1] * Math.sin(w)];
      const x = Math.floor(x0 + e[0] * Math.cos(a) - e[1] * Math.sin(a)) + 0.5, y = Math.floor(y0 + e[0] * Math.sin(a) + e[1] * Math.cos(a)) + 0.5, u = under(S, x, y);
      if (!u || u.room < 0.02) continue;
      const half = two.map((v) => Math.max(0.6, 0.5 * S.set.r * v)), inIt = (px, py) => Math.hypot(((px - x0) * Math.cos(a) + (py - y0) * Math.sin(a)) / half[0], ((py - y0) * Math.cos(a) - (px - x0) * Math.sin(a)) / half[1]) < 1;
      let want = 0; for (let i = 0; i < 36; i++) want += inIt(x + ((i % 6) + 0.5) / 6 - 0.5, y + (Math.floor(i / 6) + 0.5) / 6 - 0.5) / 36;
      const has = (at(x, y)[2] - BG[2] / 255) / (ink[2] - BG[2] / 255);
      n++; long += two[0] > 3 * two[1]; sum += Math.abs(has - want);
      assert.ok(Math.abs(has - want) < 0.35, `${sig} ${chart} at ${x}, ${y}: ${has.toFixed(2)} of the ink, ${want.toFixed(2)} of the pixel lies on the dot (${half.map((v) => (2 * v).toFixed(1)).join(' px by ')})`);
      // (and that is what the view makes of a round one, but for the lean of a long one: its middle, its end and its side lie as far out in the plane)
      if (half[1] > 0.6 && k < 12) for (const [f1, f2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = under(S, x0 + f1 * half[0] * Math.cos(a) - f2 * half[1] * Math.sin(a), y0 + f1 * half[0] * Math.sin(a) + f2 * half[1] * Math.cos(a)); if (q && q.vi === c.vi) assert.ok(Math.abs(q.far / (0.5 * S.set.r) - 1) < 0.25, `${sig} ${chart}: ${q.far} for ${0.5 * S.set.r}`); }
    }
    // (and where the copies end the ring has come, by as much as a dot has gone)
    if (!pic.ring) continue;
    const out = (px) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const r = (lo + hi) / 2, s = S.set.r * Math.min(...scalesAt(S.G, [Math.sinh(radialRho(S.G.rk, S.G.ra, r)), 0, Math.cosh(radialRho(S.G.rk, S.G.ra, r))])); if (s > px) lo = r; else hi = r; } return lo * S.G.Rpx; };
    const { stops } = pic.ring, weight = (r) => { for (let i = 0; i + 1 < stops.length; i++) if (r >= stops[i].r && r <= stops[i + 1].r) return stops[i].w + ((stops[i + 1].w - stops[i].w) * (r - stops[i].r)) / Math.max(1e-9, stops[i + 1].r - stops[i].r); return r < stops[0].r ? 0 : 1; };
    for (const px of [1.6, 1.3, 1, 0.7, 0.55]) if (out(px) < S.G.Rpx - 1) assert.ok(Math.abs(weight(out(px)) - (1 - (px - FOLD_LEAST) / (FOLD_DOT_FULL - FOLD_LEAST))) < 0.06, `${sig} ${chart}: ${weight(out(px))} of the ring where a copy has ${px} px`);
    assert.equal(weight(out(2.2)), 0);
  }
  assert.ok(n > 180 && long > 60, `${n} pixels, ${long} of dots three times as long as wide`);
  assert.ok(sum / n < 0.06, `${(sum / n).toFixed(3)} off in the mean`);
});

test('the ring has the ink that the scrolls have there, and no more: a surface of large tiles is not ringed in light', () => {
  const S = clocksOf('oooooo', { chart: 'log', size: [900, 900] }), pic = pictureOf(S), at = foldCard(pic), c = at(S.G.cx + S.G.Rpx - 2, S.G.cy), want = clockRimColor(pic.cls, true, BG, S.set.cover, 0);
  assert.ok(S.set.cover < 0.03 && pic.ring.stops.at(-1).w === 1);
  c.slice(0, 3).forEach((v, i) => assert.ok(Math.abs(255 * v - want[i]) < 1.5, `${c.map((x) => Math.round(255 * x))} at the rim, for ${want}`));
  assert.ok(want[2] < 70, `${want}: a fiftieth of the piece is scroll`);
  // (and a view that ends while its copies are large has none)
  for (const [sig, chart] of [['*642', 'log'], ['3333', 'equi'], ['3333', 'area']]) assert.equal(pictureOf(clocksOf(sig, { chart })).ring, null, `${sig} ${chart}`);
});

test('the picture ends at the rim, which cuts the scrolls that stand there without a stair, and past it there is the ground', () => {
  let cut = 0, soft = 0;
  for (const chart of ['equi', 'log', 'area']) {
    const S = clocksOf('*642', { chart, size: [700, 700] }), pic = pictureOf(S), at = foldCard(pic, { dpr: 2 }), { cx, cy, Rpx } = S.G, light = (r, a) => at(cx + r * Math.cos(a), cy + r * Math.sin(a))[2];
    for (let i = 0; i < 700; i++) {
      const a = (2 * Math.PI * i) / 700, past = at(cx + (Rpx + 0.6) * Math.cos(a), cy + (Rpx + 0.6) * Math.sin(a));
      past.slice(0, 3).forEach((v, k) => assert.ok(Math.abs(255 * v - BG[k]) < 1, `${chart}: ${past} past the rim`));
      if (!(light(Rpx - 1, a) > 0.8)) continue;
      cut++; const mid = light(Rpx, a); soft += mid > 0.2 && mid < 0.9;
    }
  }
  assert.ok(cut > 60 && soft > 0.9 * cut, `${cut} places where a scroll is cut, ${soft} of them half in and half out`);
});

test('the mirrors are lines of one width whichever way they run, no wider than so much of a copy, and go out where they crowd toward the rim', () => {
  const N = 560, S = clocksOf('*642', { chart: 'soft', size: [N, N], reach: 2 }), ofCopy = lineRoom(S.m), more = { uReach: 0, uRingN: 0 }, dpr = 2, ink = mirrorInk4(true, true), pen = mirrorPen(true, markMost(N, N)), { G } = S, ground = BG[0] / 255;
  const drawn = (lineRoom) => { const at = foldCard(pictureOf(S, { mirrors: true, lineRoom }), { dpr, more }); return (x, y) => (at(x, y)[0] - ground) / (ink[0] - ground) / ink[3]; }, inked = drawn(Infinity), narrow = drawn(ofCopy);
  let shrunk = 0;
  // (across a mirror, at places where the next one is far: all of its ink along the way across it, against the pen)
  const toss = tosses(3), wide = [];
  for (let k = 0; k < 6000 && wide.length < 60; k++) {
    const x = 40 + (N - 80) * toss(), y = 40 + (N - 80) * toss(), u = under(S, x, y);
    if (!u || !(u.room > 0) || Math.hypot(x - G.cx, y - G.cy) > 0.72 * G.Rpx) continue;
    const room = (dx, dy) => under(S, x + dx, y + dy).room, h = 0.05, gx = (room(h, 0) - room(-h, 0)) / (2 * h), gy = (room(0, h) - room(0, -h)) / (2 * h), g = Math.hypot(gx, gy), off = u.room / g;
    if (off > 3 || off < 0.5) continue;
    const nx = -gx / g, ny = -gy / g, line = [x + off * nx, y + off * ny], far = under(S, line[0] - 4.5 * nx, line[1] - 4.5 * ny), other = under(S, line[0] + 4.5 * nx, line[1] + 4.5 * ny);
    // (no other wall within four and a half px either way)
    if (Math.abs(far.room / g - 4.5) > 0.3 || Math.abs(other.room / g - 4.5) > 0.3) continue;
    const across = (one) => { let sum = 0; for (let s = -3.5; s < 3.5; s += 0.125) sum += 0.125 * one(line[0] + s * nx, line[1] + s * ny); return sum; }, sum = across(inked);
    // (as the page has it, by the plane's own unit there: his note of Thu 17 Dec 2026, "as everything around it shrinks, the generator size should also shrink")
    const [along, sideways] = scalesAt(G, unproject(G, ...line).p), here = ofCopy * Math.sqrt(along * sideways), thin = across(narrow);
    if (here < 0.9 * pen) shrunk++;
    assert.ok(Math.abs(thin / Math.min(pen, here) - 1) < 0.16, `${thin.toFixed(2)} px of ink across a line where so much of a copy is ${here.toFixed(2)}`);
    wide.push({ sum, lean: Math.abs((nx * (line[0] - G.cx) + ny * (line[1] - G.cy)) / Math.max(1, Math.hypot(line[0] - G.cx, line[1] - G.cy))) });
  }
  assert.ok(wide.length > 25 && wide.some((w) => w.lean > 0.8) && wide.some((w) => w.lean < 0.3) && shrunk > 0, `${wide.length} lines, running along the radius and across it, ${shrunk} of them narrower than the pen`);
  for (const { sum, lean } of wide) assert.ok(Math.abs(sum / pen - 1) < 0.12, `${sum.toFixed(2)} px of ink across a line that leans ${lean.toFixed(2)}, the pen ${pen}`);
  // (how pale the picture is, ring by ring: nowhere paler than where the lines begin to crowd, and nothing at the rim)
  const ring = (r) => { let s = 0; for (let i = 0; i < 160; i++) { const a = (2 * Math.PI * (i + 0.5)) / 160; s += inked(G.cx + r * G.Rpx * Math.cos(a), G.cy + r * G.Rpx * Math.sin(a)); } return s / 160; };
  const rings = Array.from({ length: 24 }, (_, i) => ring(0.75 + (0.24 * i) / 23));
  assert.ok(Math.max(...rings) < 0.45 && rings.at(-1) < 0.02, `the rings from 0.75 of the radius out: ${rings.map((r) => r.toFixed(2)).join(' ')}`);
  assert.ok(foldOf(S.set).linesApart > 0.15 && foldOf(S.set).linesApart < 0.6);
});

test('without the card\'s painter the scrolls are laid by the canvas as long and as narrow, and one that is not all there yet has its full part no stronger than itself', (t) => {
  const had = globalThis.Path2D, dots = [];
  globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} arc() { assert.fail('a round dot in a radial view'); } ellipse(x, y, a, b, turn) { dots.push({ x, y, a, b, turn }); } bezierCurveTo() {} quadraticCurveTo() {} addPath() {} };
  t.after(() => { if (had === undefined) delete globalThis.Path2D; else globalThis.Path2D = had; });
  const S = clocksOf('3333', { chart: 'log', reach: 8, size: [900, 900] }), T = invIso('H', S.F.toPieceM), o = [0, 0, 0, 0], C = carrier({ hypGeom: () => S.G }, 'H'), put = (p) => (C.put(T, p, o) ? S.set.r * o[2] : 0);
  const copies = clockCopies(S.set, (_M, p) => (put(p) > 0.4 ? put(p) : 0), null, 3000), layout = createClocksLayout();
  layout.lay({ set: S.set, kind: 'H', chart: '', C, T, W: 900, H: 900, mesh: false, closed: true, zoom: 1, chartKey: 'log', ox: 0, oy: 0 }, copies, 0.5, null);
  const { laid } = layout, faint = laid.faint.flat(2).filter(Boolean);
  assert.ok(laid.drawn > 10 && dots.length > 40, `${laid.drawn} scrolls, ${dots.length} dots`);
  for (const it of laid.items.flat()) assert.ok(it.px >= CLOCK_WHOLE, `${it.px} px, and laid as if it were all there`);
  assert.ok(faint.length > 0 && faint.every((it) => it.px < CLOCK_WHOLE && it.px > CLOCK_DOT));
  for (const d of dots) {
    const rho = radialRho(S.G.rk, S.G.ra, Math.hypot(d.x - S.G.cx, d.y - S.G.cy) / S.G.Rpx), [along, across] = scalesAt(S.G, [Math.sinh(rho), 0, Math.cosh(rho)]), least = (k) => Math.max(0.6, 0.5 * S.set.r * k);
    assert.ok(Math.abs(d.a - least(along)) < 0.02 && Math.abs(d.b - least(across)) < 0.02 && Math.abs(Math.sin(d.turn - Math.atan2(d.y - S.G.cy, d.x - S.G.cx))) < 1e-6, JSON.stringify(d));
  }
  assert.ok(laid.rimRing && laid.rimRing.least === 0 && laid.rimRing.stops.at(-1).w === 1);
});
