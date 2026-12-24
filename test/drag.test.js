import test from 'node:test';
import assert from 'node:assert/strict';
import { fromDisc, slide, dragStep, mul, inv, apply, dist, mdot, matDiff, I3 } from '../src/hyp.js';
import { shift, settle } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { rng } from './support.js';

// His note, Tue 1 Dec 2026: "There is some rotation drift in the visualizer where, if I draw circles and drag it in
// circles, the image is rotated. Is it possible to change it so that it doesn't get rotated?"
// Every step of a drag was a slide along its own line, and slides round a loop add up to a turn by the area the loop
// goes round. The first cure made a drag, all the way, one slide from where the finger went down (hyp.js dragStep).
// Since his second note, below, no part of the page runs it: it stays here only as `oldStroke`, the old rule that the
// page's own is set beside. (Its four tests, the area of a triangle's among them, went on Sun 13 Dec 2026.)

const pt = (R, r = 0.85) => { const t = 2 * Math.PI * R(), q = r * Math.sqrt(R()); return fromDisc(q * Math.cos(t), q * Math.sin(t)); };

// His second note on it, the same day: "there's drift when I do drag in circles on poincare plane, make sure there's
// no drift ... meaning the angle gets rotated over time", with the state it happened on. One stroke one slide was
// not enough: a stroke across most of the disc began afresh on the way, and so did every new stroke, and each fresh
// start kept the turn made till then. Now the picture is, always, home slid through the middle of the disc.
{
  const { halfTurn, straightStep, partStep, homeSlide, turnOf, straighten, HOME_LEASH, rot, tx, ORIGIN, frameToward, pointOn } = await import('../src/hyp.js');
  const { decode } = await import('../src/model.js');
  const deg = (x) => (x * 180) / Math.PI;
  /** how far a motion X (a turn about the point a, nearly) turns the picture at a */
  const turnAt = (X, a) => { const Xa = apply(X, a), back = mul(slide(Xa, a), X), F = frameToward(a, apply(rot(1), apply(tx(0.4), a))), Rm = mul(inv(F), mul(back, F)); return Math.atan2(Rm[3], Rm[0]); };
  /** the first cure, as the page ran it: one slide from where the stroke began, begun afresh once the finger is 2.6 from there */
  const oldStroke = (path) => { let X = I3.slice(), anchor = path[0]; for (let i = 1; i < path.length; i++) { X = mul(dragStep(anchor, path[i - 1], path[i]), X); if (dist(anchor, path[i]) > 2.6) anchor = path[i]; } return X; };
  const newStroke = (mid, path) => { let X = I3.slice(); for (let i = 1; i < path.length; i++) { const s = straightStep(mid, path[i - 1], path[i]); X = mul(s.S, X); mid = s.mid; } return { X, mid }; };
  const circle = (r, N = 360, c = [0, 0]) => Array.from({ length: N + 1 }, (_, i) => fromDisc(c[0] + r * Math.cos((2 * Math.PI * i) / N), c[1] + r * Math.sin((2 * Math.PI * i) / N)));

  test('a half turn about a point keeps the point, is undone by itself, and carries a point as far beyond', () => {
    const R = rng(11);
    for (let k = 0; k < 200; k++) {
      const m = pt(R), x = pt(R), Hm = halfTurn(m), y = apply(Hm, x);
      assert.ok(dist(apply(Hm, m), m) < 1e-9 && matDiff(mul(Hm, Hm), I3) < 1e-8 * (1 + m[2] * m[2]));
      assert.ok(Math.abs(dist(m, x) - dist(m, y)) < 1e-9 && Math.abs(dist(x, y) - 2 * dist(m, x)) < 1e-8, 'as far beyond, on the same line');
      assert.ok(Math.abs(mdot(y, y) + 1) < 1e-8 * y[2] * y[2] && y[2] > 0, 'a motion: points go to points');
    }
  });

  test('a step of the rule carries what the finger holds to where the finger is, and the picture stays home slid through the middle', () => {
    const R = rng(13);
    let mid = ORIGIN.slice(), V = I3.slice();
    for (let k = 0; k < 3000; k++) {
      const a = pt(R, 0.93), b = pt(R, 0.93), s = straightStep(mid, a, b);
      assert.ok(dist(apply(s.S, a), b) < 1e-7, `the held point is under the finger (off by ${dist(apply(s.S, a), b).toExponential(1)})`);
      V = mul(s.S, V); mid = s.mid;
      if (mid[2] < Math.cosh(HOME_LEASH) - 1e-6) {
        // (home not drawn along: the picture is the slide that mid stands for, and has no turn in it)
        const B = homeSlide(mid);
        assert.ok(matDiff(V, B) < 1e-6 * (1 + B[8]), `the picture is the slide through the middle (off by ${matDiff(V, B).toExponential(1)})`);
        assert.ok(Math.abs(turnOf(V)) < 1e-7, `no turn in it (${turnOf(V).toExponential(1)})`);
        assert.ok(Math.abs(B[1] - B[3]) + Math.abs(B[2] - B[6]) + Math.abs(B[5] - B[7]) < 1e-9 * B[8], 'such a slide is a symmetric matrix');
        V = B;                                                              // (rounding is not what is tried here)
      } else { mid = ORIGIN.slice(); V = I3.slice(); }
    }
    // (no move: nothing)
    const p = fromDisc(0.3, 0.2), still = straightStep(fromDisc(0.1, 0.4), p, p);
    assert.ok(matDiff(still.S, I3) < 1e-12 && dist(still.mid, fromDisc(0.1, 0.4)) < 1e-12);
  });

  test('a step too short to be seen moves nothing that can be seen, however far the picture has come', () => {
    // (a flick runs out in steps of a billionth, and until 24 Dec 2026 the whole picture hopped in the last of them, by up to 125 px. 400: the radius of a disc on his laptop, px)
    const R = rng(41), px = (p) => [(400 * p[0]) / (1 + p[2]), (400 * p[1]) / (1 + p[2])], off = (p, q) => Math.hypot(px(p)[0] - px(q)[0], px(p)[1] - px(q)[1]);
    for (const far of [0.5, 2, 3, HOME_LEASH]) for (let e = 4; e <= 12; e++) for (let k = 0; k < 60; k++) {
      const h = 10 ** -e, way = 6.283 * R(), mid = apply(rot(6.283 * R()), apply(tx(far), ORIGIN)), a = pt(R, 0.9), x = a[0] + h * Math.cos(way), y = a[1] + h * Math.sin(way), b = [x, y, Math.sqrt(1 + x * x + y * y)];
      const step = straightStep(mid, a, b), said = `home ${2 * far} off, a step of 1e-${e}`;
      for (const [what, S, to] of [['the step', step.S, b], ['a slide', slide(a, b), b], ['a third of the step', partStep(step, step.d / 3).S, null]]) {
        if (to) assert.ok(off(apply(S, a), to) < 1e-3, `${said}: ${what} puts the held point ${off(apply(S, a), to).toExponential(1)} px off`);
        assert.ok(off(apply(S, ORIGIN), ORIGIN) < 1e-3 + 1e5 * h, `${said}: ${what} moves the middle of the picture by ${off(apply(S, ORIGIN), ORIGIN).toExponential(1)} px`);
      }
    }
  });

  test('how the picture is turned depends on where it stands, not on the way it came there', () => {
    const R = rng(17);
    for (let k = 0; k < 200; k++) {
      const mid0 = pt(R, 0.6), a = pt(R), b = pt(R), c = pt(R), d = pt(R);
      // the finger goes a -> b -> c -> d, or a -> d at once, or by another way: the same picture
      const one = straightStep(mid0, a, d), by1 = newStroke(mid0, [a, b, c, d]), by2 = newStroke(mid0, [a, c, b, a, d]);
      for (const by of [by1, by2]) assert.ok(matDiff(by.X, one.S) < 1e-7 * (1 + Math.abs(one.S[8])) && dist(by.mid, one.mid) < 1e-7, `off by ${matDiff(by.X, one.S).toExponential(1)}`);
      // and whichever point the finger holds: the picture that has the same point of home in the middle is the same
      const P = mul(one.S, homeSlide(mid0)), centre = apply(inv(P), ORIGIN);   // (the point of home now in the middle)
      const other = straightStep(mid0, apply(homeSlide(mid0), centre), ORIGIN);   // (a finger that brings that point there itself)
      assert.ok(matDiff(mul(other.S, homeSlide(mid0)), P) < 1e-6 * (1 + P[8]), 'one picture for each point of home in the middle');
    }
  });

  test('no loop leaves the picture turned: a stroke across the whole disc, round after round', () => {
    for (const [r, c] of [[0.2, [0, 0]], [0.5, [0, 0]], [0.65, [0, 0]], [0.8, [0, 0]], [0.95, [0, 0]], [0.25, [0.55, 0]], [0.3, [-0.4, 0.5]]]) {
      const path = circle(r, 360, c), three = path.concat(path.slice(1), path.slice(1)), mid0 = fromDisc(0.2, -0.1);
      const { X, mid } = newStroke(mid0, three);
      assert.ok(matDiff(X, I3) < 1e-6 && dist(mid, mid0) < 1e-7, `three rounds of a circle of ${r} R: the picture is back (off by ${matDiff(X, I3).toExponential(1)})`);
      // what the first cure left: nothing while the finger stayed within 2.6 of where it went down, a turn beyond
      const far = Math.max(...path.map((p) => dist(path[0], p))), old = deg(turnAt(oldStroke(path), path[0]));
      if (far < 2.55) assert.ok(Math.abs(old) < 1e-4, `the first cure, a circle of ${r} R (${far.toFixed(2)} across): nothing`);
      else assert.ok(Math.abs(old) > 20, `the first cure, a circle of ${r} R (${far.toFixed(2)} across): left turned by ${old.toFixed(0)} degrees`);
    }
  });

  test('nor a round made of several strokes, each picked up anew', () => {
    // four strokes round a square of 0.3 R, the finger put down at the same place of the screen every time
    const from = fromDisc(0.1, 0.1), ends = [[0.4, 0.1], [0.1, 0.4], [-0.2, 0.1], [0.1, -0.2]].map((z) => fromDisc(z[0], z[1]));
    let mid = ORIGIN.slice(), V = I3.slice(), old = I3.slice();
    const turns = [];
    for (let round = 0; round < 5; round++) {
      for (const e of ends) { const s = straightStep(mid, from, e); V = mul(s.S, V); mid = s.mid; old = mul(slide(from, e), old); }
      assert.ok(Math.abs(turnOf(V)) < 1e-9 && matDiff(V, homeSlide(mid)) < 1e-9, 'the picture is home slid through the middle, with no turn in it');
      turns.push(deg(turnOf(old)));
    }
    // (the first cure made of each stroke its own slide: 26 degrees a round, as the page did on his state)
    assert.ok(Math.abs(turns[0]) > 20 && Math.abs(turns[0]) < 32 && Math.abs(turns[2]) > 60, `the first cure: ${turns.map((t) => t.toFixed(0)).join(', ')} degrees after each round`);
    // and where the picture stands at all, it is turned as that place has it: coming back by any way gives the first picture
    const back = straightStep(mid, apply(V, ORIGIN), ORIGIN);
    assert.ok(matDiff(mul(back.S, V), I3) < 1e-9, 'brought back to where it was, it is as it was');
  });

  test('the price is paid on the way and given back: across the way to home the picture turns under the finger by tanh(D / 2) for each unit', () => {
    for (const D of [0, 0.5, 1, 2, 3, 6]) {
      const mid = apply(tx(D / 2), ORIGIN), eps = 1e-4, b = apply(rot(Math.PI / 2), apply(tx(eps), ORIGIN)), s = straightStep(mid, ORIGIN, b);
      const R = mul(inv(slide(ORIGIN, b)), s.S), rate = -Math.atan2(R[3], R[0]) / eps;
      assert.ok(Math.abs(rate - Math.tanh(D / 2)) < 1e-3, `home ${D} away: ${rate.toFixed(4)} for each unit across, tanh(D / 2) = ${Math.tanh(D / 2).toFixed(4)}`);
      // toward home or away from it: nothing
      const along = straightStep(mid, ORIGIN, apply(tx(eps), ORIGIN)), Ra = mul(inv(slide(ORIGIN, apply(tx(eps), ORIGIN))), along.S);
      assert.ok(Math.abs(Math.atan2(Ra[3], Ra[0])) < 1e-9, 'along the way to home nothing turns');
    }
  });

  test('home on its leash: far off, a round leaves under a degree once and nothing after', () => {
    for (const [r, c] of [[0.3, [0, 0]], [0.6, [0, 0]], [0.85, [0, 0]], [0.25, [0.5, 0]]]) {
      let mid = pointOn(frameToward(ORIGIN, fromDisc(0.6, 0.5)), HOME_LEASH), X = I3.slice();
      const path = circle(r, 360, c), after = [];
      for (let round = 0; round < 3; round++) { for (let i = 1; i < path.length; i++) { const s = straightStep(mid, path[i - 1], path[i]); X = mul(s.S, X); mid = s.mid; assert.ok(mid[2] <= Math.cosh(HOME_LEASH) * (1 + 1e-9), 'home is never farther than its leash'); assert.ok(dist(apply(s.S, path[i - 1]), path[i]) < 1e-6, 'and the held point stays under the finger there'); } after.push(deg(turnAt(X, path[0]))); }
      assert.ok(Math.abs(after[0]) < 1 && Math.abs(after[2] - after[0]) < 1e-3, `a circle of ${r} R with home 8 away: ${after.map((t) => t.toFixed(3)).join(', ')} degrees after each round`);
    }
  });

  test('held back at a cusp, a turn about the middle makes the picture a slide of home again', () => {
    const R = rng(19);
    for (let k = 0; k < 300; k++) {
      const mid = pt(R, 0.7), phi = 2 * Math.PI * R(), C = mul(mul(rot(phi), tx(0.3 * R())), rot(-phi)), fix = straighten(mid, C);
      const P = mul(fix.R, mul(C, homeSlide(mid)));
      assert.ok(dist(apply(fix.R, ORIGIN), ORIGIN) < 1e-12, 'a turn about the middle: what is in the middle stays there');
      assert.ok(Math.abs(turnOf(P)) < 1e-9 && matDiff(P, homeSlide(fix.mid)) < 1e-8 * (1 + P[8]), 'and the picture is home slid through the middle again');
    }
  });

  test('a move with no finger (the slide to a cut) is one slide along one line, a part at a time, and ends on the picture the rule has for that place', () => {
    const R = rng(23);
    for (let k = 0; k < 300; k++) {
      // what is at p0 is to come to b, all but the middle of the disc; home anywhere
      const mid0 = pt(R, 0.7), p0 = pt(R, 0.8), b = fromDisc(0.002 * (R() - 0.5), 0.002 * (R() - 0.5)), whole = straightStep(mid0, p0, b);
      let mid = mid0, p = p0, X = I3.slice(), e = 0;
      for (const next of [0.08, 0.3, 0.55, 0.9, 1]) {
        // (each frame asks the rule for the whole of what is left, and makes its share of it)
        const left = straightStep(mid, p, b), part = next >= 1 ? left : partStep(left, (left.d * (next - e)) / (1 - e));
        assert.ok(Math.abs(left.d - whole.d * (1 - e)) < 1e-7 * (1 + whole.d), 'what is left is the rest of the same slide');
        X = mul(part.S, X); p = apply(part.S, p); mid = part.mid; e = next;
        assert.ok(matDiff(mul(X, homeSlide(mid0)), homeSlide(mid)) < 1e-6 * (1 + homeSlide(mid)[8]), 'every picture on the way is home slid through the middle');
        assert.ok(matDiff(mul(part.S, whole.S), mul(whole.S, part.S)) < 1e-6 * (1 + whole.S[8]), 'each part is a slide along the line of the whole');
      }
      assert.ok(matDiff(X, whole.S) < 1e-6 * (1 + whole.S[8]) && dist(mid, whole.mid) < 1e-7 && dist(p, b) < 1e-7, 'the parts make the whole, and the point has come where it was to come');
    }
    // with the picture at home it is the slide it always was: along the line through the middle
    for (let k = 0; k < 50; k++) {
      const p0 = pt(R, 0.8), b = pointOn(frameToward(p0, ORIGIN), dist(p0, ORIGIN) - 0.002), whole = straightStep(ORIGIN, p0, b);
      assert.ok(matDiff(whole.S, slide(p0, b)) < 1e-9 * (1 + whole.S[8]), 'at home: the plain slide from the foot to the middle');
    }
    // nothing to do: no part of nothing
    assert.equal(partStep(straightStep(mid0still(), fromDisc(0.1, 0.1), fromDisc(0.1, 0.1)), 0.3).mid, null);
    function mid0still() { return fromDisc(0.2, 0.3); }
  });

  test('on the state he sent: rounds of the finger across the disc and rounds of strokes, with the page standing anew on the way, leave the pattern turned by nothing', () => {
    const m = decode('#k=3333&p=01a.a23&c=2.63392_0_0&v=1_2.6628104208_0.8801066194_-1.2177852969'), before = scene(m, 2.6).cones.map((c) => ({ f: c.f, p: c.p.slice() }));
    assert.ok(before.length >= 6);
    let mid = ORIGIN.slice(), n = 0;
    const go = (a, b) => { const s = straightStep(mid, a, b); shift(m, s.S); mid = s.mid; if (++n % 25 === 0) settle(m); };
    // is the pattern the opening one slid through the middle by what mid says?
    const held = () => { settle(m); const B = homeSlide(mid), now = scene(m, 5).cones; let worst = 0, seen = 0; for (const c of before) { const q = apply(B, c.p); if (!(q[2] < Math.cosh(3.2))) continue; seen++; worst = Math.max(worst, Math.min(...now.filter((d) => d.f === c.f).map((d) => dist(d.p, q)))); } return { worst, seen }; };
    const wide = circle(0.8, 240);
    for (let round = 0; round < 2; round++) for (let i = 1; i < wide.length; i++) go(wide[i - 1], wide[i]);
    let h = held();
    assert.ok(dist(mid, ORIGIN) < 1e-6 && h.seen >= 6 && h.worst < 1e-5, `two rounds across the disc: the pattern is where it was (off by ${h.worst.toExponential(1)})`);
    const from = fromDisc(0.1, 0.1);
    for (let round = 0; round < 3; round++) for (const z of [[0.4, 0.1], [0.1, 0.4], [-0.2, 0.1], [0.1, -0.2]]) { const e = fromDisc(z[0], z[1]); for (let i = 1; i <= 12; i++) go(fromDisc(0.1 + ((z[0] - 0.1) * (i - 1)) / 12, 0.1 + ((z[1] - 0.1) * (i - 1)) / 12), i === 12 ? e : fromDisc(0.1 + ((z[0] - 0.1) * i) / 12, 0.1 + ((z[1] - 0.1) * i) / 12)); void from; }
    h = held();
    assert.ok(h.seen >= 4 && h.worst < 1e-5, `three rounds of four strokes: the pattern is the opening one slid through the middle, not turned (off by ${h.worst.toExponential(1)})`);
  });
}
