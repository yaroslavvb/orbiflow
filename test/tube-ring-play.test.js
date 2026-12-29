// tube-ring-play.test.js — Play, taps, Shift and Reload on the conformal ring of a tube (src/ring-chart.js). The picture goes round there and no other way, for under any other motion its eight repeats would not meet: by Play's own line, by the dial and by the ways of its
// list; and what would open it goes round instead, as on the flat strips' ring. By the page's own camera, Play and hand, on a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TC_PERIOD } from '../src/tc-store.js';
import { alongRing, setRingRound, waistRadius } from '../src/ring-chart.js';
import { specialPointsOf } from '../src/centre-pop.js';
import { featuresOf } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { findSpecialTarget } from '../src/place-target.js';
import { drag } from './_open-hand-helpers.js';
import { patternUnder } from './_pattern-hand.js';

const TUBES = ['ff', 'fx', 'f*', '22f'], LENGTHS = [0.8, 2.4, 5, 7], DEG = Math.PI / 180;
/** The surface of that Length on the ring, or in another view, with Play and what a tap finds: as in tube-ring-hand.test.js. */
function on(sig, len, chart = 'ring') {
  const S = patternUnder(sig, { chart, size: [1427, 963], slides: true, plays: true, picks: true, playable: (S) => S.parts.pick.playable(...S.tap) }), G = () => S.disc.hypGeom(), [[, id]] = S.sliders();
  S.slide('len', id, len, true); S.frames(4);
  const at = (turn, r) => { const { cx, cy, Rpx } = G(); return [cx + r * Rpx * Math.sin(turn * DEG), cy - r * Rpx * Math.cos(turn * DEG)]; };
  const lies = () => { const n = S.parts.charts.bandState(); return Math.max(Math.abs(n.depth), n.off); };
  // (every motion of the picture is told here, and each is a slide along the waist: how far that went, by its own number, for a place that has gone round five times has no digits left)
  const { openHand } = S.parts, { moved } = openHand; let slid = 0; openHand.moved = (M) => { slid += Math.asinh(M[2]); moved(M); };
  /** So many seconds go by; → how far along the waist it went, to the right at the top; and how far round, degrees, as a clock goes. */
  const along = (s) => { const was = slid; S.frames(Math.round(60 * s)); return slid - was; }, goes = (s) => (along(s) * G().rn) / DEG;
  /** What the page has of the picture for a tap: its features, and the marks once round, shown. */
  const marked = () => { S.page.view.feats = featuresOf(S.m); S.page.choice.marksHis = true; S.page.pane.sc = scene(S.m, G().half + 1, { cache: false, round: G().half }); };
  return Object.assign(S, { G, at, lies, along, goes, marked });
}
const eachTube = (go, lens = LENGTHS) => { for (const sig of TUBES) for (const len of lens) go(on(sig, len), `${sig}, ${len} long`, sig, len); };

test('Play goes round the ring, evenly, against the clock as the band goes to the left; by the right end of the dial as a clock\'s hand, and against that by the left one; as many px of the waist a second as the band; and the surface lies along its waist as it did, however long it goes', () => {
  eachTube((S, what, sig, len) => {
    const B = on(sig, len, 'band'), px = (S) => { S.parts.play.goOn(true); S.frames(120); return S.parts.play.getPlay().v * S.disc.hypGeom().S; }, a0 = px(S);
    assert.ok(Math.abs(a0 / px(B) - 1) < 0.02, `${what}: ${a0} px a second, and ${px(B)} on the band`);
    const a = S.goes(2), b = S.goes(2);
    assert.ok(a < -3 && Math.abs(a - b) < 0.02 * Math.abs(a) && Math.abs(-a * DEG * waistRadius(S.G()) / 2 / a0 - 1) < 0.02, `${what}: ${a} and then ${b} degrees in 2 s`);
    S.goes(30); assert.ok(S.lies() < 1e-6, `${what}: after half a minute the line is ${S.lies()} off`);
    for (const [T, on_] of [[S, what], [B, `${what}, on the band`], [on(sig, len, 'geodesic'), `${what}, on the geodesic strip`]]) for (const [dir, way] of [[0, 1], [180, -1], [0, 1]]) {
      T.parts.play.setPath({ rate: 1, dir }); if (!T.parts.play.getPlay()) T.parts.play.goOn(true); T.along(3); const went = T.along(2);
      assert.ok(way * went > 0.05, `${on_}: at ${dir} degrees of the dial it goes ${went} units to the right in 2 s`);
    }
    assert.ok(S.lies() < 1e-6, what);
  });
});

test('its list has the ways that keep it closed: along the waist, clockwise and against it; each goes a repeat in a period at a speed of 1; and one that would open it, taken on another view, goes round', () => {
  eachTube((S, what, sig, len) => {
    const list = S.parts.play.pathWays?.() ?? S.parts.play.ways?.() ?? [], ids = list.map((x) => x.id);
    assert.deepEqual(ids, [sig === 'f*' ? 'mirror' : 'cut', 'cw', 'ccw'], what);
    const step = 360 / S.G().repeats, legs = (dir) => { S.parts.play.setPath({ rate: 1, dir }); if (!S.parts.play.getPlay()) S.parts.play.goOn(true); S.goes(4 * TC_PERIOD); return S.goes(TC_PERIOD) / step; };
    const said = {}; for (const dir of ids) said[dir] = legs(dir);
    assert.ok(Math.abs(said.cw - 1) < 0.02 && Math.abs(said.ccw + 1) < 0.02, `${what}: ${JSON.stringify(said)} repeats in a period; ${JSON.stringify(S.parts.play.getPlay(), (k, v) => (['F', 'Fi', 'plan', 'legs', 'lap', 'motion'].includes(k) ? undefined : v))}`);
    // (a way with a name of its own goes by its line's heading, or the other way; f×'s is a glide, whose repeat takes two of them)
    assert.ok(Math.abs(Math.abs(said[ids[0]]) - 1) < 0.02, `${what}: ${ids[0]} goes ${said[ids[0]]} repeats in a period`);
    // (the points of 22f, against the clock as a turn goes)
    for (const dir of sig === '22f' ? ['orbit.2.0', 'orbit.2.1'] : []) { const went = legs(dir); assert.ok(Math.abs(went + 1) < 0.02, `${what}: under ${dir} it goes ${went} repeats in a period`); }
    assert.ok(S.lies() < 1e-6, `${what}: the line is ${S.lies()} off`); void len;
  });
});

test('a tap on a point of 22f, wherever round it is, turns the ring by half, as on the flat strips\' ring; a second one meanwhile is made with it; and the picture comes to rest as it lay', () => {
  for (const len of LENGTHS) {
    const S = on('22f', len), G = S.G(), tap = (x) => { S.marked(); const c = S.page.pane.sc.cones.reduce((a, b) => (Math.abs(alongRing(b.p) - x) < Math.abs(alongRing(a.p) - x) ? b : a)), [px, py] = S.disc.toScreen(c.p), at = S.disc.toPoint(px + 3, py - 2); S.tap = [at.p, S.disc.unitAt(at.p)]; return S.parts.play.playAt(...S.tap); };
    for (const x of [0, 0.5 * len, 2.5 * len, -3 * len, 3.5 * len]) {
      assert.ok(tap(x), `22f ${len} long: the point ${x} round is there to be tapped`);
      const went = S.goes(6); assert.ok(Math.abs(went + 180) < 0.2, `22f ${len} long, tapped ${x} round: it turned by ${went}`);
      assert.ok(!S.parts.play.getPlay() && S.lies() < 1e-6, 'and rests');
    }
    assert.ok(tap(0)); const part = S.goes(0.4); assert.ok(tap(len)); const rest = S.goes(8);
    assert.ok(Math.abs(part + rest + 360) < 0.4, `22f ${len} long, tapped twice: ${part} and ${rest}`); void G;
  }
});

test('Shift stops it where a point of 22f stands at the top, below or to a side; and on the others, which have none, it goes free', () => {
  for (const len of LENGTHS) for (const [sig, many] of [['ff', 0], ['fx', 0], ['f*', 0], ['22f', 16]]) {
    const S = on(sig, len), { cx, cy } = S.G(), stops = S.parts.pick.turnStops(cx, cy);
    assert.equal(stops.length, many, `${sig} ${len} long: ${stops.length} stops`);
    for (const { by, of } of stops) {
      const { rings, rows } = S.parts.pick.turnSign(of, by, cx, cy), places = [...rings, ...rows.flat()];
      assert.ok(places.length > 0, `${sig} ${len} long: what stands there at ${by} is shown`);
      // (straight above the middle, below it or beside it)
      for (const [x, y] of places) assert.ok(Math.min(Math.abs(x - cx), Math.abs(y - cy)) < 0.6, `${sig} ${len} long, turned by ${by}: ${x}, ${y}`);
    }
    const all = stops.map(({ by }) => ((by / DEG) % 360 + 360) % 360).sort((a, b) => a - b); if (many) assert.ok(all.every((v, i) => !i || Math.abs(v - all[i - 1] - 360 / many) < 1e-3), `${sig} ${len} long: ${all}`);
  }
});

test('a place of Reload\'s list comes to the top of the ring, and the surface lies along its waist as it did', () => {
  eachTube((S, what) => {
    for (const pt of specialPointsOf(S.m)) {
      const target = findSpecialTarget(S.m, pt, null); if (!target) continue;
      S.parts.camera.moveStep({ S: target.S }, 0, true, true); S.frames(3);
      assert.ok(S.lies() < 1e-6, `${what}, ${pt.id}: the line is ${S.lies()} off`);
    }
  });
});

test('a hand that takes hold while it goes has it, and it goes on from there', () => {
  eachTube((S, what) => {
    S.parts.play.goOn(true); S.goes(2);
    const lift = drag(S, S.at(40, 0.7), S.at(95, 0.7), { pointerType: 'mouse' }); lift(); S.goes(3);
    assert.ok(S.goes(2) < -3 && S.lies() < 1e-6, `${what}: it goes on, ${S.lies()} off its line`);
  }, [2.4, 5]);
});
test.after(() => setRingRound(2.4));
