// The legs of a way of Play (src/play-legs.js): at speed 1 Play goes from one place to the next one like it in a period of the print, and is there as the print is in bloom.
//
// His note of Sun 27 Dec 2026, 20:27, of ∗642's Jets: "If I go at speed one and I select the dot to go to the next six center, the time to get to it at speed one should be exactly one period … when I have the
// flower blooming, I want every time I switch, it switches from one to another, and they both bloom in the center of the screen". And before that, 16 Dec: "1x means the period of the animation would also
// correspond to the period of traversing the generator fully", and 17 Dec: "it should rotate at the same speed regardless of zoom".
//
// The class (principle 0): every way that Play can be given and that comes back on itself, each dot of the dial that lies on a line and each way of the list, over the surfaces of the catalogue, from each kind of
// point in the middle; with no assignment of "Time + Color", with halves, thirds, quarters and sixths of the period, and with time turned round.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, pointsOf, kindsOf, bring, far } from './support/play-rig.js';
import { timesOf } from './support/times-of.js';
import { precoded } from '../tools/jets-list.mjs';
import { applyView } from '../src/model.js';
import { ORIGIN, apply, slide } from '../src/hyp.js';
import { norm3 } from '../src/gl-math.js';
import { stepSphere } from '../src/sphere.js';
import { baseFluidDomain, buildFluidDomain, tcPlaceOf, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcLocate } from '../src/tc-kernel.js';
import { TC_PERIOD, tcClear, tcFresh, tcParse, tcSet } from '../src/tc-store.js';
import { buildJets, jetLook, setJetLook } from '../src/jets.js';
import { jetBloom, jetFlash, jetPackets } from '../src/jet-packets.js';
import { createPageTact } from '../src/page-tact.js';
import { PLAY } from '../src/play-numbers.js';
import { sphereChartsFor, sphereSubtype } from '../src/sphere-chart.js';
import { DEVICES } from '../tools/lib/devices.mjs';

/** Every so many of a list. */
const some = (list, n) => list.filter((_, i) => i % n === 0);
const mod1 = (x) => x - Math.floor(x);
/** How far a time is from the nearest of a round of `every`, with its sign. */
const off = (x, every = TC_PERIOD) => every * (mod1(x / every + 0.5) - 0.5);

/** The part of its round in which the print of these tests is in bloom at home. */
const FULL = 0.2;
/** A surface with the assignment `text` on, and a print beside it that is in bloom by it, on a clock that the test turns. */
function withTime(sig, text = '', more = {}) {
  const now = { t: 0 }, print = { tc: null, mark: 0 };
  const beats = () => print.tc?.beats ?? 1, getTact = () => ({ tc: print.tc, beats: beats(), now: now.t, bloomAt: (_, v) => ({ every: TC_PERIOD, at: TC_PERIOD * (v ? (beats() * v.t) / print.tc.m + (v.r ? -FULL : FULL) : FULL) }) });
  const rig = createPlayRig(sig, { ...more, deps: { getTact, tactMark: () => print.mark, getPageBase: () => baseFluidDomain(rig.m), ...more.deps } });
  const put = (next) => {
    tcClear();
    if (next) tcSet({ ...tcFresh(), sig: tcSigOf(rig.m), ...tcParse(next) });
    print.tc = next ? tcPlanOn(rig.m, baseFluidDomain(rig.m))?.tc ?? null : null; print.mark++;
    if (next) assert.ok(print.tc, `${sig} takes ${next}`);
  };
  put(text);
  return { ...rig, sig, now, put, plan: () => print.tc };
}

const go = ({ ctrl }, dir, rate = 1) => { ctrl.setPath({ rate, dir }, true); assert.equal(ctrl.goOn(true), true); return ctrl.getPlay(); };
/** The ways of a view: the dots that lie on a line, and the list. */
const waysOf = ({ ctrl }) => [...ctrl.pathLineTicks(), ...ctrl.pathWays().map((w) => w.id)];
/** A turn, after which the picture stands as it stood. */
const isTurning = (q) => !!(q.horo || q.orbit || q.spin || (q.axis && (q.len < 6.28 || Math.hypot(q.axis[0], q.axis[1]) < 1e-6)));
/** The middle of the picture stands on the way itself, so that a point there is one of its places. */
const isOnWay = (q) => Math.abs(q.F ? apply(q.Fi, ORIGIN)[1] : q.axis ? q.axis[2] : 0) < 1e-6;

/** A glide of a flat surface whose axis runs beside the middle: it takes the point there to the other side of it. */
const isBeside = ({ t, p, genLen }) => !!(t && p && genLen > 0) && Math.abs(p[0] * t[1] - p[1] * t[0]) > 1e-6;

test('a leg ends at the next point like the one in the middle, and at none before it: along the dots and the ways of the list, over the catalogue', () => {
  const seen = { H: 0, E: 0, S: 0 }; let uneven = 0, h = 0;
  for (const sig of precoded()) for (const { id } of kindsOf(createPlayRig(sig).m).slice(0, 3)) {
    const rig = createPlayRig(sig), { m, ctrl } = rig;
    if (m.kind === 'H' && h++ % 4) continue;
    bring(m, kindsOf(m).find((x) => x.id === id).p);
    for (const dir of some(waysOf(rig), 2)) {
      const q = go(rig, dir), L = q.legs, what = `${sig}, ${id} in the middle, ${dir}`, isThere = () => pointsOf(m, 1).some((c) => c.id === id && far(m, c.p) < 2e-3);
      if (!L.list || isTurning(q) || !isOnWay(q) || isBeside(q) || L.left > 4 || !isThere()) continue;
      const n = Math.ceil(L.left / 0.03);
      for (let k = 1; k <= n; k++) { ctrl.playStep(q, L.left / n); if (k > 1 && k < n - 1) assert.ok(!isThere(), `${what}: one was there after ${((k * L.left) / n).toFixed(3)} of ${L.left.toFixed(3)}`); }
      assert.ok(isThere(), `${what}: none is there after ${L.left}`);
      seen[m.kind]++; if (L.list.length > 1 && Math.abs(L.list[0].way - L.list[1].way) > 1e-3) uneven++;
      ctrl.stopPlay(); bring(m, kindsOf(m).find((x) => x.id === id).p);
    }
  }
  assert.ok(seen.H > 40 && seen.E > 100 && seen.S > 10 && uneven > 0, `${JSON.stringify(seen)} legs, ${uneven} of them where two distances come by turns`);
});

test('there is a leg to each place like the first in the whole length of a way, however long that is: as a surface opens, and with a point in the middle', () => {
  // (until the night of 27 Dec the next place was looked for in one picture, as wide as 400 points, and no farther than the first that was found: of 783 dots, as the surfaces open, 80 led over a six-center or its like between two legs, with its flower shut)
  const mod = (x, len) => ((x % len) + len) % len, seen = { dots: 0, long: 0, past: 0 };
  for (const [sig, mid] of [['642'], ['245'], ['552'], ['237'], ['335'], ['337'], ['2*22'], ['22*'], ['3*3'], ['*632'], ['*237', 'k1'], ['*335', 'k1'], ['*433', 'k2'], ['3333', 'f0'], ['23i', 'f0']]) {
    const make = () => { const rig = createPlayRig(sig); if (mid) bring(rig.m, kindsOf(rig.m).find((x) => x.id === mid).p); return rig; };
    for (const dir of make().ctrl.pathLineTicks()) {
      const rig = make(), { m, ctrl } = rig, q = go(rig, dir), L = q.legs, what = `${sig}, ${mid || 'as it opens'}, ${dir}`;
      if (!L.list || !Number.isFinite(q.legs.left)) continue;
      // every point beside the way, by how far on it comes (the length of the way, in steps), and how far beside the way it lies
      const place = (c) => { if (!q.F) return { at: -(c.p[0] * q.t[0] + c.p[1] * q.t[1]), off: c.p[0] * q.t[1] - c.p[1] * q.t[0] }; const o = apply(q.Fi, ORIGIN), y = apply(q.Fi, c.p); return { at: Math.atanh(o[0] / o[2]) - Math.atanh(y[0] / y[2]), off: Math.asinh(y[1]) }; };
      const all = [], n = Math.ceil(q.len / 0.8); for (let k = 0; k <= n; k++) { for (const c of pointsOf(m, 1.55)) { const { at, off } = place(c); if (Math.abs(at) < 0.5 && Math.abs(off) < 0.99) all.push({ id: c.id, off, at: mod(at + k * (q.len / n), q.len) }); } ctrl.playStep(q, q.len / n); }
      let to = L.left; const ends = L.list.map((_, i) => { if (i) to += L.list[(L.k + i) % L.list.length].way; return mod(to, q.len); }), near = (a, b) => Math.min(mod(a - b, q.len), mod(b - a, q.len)) < 5e-3;
      const first = all.filter((c) => near(c.at, ends[0])).sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
      if (!first.length || q.genLen > 0) continue;
      // (it is told by the first leg which point it goes by: then there is a leg to each of its kind that is as far beside the way, on that side)
      const like = (c, d) => c.id === d.id && Math.abs(c.off - d.off) < 2e-4;
      const fits = first.some((d) => { const on = all.filter((c) => like(c, d)); return on.every((c) => ends.some((e) => near(e, c.at))) && ends.every((e) => on.some((c) => near(e, c.at))); });
      assert.ok(fits, `${what}, ${q.len.toFixed(2)} long: legs to ${ends.map((x) => x.toFixed(2)).join(' ')}, and ${first.map((d) => `${d.id} at ${all.filter((c) => like(c, d)).map((c) => c.at.toFixed(2)).sort().join(' ')}`).join('; ')}`);
      seen.dots++; if (q.len > 8) seen.long++; if (Math.abs(first[0].off) > 0.15) seen.past++;
    }
  }
  // (the dial is about the nearest center since the evening of 30 Dec, and by the number alone, as a link has it, a few of its dots lead by none from here: test/play-onto.test.js has them pressed)
  assert.ok(seen.dots > 140 && seen.long > 40 && seen.past > 10, JSON.stringify(seen));
});

/** The parts of the period by which the copies round the middle are late, at so many places of a ring, each as `t` or `tr`; and `by` later. */
function ringOf(rig, by = 0, n = 180, r = 0.07) {
  const tc = rig.plan(), { m } = rig;
  return Array.from({ length: n }, (_, k) => {
    const a = (2 * Math.PI * (k + 0.37)) / n, x = r * Math.cos(a), y = r * Math.sin(a), p = m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : m.kind === 'S' ? norm3([x, y, 1]) : [x, y, 1];
    const v = tc.vals[tcLocate(tc, tcPlaceOf(m, tc, p)).vi], late = (v.t + by) % tc.m;
    return late + (v.r ? 'r' : '');
  });
}
/** That ring as its parts in order, and whether two of them are one ring that is turned, or seen in a mirror. */
const partsOf = (ring) => ring.filter((x, i) => x !== ring[(i + ring.length - 1) % ring.length]);
function sameRing(a, b) {
  const A = partsOf(a), B = partsOf(b), n = A.length;
  if (!n || !B.length) return n === B.length && a[0] === b[0];
  return n === B.length && [B, B.slice().reverse()].some((R) => R.some((_, s) => A.every((x, i) => x === R[(i + s) % n])));
}

test('after the time of a leg the print round the middle is what it was before: halves, thirds, quarters and sixths of the period and time turned round, by the group\'s own account; and a turn takes one period', () => {
  const seen = { slides: 0, turns: 0, turned: 0, late: 0 };
  for (const sig of some(precoded(), 6)) {
    const plain = createPlayRig(sig).m;
    if (plain.kind === 'B') continue;
    for (const text of timesOf(plain)) for (const { id } of kindsOf(plain).slice(0, 2)) {
      const rig = withTime(sig, text), { m, ctrl } = rig;
      bring(m, kindsOf(m).find((x) => x.id === id).p);
      for (const dir of some(waysOf(rig), 4)) {
        const q = go(rig, dir), L = q.legs, what = `${sig} ${text}, ${id} in the middle, ${dir}`;
        if (!L.list || (!isTurning(q) && !isOnWay(q)) || L.left > 4) { ctrl.stopPlay(); continue; }
        const was = ringOf(rig), { time } = L.list[L.k], shortest = L.list.every(({ way }) => way >= L.list[L.k].way - 1e-6), parts = (time * rig.plan().m) / TC_PERIOD;
        for (let k = 0, n = Math.ceil(L.left / 0.1); k < n; k++) ctrl.playStep(q, L.left / n);
        if (shortest) assert.ok(time > TC_PERIOD / 2 - 1e-6 && time < 1.5 * TC_PERIOD - 1e-6, `${what}: ${time} s`);
        // (a turn takes one period, whatever it costs in time: his words of 16 Dec, and as Orbiflow Mini has it)
        if (isTurning(q)) { assert.ok(Math.abs(time - TC_PERIOD) < 1e-6 && Number.isNaN(L.bloom), `${what}: ${time} s for a turn`); seen.turns++; } else {
          const later = was.map((x) => ((Math.round(parseInt(x, 10) + parts)) % rig.plan().m) + (x.includes('r') ? 'r' : ''));
          if (sameRing(ringOf(rig), later)) seen.slides++;
          else {
            // (no time puts the two in step: the way there turns time round)
            assert.ok(text.includes('r') && Math.abs(time - TC_PERIOD) < 1e-6 && Number.isNaN(L.bloom), `${what}: after ${time} s it finds ${partsOf(ringOf(rig))} for ${partsOf(later)}`); seen.turned++;
          }
        }
        if (Math.abs(parts % rig.plan().m) > 1e-6) seen.late++;
        ctrl.stopPlay(); bring(m, kindsOf(m).find((x) => x.id === id).p);
      }
    }
  }
  assert.ok(seen.slides > 60 && seen.turns > 20 && seen.turned > 5 && seen.late > 25, JSON.stringify(seen));
});

test('a flat picture that a hand has pulled by whole steps of its pattern is the same picture, and every way goes there as it goes where the surface opens', () => {
  // (a way that leads over no point goes by the steps of the group along it, whose list ended two pieces out. Three steps away Play went twice as fast along the glides of 4∗2 and up and down on 22×: 4 units in a period for 2. Found by a second reader, Tue 29 Dec 2026)
  let ways = 0;
  for (const sig of ['o', 'xx', '*x', 'ix', '2*i', '22x', '4*2', '22*', '**', '2222', 'ii']) {
    const told = (steps) => {
      const rig = createPlayRig(sig), { m, ctrl } = rig, d = baseFluidDomain(m), V = m.st.view, [x, y] = [0, 1].map((i) => steps * (d.e1[i] + (d.frieze ? 0 : d.e2[i])));
      rig.movePattern([0, 0], [V[0] * x + V[1] * y, V[3] * x + V[4] * y]);
      return waysOf(rig).map((dir) => { const { legs } = go(rig, dir), out = `${dir}: ${legs.list ? legs.list.map(({ way, time }) => `${way.toFixed(3)} in ${time.toFixed(2)} s`).join(', ') : 'none'}`; ctrl.stopPlay(); return out; });
    };
    const here = told(0);
    for (const steps of [1, 3, -7]) { assert.deepEqual(told(steps), here, `${sig}, ${steps} steps away`); ways += here.length; }
  }
  assert.ok(ways > 250, `${ways} ways`);
});

test('a way that leads over no point goes by its own slide, or by its glide, which leaves the picture as in a mirror: the print is as it was at every place of it after the time of a leg', () => {
  const seen = { slides: 0, glides: 0, late: 0 };
  for (const sig of ['o', 'oo', 'xx', '*x', 'ix', '2*i', '22x', '4*2', '22*', 'xxx', '3x', 'o3']) for (const text of ['', ...timesOf(createPlayRig(sig).m).filter((x) => !x.includes('r'))]) {
    const rig = withTime(sig, text), { m, ctrl } = rig, tc = rig.plan(), parts = ({ time }) => (tc ? Math.round((time * tc.m) / TC_PERIOD) : 0);
    const lateAt = (p) => (tc ? tc.vals[tcLocate(tc, tcPlaceOf(m, tc, p)).vi].t : 0), at = (x, y) => (m.kind === 'H' ? [x, y, Math.hypot(1, x, y)] : [x, y, 1]);
    for (const dir of waysOf(rig)) {
      const q = go(rig, dir), L = q.legs, what = `${sig} ${text} ${dir}`;
      if (!L.list || isTurning(q) || Number.isFinite(L.bloom) || L.list[0].way > 5) { ctrl.stopPlay(); continue; }
      const places = Array.from({ length: 40 }, (_, i) => at(0.5 * Math.sin(2.4 * i) * Math.sqrt((i + 1) / 40), 0.5 * Math.cos(2.4 * i) * Math.sqrt((i + 1) / 40))), was = places.map(lateAt), { way, time } = L.list[0];
      const mirrored = (p) => { if (q.F) { const [x, y, z] = apply(q.Fi, p); return apply(q.F, [x, -y, z]); } const [tx, ty] = q.t, [ax, ay] = q.p || ORIGIN, off = 2 * ((p[1] - ay) * tx - (p[0] - ax) * ty); return at(p[0] + off * ty, p[1] - off * tx); };
      for (let k = 0, n = Math.ceil(way / 0.1); k < n; k++) ctrl.playStep(q, way / n);
      const wrong = (seenAt) => places.filter((p, i) => tc && lateAt(seenAt(p)) !== (was[i] + parts(L.list[0])) % tc.m).length, isSlide = pointsOf(m, 1).length === 0 || Math.abs(way - q.len) < 1e-6;
      assert.ok(Math.min(wrong((p) => p), wrong(mirrored)) <= 2, `${what}: after ${way} in ${time} s ${wrong((p) => p)} of 40 places are wrong, and ${wrong(mirrored)} seen in a mirror`);
      if (wrong((p) => p) > 2) seen.glides++; else if (isSlide) seen.slides++;
      if (tc && parts(L.list[0]) % tc.m) seen.late++;
      ctrl.stopPlay();
    }
  }
  assert.ok(seen.slides > 40 && seen.glides > 5 && seen.late > 20, JSON.stringify(seen));
});

/**
 * Play goes `secs` seconds along `dir`, and the print's clock with it. → { comes, paces }: each time that a point of the kind `id` stands in the middle, or no farther from it than `within` as it goes past, found on the picture itself and not told by Play, { t, at (its place), late: how
 * long after the bloom of its own copy }; and Play's pace in every frame.
 */
function film(rig, dir, { secs = 40, rate = 1, id, within = 0.5 } = {}) {
  const q = go(rig, dir, rate), { m, now } = rig, comes = [], paces = [], EVERY = 6;
  let last = [];
  rig.run(Math.round(secs * 60), (i) => {
    if (i % EVERY === 0) {
      const near = pointsOf(m, 1).filter((c) => c.id === id).map((c) => ({ c, d: far(m, c.p) })).sort((a, b) => a.d - b.d)[0];
      last = [...last.slice(-2), { t: now.t, d: near?.d ?? 9, p: near?.c.p }];
      const [a, b, c] = last;
      if (c && b.d < within && b.d <= a.d && b.d < c.d) {
        // (it goes straight through the middle, or past it: the squares of the distances on either side say when)
        const t = b.t + ((b.t - a.t) / 2) * ((a.d ** 2 - c.d ** 2) / (a.d ** 2 - 2 * b.d ** 2 + c.d ** 2)), tc = rig.plan(), y = [c.p[0] + 0.004, c.p[1] + 0.003], v = tc && tc.vals[tcLocate(tc, tcPlaceOf(m, tc, m.kind === 'H' ? [...y, Math.hypot(1, ...y)] : [...y, 1])).vi];
        comes.push({ t, late: off(t - TC_PERIOD * (v ? (tc.beats * v.t) / tc.m + (v.r ? -FULL : FULL) : FULL)) });
      }
    }
    now.t += 1 / 60; paces.push(q.v);
  });
  return { q, comes, paces };
}
const HIS = '0_-1.1874803101_1.5144306439_-0.2689554741', HIS_TIME = 'c2.0.0.1_t2.0.0.1';

test('Sun 27 Dec 2026, 20:27, ∗642 at speed 1: each six-center comes to the middle as it is in bloom there, a period after the last one, or half a period where "Time + Color" has it bloom by halves', () => {
  for (const [sig, text, dir, id, { view = '', every, secs = 60, start = 0, rate = 1, open = false }] of [
    ['*642', HIS_TIME, 300, 'k0', { view: HIS, every: 3 }], ['*642', HIS_TIME, 300, 'k0', { every: 3, start: 2 }], ['*642', '', 300, 'k0', { every: 6 }], ['*642', '', 'mirror.0', 'k0', { every: 6, start: 4 }],
    ['632', 't3.1.2', 0, 'f0', { start: 5 }], ['333', 't3.1.0', 30, 'f0', { start: 1 }], ['*632', '', 30, 'f0', { every: 6 }], ['442', 't4.1.1', 45, 'f0', { start: 1 }], ['2*i', 't2.1.0', 0, 'f0', {}],
    // (as they open, where the way leads past the centers: each is in bloom as it passes the middle)
    ['*632', '', 0, 'f0', { every: 6, open: true, start: 3 }], ['442', '', 0, 'f0', { every: 6, open: true }], ['*632', 't2.1.0.1', 0, 'f0', { every: 6, open: true, start: 2 }], ['*642', '', 300, 'k0', { every: 12, rate: 0.5, secs: 100, start: 3 }],
    // (time by itself moves the colours, n-1228-182757: a flower opens with each beat, in the next colour, and Play goes from one to the next in a beat. Half of the period and one of two colours on is then nothing: they open together. Of three colours half
    // of the period is a beat and a half, and they open by halves again)
    ['*642', 'g0.1_c2', 300, 'k0', { every: 6 }], ['*642', 'g0.1_c2.0.0.1_t2.0.0.1', 300, 'k0', { view: HIS, every: 6, start: 2 }], ['*642', 'g0.1_c3_t2.0.0.1', 300, 'k0', { every: 3, start: 1 }], ['632', 'g0.1_c2_t3.1.2', 0, 'f0', { start: 5 }],
    ['333', 'g0.1_c3_t3.1.0', 30, 'f0', { every: 6, start: 1 }], ['442', 'g0.1_c2_t4.1.1', 45, 'f0', { start: 1 }], ['*642', 'g0.1_c4', 300, 'k0', { every: 12, rate: 0.5, secs: 100, start: 3 }],
  ]) {
    const rig = withTime(sig, text), what = `${sig} ${text} ${dir} at ${rate}`;
    if (view) applyView(rig.m, view); else if (!open) bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p);
    rig.now.t = start;
    const { q, comes, paces } = film(rig, dir, { id, secs, rate, within: open ? 1 : 0.5 }), own = (q.legs.list[0].way / q.legs.list[0].time) * rate, later = comes.slice(3), told = comes.map(({ t, late }) => `${t.toFixed(2)} (${late.toFixed(2)})`).join(' ');
    assert.ok(later.length >= 3, `${what}: ${told}`);
    for (const { late } of later) assert.ok(Math.abs(late) < 0.03, `${what}: in bloom as it comes, from the fourth on: ${told}`);
    for (let i = 1; i < later.length; i++) { const gap = later[i].t - later[i - 1].t; assert.ok(Math.abs(every ? gap - every : off(gap, (q.legs.list[0].time / rate))) < 0.03, `${what}: ${gap} s apart; ${told}`); }
    // (faster or slower by no more than a third on the way there, with no jump, and then as even as can be)
    const going = paces.slice(1);
    assert.ok(Math.min(...going) > 0.666 * own && Math.max(...going) < 1.334 * own, `${what}: ${Math.min(...going) / own} to ${Math.max(...going) / own} of its own pace`);
    assert.ok(going.every((v, i) => !i || Math.abs(v / going[i - 1] - 1) < 0.02), `${what}: a jump of its pace`);
    const end = going.slice(-600); assert.ok(end.every((v) => Math.abs(v / own - 1) < 2e-3), `${what}: ${Math.min(...end) / own} to ${Math.max(...end) / own} at the end`);
  }
});

test('where two distances come by turns, as at the mirror\'s corner of odd order, each takes a period, and each is in bloom as it comes', () => {
  const rig = withTime('*732'); bring(rig.m, kindsOf(rig.m).find((x) => x.id === 'k0').p); rig.now.t = 1;
  const { q, comes } = film(rig, 90, { id: 'k0', secs: 150 }), { list } = q.legs, [a, b] = list.slice().sort((x, y) => x.way - y.way);
  assert.equal(list.length, 2);
  assert.ok(Math.abs(a.time - 6) < 1e-6 && Math.abs(b.time - 6) < 1e-6 && b.way / a.way > 1.5 && b.way / a.way < 2, JSON.stringify(list));
  assert.ok(comes.length > 10 && comes.slice(5).every(({ late }) => Math.abs(late) < 0.05), JSON.stringify(comes));
});

test('where they come at very unlike distances the far one takes a period more: no leg is more than twice as fast as another, and Play is there on time at the end of the short ones too', () => {
  // (∗23∞ in the band went 1.09 and 4.45 by turns, each in five seconds: it came to the end of the short one up to a second and a half too soon, for it had not slowed down yet)
  let seen = 0;
  for (const [sig, mid, chart = ''] of [['*23i', '', 'band'], ['*237', 'k1'], ['*335', 'k1'], ['*433', 'k2'], ['*552', 'k1'], ['237', 'f1']]) {
    const make = () => { const rig = withTime(sig, '', { chart }); if (mid) bring(rig.m, kindsOf(rig.m).find((x) => x.id === mid).p); return rig; };
    let some = 0;
    for (const dir of make().ctrl.pathLineTicks()) {
      const rig = make(), q = go(rig, dir), list = q.legs?.list ?? [], ways = list.map(({ way }) => way), paces = list.map(({ way, time }) => way / time), what = `${sig} ${chart} ${dir}`;
      if (!(Math.max(...ways) > 2.2 * Math.min(...ways)) || some++ > 2) continue;
      assert.ok(Math.max(...paces) < 2.001 * Math.min(...paces), `${what}: ${JSON.stringify(list)}`);
      const lates = []; let end, bloom;
      rig.run(60 * 150, () => { const L = q.legs; if (end !== undefined && L.end !== end) lates.push(off(rig.now.t - bloom)); if (L.end !== undefined) ({ end, bloom } = L); rig.now.t += 1 / 60; });
      assert.ok(lates.length > 5 && lates.slice(4).every((x) => Math.abs(x) < 0.2), `${what}, ${JSON.stringify(list)}: ${lates.map((x) => x.toFixed(2)).join(' ')}`); seen++;
    }
  }
  assert.ok(seen > 6, `${seen} such ways`);
  // (nor does the pace leap where the first leg ends while Play is still setting out: 2∗2 on Lee's triangle at eight times, from 12.5 to 6.4 in one picture)
  const rig = withTime('2*2', '', { chart: 'lee' }), q = go(rig, 270, 8), paces = []; rig.run(60, () => { paces.push(q.v); rig.now.t += 1 / 60; });
  // (3 in a hundred till Wed 30 Dec 2026: then the far one took 0.87 s and the near one 0.54, where each has 0.75)
  assert.ok(new Set(q.legs.list.map(({ way, time }) => (way / time).toFixed(3))).size > 1 && paces.slice(2).every((v, i) => Math.abs(v / paces[i + 1] - 1) < 0.05), paces.map((v) => v.toFixed(2)).join(' '));
});

test('a leg that is late by a half or a third of the period and more than twice as fast as the slowest takes a whole one more; every other way of the catalogue keeps its times', () => {
  const legs = (sig, text, dir, id = '') => { const rig = withTime(sig, text); if (id) bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); return go(rig, dir ?? rig.ctrl.pathLineTicks()[0]).legs.list.map(({ way, time }) => `${way.toFixed(2)} in ${Math.round(100 * time) / 100}`); };
  // (∗332 from three to three: 110 degrees the near way, and 250 once round its back, which had taken 3 s too)
  assert.deepEqual(legs('*332', 't2.1.1.1', null, 'f0').slice(0, 2).sort(), ['1.91 in 3', '4.37 in 9']);
  // (on the hyperbolic plane since Wed 30 Dec 2026: ∗552 with halves went the far one 2.5 times as fast as the near one, 4.19 in 3 s; 335 with thirds one of 3.82 in 4; and on ∗335 with halves it was a near one, 2.87 in 3 beside 3.82 in 9)
  for (const dir of ['mirror.0', 'mirror.1']) assert.deepEqual(legs('*552', 't2.1.1.1', dir).slice(0, 2).sort(), ['1.68 in 3', '4.19 in 9'], dir);
  assert.deepEqual(legs('335', 't3.0.1', 133).sort(), ['2.87 in 6', '2.87 in 6', '3.82 in 10', '3.82 in 8']);
  assert.deepEqual(legs('*335', 't2.1.1.1', 22, 'k0').sort(), ['2.87 in 6', '2.87 in 9', '3.82 in 6', '3.82 in 9']);
  // (and those that are less unlike have the times that they had: a period, and what the next flower is late by)
  assert.deepEqual([legs('*732', '', 90, 'k0'), legs('*532', '', 71, 'f0').slice(0, 2), legs('*237', '', 'mirror.0').slice(0, 2)].map((list) => list.map((x) => x.replace(/.* in /, ''))), [['6', '6'], ['6', '6'], ['6', '6']]);
  let ways = 0, unlike = 0;
  for (const sig of some(precoded(), 5)) for (const text of ['', ...timesOf(createPlayRig(sig).m)]) { const rig = withTime(sig, text); for (const dir of waysOf(rig)) { const paces = (go(rig, dir).legs.list ?? []).map(({ way, time }) => way / time), most = Math.max(...paces) / Math.min(...paces); rig.ctrl.stopPlay(); if (!paces.length) continue; assert.ok(most < 2.01, `${sig} ${text} ${dir}: ${most}`); ways++; if (most > 1.01) unlike++; } }
  assert.ok(ways > 500 && unlike > 20, `${ways} ways, ${unlike} of them with unlike legs`);
});

/**
 * Play goes along `dir` at `rate` for so long that it has found its step, and then for `more` seconds or some three legs. → of each leg that ends then: { took, ask, late, miss }: how long it was, how long it should be, how long after the bloom of its copy it ends, and how far from the middle the nearest center of the kind `id`
 * stands then in the picture itself; and the greatest change of the pace from one picture to the next, a part of it.
 */
function beats(rig, dir, rate, { id = null, more = 20, every = TC_PERIOD } = {}) {
  const q = go(rig, dir, rate), speed = Math.abs(rate) === 0.33 ? 1 / 3 : Math.abs(rate), { m, now } = rig, out = [], longest = Math.max(...q.legs.list.map(({ time }) => time)) / speed, settled = Math.max(26, 5 * longest), secs = Math.max(more, 3.5 * longest);
  let t = 0, was = { end: undefined }, last = NaN, most = 0;
  const from = now.t;
  rig.run(Math.round((settled + secs) * 60), () => {
    const { end, bloom, list, k } = q.legs;
    if (was.end !== undefined && end !== was.end) {
      // (it was there within the last picture: the pace says when)
      const past = Math.max(0, was.done - was.end) / was.v, at = t - 1 / 60 - past, near = id ? Math.min(9, ...pointsOf(m, 1).filter((c) => c.id === id).map((c) => far(m, c.p))) : 0;
      if (at > settled) out.push({ took: at - last, ask: was.ask, late: off(from + at - was.bloom, every), miss: Math.max(0, near - ((t - at) * q.v)) });
      last = at;
    }
    if (t > settled && was.v) most = Math.max(most, Math.abs(q.v / was.v - 1));
    was = { end, bloom, done: q.done, v: q.v, ask: list[k].time / speed }; t += 1 / 60; now.t = from + t;
  });
  return { q, out, most };
}
/** So much of its pace Play may win or lose from one picture to the next, at each speed: at 8 it goes from the least to the most and back in a second and a half. */
const SOFT = { 0.5: 0.02, 1: 0.022, 2: 0.027, 4: 0.045, 8: 0.09 };

test('n-1227-202729, at every speed: "the time to get to it at speed one should be exactly one period", and at 4 a fourth of it: each next center comes after its leg\'s time over the speed, to within a picture, also where two distances come by turns, both ways; and the pace goes over softly', () => {
  // (until Wed 30 Dec 2026 the fives of ∗532 came 1.73 and 1.07 s apart at speed 4, for 1.5, and the sevens of ∗732 1.71 and 1.16. Every way whose two distances are unlike was so, a thirteenth of all, at every speed but 1)
  const seen = { rides: 0, centers: 0, unlike: 0 };
  for (const [sig, id] of [['*532', 'f0'], ['432', 'f1'], ['332', 'f2'], ['3*2', 'f0'], ['*732', 'k0'], ['*237', 'k1'], ['*335', 'k0'], ['*552', 'k0'], ['2*32', 'k0'], ['*632', 'f1'], ['3*3', 'f0'], ['442', 'f2'], ['*642', 'k0'], ['3333', 'f0']]) {
    const make = (text) => { const rig = withTime(sig, text); bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); return rig; };
    for (const text of ['', timesOf(make('').m)[0]].filter((x) => x !== undefined)) {
      const unlike = (list) => Math.max(...list.map(({ way, time }) => way / time)) > 1.01 * Math.min(...list.map(({ way, time }) => way / time)), ways = make(text), dirs = waysOf(ways).filter((dir) => { const { legs } = go(ways, dir); ways.ctrl.stopPlay(); return legs.list && legs.list.length < 9; }), legsOf = (dir) => { const { legs } = go(ways, dir); ways.ctrl.stopPlay(); return legs.list; };
      const dir = dirs.find((d) => unlike(legsOf(d))) ?? dirs[0];
      for (const rate of [0.5, 1, 2, 4, 8, -4]) {
        const rig = make(text), { q, out, most } = beats(rig, dir, rate, { id: Math.abs(q0(rig, dir)) < 1e-6 ? id : null }), what = `${sig} ${text} ${dir} at ${rate}`;
        assert.ok(out.length >= 2, `${what}: ${out.length} centers`);
        for (const { took, ask, miss } of out) assert.ok(Math.abs(took - ask) < 1 / 60 && miss < 0.02, `${what}: ${took.toFixed(3)} s for ${ask.toFixed(3)}, ${miss.toFixed(3)} from the middle; ${out.map((x) => x.took.toFixed(3)).join(' ')}`);
        assert.ok(most < SOFT[Math.abs(rate)], `${what}: the pace changes by ${most} from one picture to the next`);
        seen.rides++; seen.centers += out.length; if (unlike(q.legs.list)) seen.unlike++;
      }
    }
  }
  assert.ok(seen.rides > 140 && seen.centers > 1500 && seen.unlike > 80, JSON.stringify(seen));
});
/** How far beside the middle the way runs. */
function q0(rig, dir) { const q = go(rig, dir); rig.ctrl.stopPlay(); return q.F ? apply(q.Fi, ORIGIN)[1] : q.axis ? q.axis[2] : 0; }

test('"they both bloom in the center of the screen", at every speed: the print has a clock of its own, so at 2 each second center is open as it comes, at 4 each fourth and at 8 each eighth, whatever moment Play set out at; with his halves half as many, and at a half and a third of the speed each', () => {
  // (at any speed but those under 1 Play found no step till Wed 30 Dec 2026: at 4 the centers of ∗642 came at some moment of their round, now 1.2 s after a bloom, now 0.4 before it, and none need ever have been open)
  let rides = 0;
  for (const [sig, id, dir, text, open] of [
    ['*642', 'k0', 300, '', { 0.33: 1, 0.5: 1, 1: 1, 2: 2, 3: 3, 4: 4, 8: 8 }], ['*642', 'k0', 300, HIS_TIME, { 0.33: 1, 0.5: 2, 1: 1, 2: 4, 4: 8 }], ['*532', 'f0', 71, '', { 0.5: 1, 1: 1, 2: 2, 4: 4, 8: 8 }], ['*732', 'k0', 90, '', { 1: 1, 2: 2, 4: 4 }], ['*22(13)', 'f2', 1, '', { 2: 2, 4: 4 }],
    // (a third less than a period, where the next flower is as much late: at 4 two such ways are a third of a round, and every second one is open)
    ['3333', '', 90, 't3.1.0.0', { 0.5: 3, 1: 1, 2: 3, 4: 2 }],
  ]) for (const [rate, nth] of Object.entries(open)) for (const start of [0.4, 2.9, 4.7]) {
    const rig = withTime(sig, text); if (id) bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); rig.now.t = start;
    const { out, q } = beats(rig, dir, +rate, { more: 8 * nth + 14 / +rate }), full = out.map(({ late }) => Math.abs(late) < 0.03), first = full.indexOf(true), what = `${sig} ${text} ${dir} at ${rate}, from ${start}: ${out.map(({ late }) => late.toFixed(2)).join(' ')}; ${q.legs.list.map(({ time }) => time).join(' ')}`;
    assert.ok(first >= 0 && first < nth, what);
    if (q.legs.list.every(({ time }) => Math.abs(time - q.legs.list[0].time) < 1e-6)) assert.ok(full.every((x, i) => x === ((i - first) % nth === 0)), `every ${nth}: ${what}`);
    rides++;
  }
  assert.ok(rides > 60, `${rides} rides`);
});

test('a dot leads from a center to the next one like it, and not past it: also where the weave knows no line there', () => {
  let dots = 0, lines = 0;
  for (const [sig, id] of [['334', 'f2'], ['3333', 'f0'], ['732', 'f0'], ['2223', 'f3'], ['22222', 'f0'], ['248', 'f1'], ['3*4', 'k0'], ['23x', 'f0'], ['*245', 'k2']]) {
    const rig = createPlayRig(sig), { m, ctrl } = rig, home = () => bring(m, kindsOf(m).find((x) => x.id === id).p);
    home();
    for (const dir of some(ctrl.pathLineTicks(), 2)) {
      const q = go(rig, dir), L = q.legs; dots++;
      if (L?.list && L.left < 6) {
        for (let k = 0, n = Math.ceil(L.left / 0.1); k < n; k++) ctrl.playStep(q, L.left / n);
        assert.ok(pointsOf(m, 1).some((c) => c.id === id && far(m, c.p) < 2e-3), `${sig} ${dir}: none is there after ${L.left}`); lines++;
      }
      ctrl.stopPlay(); home();
    }
  }
  // (over half the catalogue, with a center in the middle, 421 of 977 dots led along a line before that note, and 897 do since)
  assert.ok(lines > 0.7 * dots, `${lines} of ${dots} dots`);
});

test('speed 1 is by the period at any zoom, and by the pixels where nothing comes next: the page\'s own line, an angle on no line, Riemann\'s ball; far in the picture never races', () => {
  for (const [sig, dir, kind] of [['*642', 300, 'k0'], ['*642', 'mirror.0', 'k0'], ['*632', 0, 'f0'], ['2222', 0, 'f0'], ['2*i', 0, null], ['xx', 0, null]]) {
    const rig = createPlayRig(sig); if (kind) bring(rig.m, kindsOf(rig.m).find((x) => x.id === kind)?.p ?? ORIGIN);
    const at = (zoom) => { rig.setZoom(zoom); const { v, legs } = go(rig, dir); return { v, legs }; }, { v, legs } = at(1), { way, time } = legs.list[legs.k];
    assert.ok(Math.abs(v - way / time) < 1e-9 && Math.abs(time - TC_PERIOD) < 1e-9, `${sig} ${dir}: ${way} in ${time} s, ${v}`);
    for (const zoom of [0.6, 3, 8]) assert.ok(Math.abs(at(zoom).v - v) < 1e-9, `${sig} ${dir}: ${v}, and ${at(zoom).v} at ${zoom}`);
  }
  // (in the half-plane, level round the cusp at its infinity, by one step of the cusp; and where the dial's dot leads to the next center though the weave knows no line there)
  const level = createPlayRig('23i', { chart: 'uhp' }), slid = go(level, 0);
  assert.ok(slid.horo && slid.len > 0 && Math.abs(slid.v - slid.len / TC_PERIOD) < 1e-9, `${slid.len} in a period, ${slid.v}`);
  // (how many pixels that is: test/play-pace.test.js)
  const px = (rig) => rig.ctrl.getPlay().v * rig.paintView().originScale;
  for (const [sig, dir, chart] of [['*642', null], ['*642', 17], ['*632', null], ['532', null], ['532', 45], ['442', 0, 'riemann'], ['3333', 7]]) {
    const at = (zoom) => { const rig = createPlayRig(sig, { chart }); rig.setZoom(zoom); return go(rig, dir); }, one = at(1);
    assert.ok(!one.legs?.list && Math.abs(at(4).v / one.v - 0.25) < 1e-9, `${sig} ${dir}: ${one.v}, and at 4 ${at(4).v}`);
  }
  for (const zoom of [8, 100, 1e5]) { const rig = createPlayRig('*642'); rig.setZoom(zoom); go(rig, 300); assert.ok(px(rig) < 1000, `${zoom} times in: ${px(rig)} px a second`); }
});

test('Play goes on at the pace of what is on: another assignment, another speed, a hand that has moved the picture; and time turned round has a period, and no bloom to meet', () => {
  const rig = withTime('*642'), own = () => { const { list, k } = rig.ctrl.getPlay().legs; return list[k].way / list[k].time; };
  go(rig, 300);
  const step = 2 * Math.acosh(Math.cos(Math.PI / 4) / Math.sin(Math.PI / 6)), secs = (n) => rig.run(60 * n, () => { rig.now.t += 1 / 60; });
  assert.ok(Math.abs(rig.ctrl.getPlay().v - step / 6) < 1e-6, `${rig.ctrl.getPlay().v}`);
  secs(2); rig.put(HIS_TIME); secs(3);
  assert.ok(Math.abs(own() - step / 3) < 1e-6 && Math.abs(rig.ctrl.getPlay().v / own() - 1) < 0.34, `with his halves ${own()}, it goes ${rig.ctrl.getPlay().v}`);
  rig.put('t2.r1.0.0'); secs(1);
  assert.ok(Math.abs(own() - step / 6) < 1e-6 && Number.isNaN(rig.ctrl.getPlay().legs.bloom), 'a mirror that turns time round');
  secs(20); assert.ok(Math.abs(rig.ctrl.getPlay().v / own() - 1) < 1e-3, `${rig.ctrl.getPlay().v / own()} of its own pace`);
  // (at four and eight times a way takes less than a second: there the new pace came by and by, in ten seconds and more. In three it has it now, but for what it still goes faster or slower to be in step, and in eight it is)
  for (const rate of [2, 4, 8]) { rig.put(''); rig.ctrl.setPath({ rate, dir: 300 }, true); secs(1); rig.put(HIS_TIME); for (const [n, most] of [[3, 0.34], [5, 0.02]]) { secs(n); assert.ok(Math.abs(rig.ctrl.getPlay().v / (rate * own()) - 1) < most, `at ${rate}, ${n} seconds on after his halves are put on: ${rig.ctrl.getPlay().v} for ${rate * own()}`); } }
  rig.put(''); secs(1); rig.ctrl.setPath({ rate: 2, dir: 300 }, true);
  secs(1); assert.ok(Math.abs(rig.ctrl.getPlay().v / (2 * own()) - 1) < 0.34, 'twice as fast at once');
  rig.ctrl.setPath({ rate: 1, dir: 300 }, true); secs(1);
  // (a hand has pulled it a little further along its line: it is in step again, from one bloom to the next)
  rig.pull(slide(ORIGIN, [0.2, -0.3464101615, Math.hypot(1, 0.2, 0.3464101615)]));
  const { comes } = film(rig, 300, { id: 'k0', secs: 60 });
  assert.ok(comes.length > 6 && comes.slice(4).every(({ late }) => Math.abs(late) < 0.03), JSON.stringify(comes));
});

test('on every sheet of every ball a dot goes: from center to center; and a lap in as many periods as on the others where the ball has none, or the way leads by none', () => {
  // (∗, × and 33, 22, 2×, 3×, 2∗, ∗22 and ∗33 on Mercator's strip: the press on Play threw, and nothing went. And until Mon 28 Dec 2026 the bare sphere, ∗ and × went by the pixels on all three, and those with one axis on Mercator's strip: 100 a second where every other ball went 143 to 234)
  let legs = 0, laps = 0, past = 0;
  for (const sig of [...precoded(), '1', '*', 'x', '33', '2x', '3x', '2*', '*33']) for (const chart of ['peirce', 'mercator', 'lee']) for (const text of ['', 'time']) {
    let rig = createPlayRig(sig, { chart }); if (rig.m.kind !== 'S') continue;
    if (text) { const time = timesOf(rig.m)[0]; if (!time) continue; rig = withTime(sig, time, { chart }); }
    for (const dir of rig.ctrl.pathTicks()) {
      const q = go(rig, dir), what = `${sig} ${text} on ${chart}, ${dir}`, px = q.v * rig.paintView().sphereGeom.S;
      if (q.legs.list) legs++; else {
        const other = createPlayRig('432', { chart }), { way, time } = go(other, dir).legs.list[0];
        assert.ok(Math.abs(q.v - way / time) < 1e-9 && px > 1.2 * PLAY.PX_PER_SEC, `${what}: ${q.v}, ${px} px a second, and 432 goes ${way / time}`); laps++; if (kindsOf(rig.m).length) past++;
      }
      rig.run(3); rig.ctrl.stopPlay();
    }
  }
  assert.ok(legs > 200 && laps > 75 && past > 15, `${legs} with legs, ${laps} by laps, ${past} of them on a ball that has centers`);
});

/** The balls of the catalogue, and those with one axis or none that it leaves out. */
const balls = () => [...new Set([...precoded(), '1', '*', 'x', '22', '33', '55', '*22', '*33', '*44', '2x', '3x', '2*', '3*', '4*', '224', '*224', '2*3', '2*4'])].filter((sig) => createPlayRig(sig).m.kind === 'S');
const angle = (p, q) => Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
/** By the ball's own group: how near a center of the highest order has another like it; once round where it is alone, or there is none; and × is like itself at its back. */
function apartBy({ st, ...m }) {
  const kinds = kindsOf({ st, ...m }), V = st.view;
  if (!kinds.length) return st.key === 'x' ? Math.PI : 2 * Math.PI;
  return Math.min(2 * Math.PI, ...kinds.filter(({ order }) => order === kinds[0].order).flatMap(({ p }) => {
    const own = [0, 1, 2].map((i) => V[i] * p[0] + V[i + 3] * p[1] + V[i + 6] * p[2]);
    return st.group.map(({ M }) => angle(own, [0, 3, 6].map((i) => M[i] * own[0] + M[i + 1] * own[1] + M[i + 2] * own[2])));
  }).filter((x) => x > 1e-6));
}
/** So many centers of a ball stand at the end of the axis of the slide q, by whose turn the picture is itself. */
const aboutOf = ({ m }, { axis }) => pointsOf(m).find(({ p }) => Math.min(angle(p, axis), Math.PI - angle(p, axis)) < 0.03)?.order ?? 1;

test('Mon 28 Dec 2026, 13:42, one bare sphere at speed 4, "it\'s very slow": a dot turns it once round in the time that Spin does, and the page\'s own line goes as many pixels a second as everywhere', () => {
  // (he had gone from Spin, 240 degrees a second, to the dot at 0, which went 54, five seconds before he spoke)
  const rig = createPlayRig('1', { W: 1331, H: 900 }), turnOf = (dir, rate) => (2 * Math.PI) / go(rig, dir, rate).v;
  for (const rate of [1, 4]) for (const dir of rig.ctrl.pathTicks()) assert.ok(Math.abs(turnOf(dir, rate) - turnOf('spin', rate)) < 1e-9 && Math.abs(turnOf(dir, rate) - TC_PERIOD / rate) < 1e-9, `${dir} at ${rate}: once round in ${turnOf(dir, rate)} s, and Spin in ${turnOf('spin', rate)}`);
  assert.ok(Math.abs(go(rig, null).v * rig.paintView().originScale - PLAY.PX_PER_SEC) < 1e-9, 'Play with no way chosen');
  // (and it does turn so: seen by where a place of the ball stands after a quarter of the way, once it has gathered its pace)
  const q = go(rig, 0, 4); rig.run(60); const was = rig.m.st.view.slice(); rig.run(22, () => {}); const now = rig.m.st.view, turned = angle([was[0], was[3], was[6]].map((x) => x), [now[0], now[3], now[6]]);
  assert.ok(q.done > 0 && Math.max(turned, angle([was[2], was[5], was[8]], [now[2], now[5], now[8]])) > 1.4, `${turned} in 22 pictures`);
});

test('a dot of a ball goes no slower than from a center to the next one like it in a period, or once round where nothing like it comes sooner; and never slower than by the pixels: every ball, in each of its round charts, on his devices', () => {
  const seen = { slow: 0, fast: 0, legs: 0, about: 0 };
  for (const sig of balls()) for (const { id, viewport } of DEVICES.filter(({ id }) => ['laptop', 'laptop-frame', 'ipad-chrome', 'pixel-10'].includes(id))) for (const chart of sphereChartsFor(sphereSubtype(createPlayRig(sig).m)).filter((c) => !['peirce', 'mercator', 'lee'].includes(c))) for (const mid of [false, true]) {
    const rig = createPlayRig(sig, { chart, W: viewport.width, H: viewport.height - 56 }), { m } = rig, scale = rig.paintView().originScale, apart = apartBy(m);
    if (mid) { if (!kindsOf(m).length) continue; bring(m, kindsOf(m)[0].p); }
    for (const dir of rig.ctrl.pathTicks()) {
      const q = go(rig, dir), what = `${sig} ${chart} on the ${id}, ${mid ? 'a center in the middle' : 'as it opens'}, ${dir}`, about = aboutOf(rig, q);
      if (q.legs.list) { seen.legs++; continue; }
      const asked = Math.min(apart, (2 * Math.PI) / about) / TC_PERIOD, byPixels = PLAY.PX_PER_SEC / scale;
      assert.ok(Math.abs(q.v - Math.max(asked, byPixels)) < 1e-6, `${what}: ${q.v}, for ${asked} by the period and ${byPixels} by the pixels`);
      if (asked > byPixels) seen.slow++; else seen.fast++; if (about > 1) seen.about++;
      // (nearer it goes as many pixels a second as it did, and does not race; and farther off the ball turns as fast as it did, or faster by the pixels)
      rig.setZoom(4); assert.ok(Math.abs(go(rig, dir).v * 4 - q.v) < 1e-6, `${what}, four times nearer: ${go(rig, dir).v}`);
      rig.setZoom(0.5); assert.ok(Math.abs(go(rig, dir).v - Math.max(asked, 2 * byPixels)) < 1e-6, `${what}, half as large: ${go(rig, dir).v}`); rig.setZoom(1);
    }
    assert.ok(Math.abs(go(rig, null).v - PLAY.PX_PER_SEC / scale) < 1e-9, `${sig} ${chart} on the ${id}: Play with no way chosen`);
  }
  assert.ok(seen.slow > 2000 && seen.fast > 1000 && seen.about > 0, JSON.stringify(seen));
});

test('a look at a wallpaper on Riemann\'s sphere takes nothing from the ways of what comes after it in that tab: the page keeps that chart for the flat surfaces', () => {
  // (∗642 along the dot of his note of 27 Dec went by the pixels from then on, 0.47 a second for 0.29, with each flower at some moment of its round)
  let ways = 0;
  for (const [sig, kind] of [['*642', 'k0'], ['3333', 'f0'], ['oo', ''], ['*532', 'f0'], ['432', 'f0'], ['1', ''], ['22', 'f0'], ['x', '']]) for (const chart of ['', ...(createPlayRig(sig).m.kind === 'S' ? ['peirce', 'mercator'] : ['band'])]) {
    const make = (deps) => { const rig = createPlayRig(sig, { chart, deps }); if (kind) bring(rig.m, kindsOf(rig.m).find((x) => x.id === kind).p); return rig; }, plain = make({});
    // (nor from what comes after one on the inverted plane, w = 1/z, where Play goes on the plane itself)
    for (const flat of ['riemann', 'inverted']) {
      const after = make({ activeEuclidChart: () => flat });
      for (const dir of some(waysOf(plain).concat(plain.ctrl.pathTicks()), 3)) {
        const a = go(plain, dir), b = go(after, dir);
        assert.deepEqual([b.v, b.legs.list, b.legs.least], [a.v, a.legs.list, a.legs.least], `${sig} ${chart} ${dir}, after a wallpaper on the chart ${flat}`); ways++;
      }
    }
  }
  assert.ok(ways > 120, `${ways} ways`);
});

test('a dot along a mirror of a ball goes as fast as the list\'s own key for that mirror, whichever way round: one line has one pace', () => {
  // (from the pole of ∗33 a dot went 13 degrees a second along the mirror, and the mirror's key 60. And from a three of ∗332 it went from center to center to the one side, and by the pixels to the other)
  const seen = { alone: 0, legs: 0 };
  for (const sig of ['*22', '*33', '*44', '*55', '*222', '*223', '*225', '*332', '*432', '*532']) for (const { id } of createPlayRig(sig).ctrl.pathWays().filter((w) => w.id.startsWith('mirror'))) for (const rate of [1, -1]) {
    const rig = createPlayRig(sig, { W: 1331, H: 900 }), { m } = rig; bring(m, kindsOf(m)[0].p);
    const { axis } = go(rig, id); if (Math.abs(axis[2]) > 1e-6) continue;
    stepSphere(m.st, 0, 0, Math.atan2(axis[0], axis[1]));                    // (the mirror lies level now)
    const { v, axis: [x, y], legs } = go(rig, id, rate), list = legs.list?.map((l) => ({ ...l })), what = `${sig}, ${id}, ${rate}`;
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(Math.abs(y) - 1) < 1e-6, `${what}: it is the same mirror, ${x} ${y}`);
    // (the diagonal mirrors of ∗432 lead from a four to the one at its back alone. The key goes there in a period, and a dot by the nearest fours, half as fast)
    if (list?.every(({ way }) => way > Math.PI - 1e-6) && apartBy(m) < Math.PI - 1e-6) continue;
    const dot = go(rig, y > 0 ? 0 : 180);
    assert.ok(Math.abs(dot.v / v - 1) < 1e-6, `${what}: ${v}, and the dot along it ${dot.v}`); seen[list ? 'legs' : 'alone']++;
  }
  assert.ok(seen.alone > 10 && seen.legs > 10, JSON.stringify(seen));
});

test('a swipe turns a ball into another way, and Play goes over to the pace of that one with no jump; and a rosette on Riemann\'s sphere, whose one axis has two unlike ends, goes once round in a period too', () => {
  // (532 at 45 degrees: its dot at 0 is a way from center to center since Tue 29 Dec 2026, test/play-ball.test.js)
  for (const [sig, dir, turned] of [['1', 0, 60], ['33', 90, 60], ['x', 45, 30], ['532', 45, 0]]) {
    let hand = false, swipe = null;
    const rig = createPlayRig(sig, { W: 1331, H: 900, deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), q = go(rig, dir), paces = [], secs = (n) => rig.run(Math.round(60 * n), () => paces.push(q.v));
    const own = turned ? (turned * Math.PI) / 180 : PLAY.PX_PER_SEC / rig.paintView().originScale;
    secs(1); hand = true; swipe = { steering: true, dir: [0.6, -0.8], seq: 1, kind: 'flick' }; secs(0.3); hand = false; secs(2);
    assert.ok(Math.abs(q.axis[0] - 0.8) < 1e-6 && Math.abs(q.axis[1] - 0.6) < 1e-6, `${sig}: it goes along the swipe, ${q.axis}`);
    assert.ok(paces.every((v) => Math.abs(v / own - 1) < 1e-6), `${sig}: ${Math.min(...paces)} to ${Math.max(...paces)} for ${own}`);
  }
  // (with its pole at the top the ball of 33 is itself after a third of a turn. A swipe down the screen leads round it)
  let hand = false, swipe = null;
  const rig = createPlayRig('33', { W: 1331, H: 900, deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), { m } = rig, paces = [], secs = (n) => rig.run(Math.round(60 * n), () => paces.push(rig.ctrl.getPlay().v));
  bring(m, kindsOf(m)[0].p); stepSphere(m.st, -Math.PI / 2, 0, 0);
  assert.ok(Math.abs(go(rig, 0).v - (2 * Math.PI) / 3 / TC_PERIOD) < 1e-6, `${rig.ctrl.getPlay().v}`);
  secs(1); hand = true; swipe = { steering: true, dir: [0, 1], seq: 1, kind: 'flick' }; secs(0.3); hand = false; secs(6);
  assert.ok(Math.abs(paces.at(-1) - (2 * Math.PI) / TC_PERIOD) < 1e-3 && Math.max(...paces.slice(1).map((v, i) => Math.abs(v / paces[i] - 1))) < 0.06, `${paces.at(-1)} at the end`);
  // (a pole that stands beside the axis is not what the ball turns about: six degrees off it takes the whole round)
  for (const [off, part] of [[0, 1 / 3], [0.02, 1 / 3], [0.1, 1], [-0.25, 1]]) { const r = createPlayRig('33', { W: 1331, H: 900 }); bring(r.m, kindsOf(r.m)[0].p); stepSphere(r.m.st, -Math.PI / 2 + off, 0, 0); assert.ok(Math.abs(go(r, 0).v - (2 * Math.PI * part) / TC_PERIOD) < 1e-6, `33 with its pole ${off} beside the axis: ${r.ctrl.getPlay().v}`); }
  for (const sig of ['.', '3.', '*5.']) { const r = createPlayRig(sig, { chart: 'riemann', W: 1331, H: 900 }); for (const dir of [0, 90]) assert.ok(Math.abs(go(r, dir).v - (2 * Math.PI) / TC_PERIOD) < 1e-9, `${sig} on Riemann's sphere, ${dir}: ${r.ctrl.getPlay().v}`); }
  // (a wallpaper and a strip have many centers there, and go by the pixels as they did)
  for (const sig of ['442', '*632', '2222', '2*i']) { const r = createPlayRig(sig, { chart: 'riemann', W: 1331, H: 900 }); assert.ok(Math.abs(go(r, 0).v * r.paintView().originScale - PLAY.PX_PER_SEC) < 1e-6, `${sig} on Riemann's sphere: ${r.ctrl.getPlay().v * r.paintView().originScale} px a second`); }
});

test('a flick off a dot that lies on no line of the hyperbolic plane leaves Play at its pixels a second, whichever line it brings it on; off one that lies on a line Play goes on by the legs of the new one', () => {
  // (the first form of the mend of 28 Dec told the legs anew there too: Play went on 1.8 times as fast on the middle of 191 dots, from 0.4 to 2.9 times, and in one of ten the picture that they were told in took 70 ms)
  const seen = { plain: 0, legs: 0 };
  for (const [sig, dirs] of [['ooo', [0, 45, 135, 180, 225, 315]], ['732', [135, 0]], ['23i', [0, 90, 180, 270]], ['3333', [0, 90]], ['*642', [300]]]) for (const dir of dirs) {
    let hand = false, swipe = null;
    const rig = createPlayRig(sig, { W: 1331, H: 900, deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), q = go(rig, dir), had = !!q.legs.list, was = q.v, paces = [];
    rig.run(60); rig.ctrl.handOnPlay(); hand = true; swipe = { steering: true, dir: [0.6, -0.8], seq: 1, kind: 'flick' }; rig.run(12); hand = false; rig.run(150, () => paces.push(q.v));
    assert.ok(q.len > 0 && q.handledSwipeSeq === 1, `${sig} ${dir}: the flick has brought it on a line, ${q.len} long`);
    if (had) { assert.ok(q.legs.list, `${sig} ${dir}`); seen.legs++; continue; }
    assert.ok(!q.legs.list && Math.max(...paces) < 1.001 * was && Math.abs(q.v / rig.ctrl.goSpeed(q) - 1) < 1e-6, `${sig} ${dir}: ${was} before the flick, ${Math.max(...paces)} at the most after it`); seen.plain++;
  }
  assert.ok(seen.plain > 8 && seen.legs > 2, JSON.stringify(seen));
});

test('a swipe turns the plane, or a sheet of the ball, off its line, and Play goes over to the pace by the pixels with no jump', () => {
  // (until the night of 27 Dec it went from 42 px a second to 100 in one picture, two seconds after the flick)
  // (and on a sheet of the ball it went on by the legs of the dot that it had left)
  for (const [sig, dir, chart = ''] of [['*632', 30], ['*632', 0], ['442', 0], ['2222', 0], ['333', 30], ['*532', 0, 'peirce'], ['432', 60, 'lee'], ['1', 0, 'peirce'], ['x', 180, 'mercator'], ['33', 0, 'mercator'], ['*', 30, 'lee']]) {
    let hand = false, swipe = null;
    const scale = () => rig.paintView().sphereGeom?.S ?? rig.paintView().originScale, rig = withTime(sig, '', { chart, deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => rig.paintView().euclidGeom, paintView: rig.paintView }) } }), { m } = rig;
    if (kindsOf(m).length) bring(m, kindsOf(m)[0].p);
    const q = go(rig, dir), px = [], secs = (n) => rig.run(Math.round(60 * n), () => { rig.now.t += 1 / 60; px.push(q.v * scale()); });
    secs(4); const was = q.v; px.length = 0;
    hand = true; swipe = { steering: true, dir: [0.8, -0.6], seq: 1, kind: 'flick' }; secs(0.3); hand = false; secs(6);
    assert.ok(q.legs && !q.legs.list && Math.abs(px.at(-1) - PLAY.PX_PER_SEC) < 0.5, `${sig} ${dir}: ${px.at(-1)} px a second at the end`);
    const most = Math.max(...px.slice(1).map((v, i) => Math.abs(v / px[i] - 1)));
    assert.ok(Math.abs((was * scale()) / PLAY.PX_PER_SEC - 1) > 0.05 && most < 0.04, `${sig} ${dir}: from ${px[0]} px a second, by ${most} from one picture to the next at the most`);
  }
});

/** The jets of a surface as the page lays them, with an assignment or none. */
function jetsOf(sig, text) { const rig = withTime(sig, text), { m } = rig, domain = buildFluidDomain(m), set = buildJets(m, domain); assert.equal(!!set.tc, !!text, `${sig} ${text}`); return { m, set, tc: rig.plan() }; }

test('the Jets say when a flower is full: by the flash of its own jet, in each copy at the time that the assignment gives it', () => {
  const was = jetLook();
  try {
    setJetLook('glow');
    // (with no assignment each jet has a round of its own)
    for (const sig of ['*642', '642', '442', '*532']) {
      const { set } = jetsOf(sig, '');
      for (const j of set.jets) {
        const { every, at } = jetBloom(set, j), flash = (t) => jetFlash(j.index, t);
        assert.ok(Math.abs(flash(at) - flash(at + every)) < 1e-9 && flash(at) > 0.45 && flash(at - 0.13 * every) > 0.99 && flash(at + 0.5 * every) < 0.1, `${sig}, jet ${j.index}: ${at} of ${every}`);
      }
    }
    // (with one, the jet of each copy throws its brightest ink a little before it: jetPackets, by the copy's own time)
    let copies = 0;
    for (const [sig, text] of [['*642', HIS_TIME], ['632', 't3.1.2'], ['442', 't4.1.1'], ['2222', 't2.1.0.0'], ['*642', 't2.r0.0.0'], ['3333', 't3.1.0.0']]) {
      const { set, tc } = jetsOf(sig, text);
      set.jets.forEach((j, ji) => {
        const { every, at } = jetBloom(set, j, tc.vals[j.tcv]), wide = (t) => { const p = jetPackets(set, t)[ji]; return p.color.some((x) => x > 0) ? p.dyeRadius : 0; }, peak = at + (j.tback ? 0.13 : -0.13) * every;
        assert.equal(every, TC_PERIOD);
        assert.ok(wide(peak) >= Math.max(...[0.2, 0.4, 0.6, 0.8].map((x) => wide(peak + x * every))), `${sig} ${text}, the copy ${j.tcv} of the jet ${j.src}: ${wide(peak)} at ${peak}`);
        copies++;
      });
    }
    assert.ok(copies > 30, `${copies} copies`);
  } finally { setJetLook(was); }
});

test('the page tells Play of the print in front: the Jets by the flower at the point, the scrolls and the drawing half way through their round, the Ripples a quarter of a second after the pebble, and the Waves at every center by the copy\'s own time; no clock while it stands', () => {
  const was = jetLook();
  try {
    setJetLook('glow');
    const { m, set, tc } = jetsOf('*642', HIS_TIME), kinds = kindsOf(m);
    let kind = 'jets', isStill = false, jets = set;
    const page = { print: { get kind() { return kind; } }, view: { m } }, fluidy = () => ['jets', 'waves', 'fields'].includes(kind);
    const parts = { fluid: { getJetSet: () => jets, getJetClock: () => 7 }, timeColor: { planNow: () => tc }, play: { isPrintPaused: () => isStill }, copies: { clocksView: { time: () => 8 }, drawView: { time: () => 9 } } };
    const { getTact, tactMark } = createPageTact({ page, ask: { fluidy }, parts }), point = (id) => ({ k: +kinds.find((x) => x.id === id).id.slice(1) });
    // (his flowers: at each of the two corners the ones of a copy and of its mirror image are full half a period apart)
    for (const id of ['k0', 'k1']) {
      const own = tc.vals.map((v) => getTact().bloomAt(point(id), v)), j = set.jets.find((x) => Math.abs(off(jetBloom(set, x, tc.vals[0]).at - own[0].at)) < 1e-9);
      assert.ok(j && own.every(({ every }) => every === TC_PERIOD), id);
      assert.ok(tc.vals.every((v, i) => Math.abs(off(own[i].at - own[0].at - (TC_PERIOD * (v.t - tc.vals[0].t)) / tc.m)) < 1e-9), JSON.stringify(own));
    }
    assert.deepEqual([getTact().now, getTact().tc, tactMark()], [7, tc, set]);
    isStill = true; assert.ok(Number.isNaN(getTact().now)); isStill = false;
    kind = 'clocks'; assert.equal(getTact().now, 8); assert.equal(off(getTact().bloomAt(point('k0'), { t: 1 }).at - 6), 0);
    kind = 'draw'; assert.equal(getTact().now, 9); assert.notEqual(tactMark(), set);
    kind = 'waves'; jets = { waves: true, loop: 5, t: 6, sites: set.jets.filter((j) => j.tcv === 0).map(({ fi, part }, i) => ({ fi, part, t0: i })) };
    // (the clock is at 7, the round at 6: the pebble of the third corner falls at 2 of it, and at 3 of the clock)
    for (const id of ['k0', 'k1', 'k2']) { const { every, at } = getTact().bloomAt(point(id), null); assert.equal(every, 5); assert.ok([0, 1, 2].some((t0) => Math.abs(at - (1 + t0 + 0.25)) < 1e-9), `${id}: ${at}`); }
    // (the Waves: the whole field goes by one clock, and a copy is as much behind as its value says, whatever stands there. One set as long as a hand is at their sliders, and that is what Play keeps its legs by)
    kind = 'fields'; jets = { fields: true, period: TC_PERIOD, beat: TC_PERIOD, tc, piece: { beats: 1 }, jets: [], wells: [] };
    for (const id of ['k0', 'k1', 'k2']) for (const v of tc.vals) assert.deepEqual(getTact().bloomAt(point(id), v), { every: TC_PERIOD, at: (TC_PERIOD * v.t) / tc.m }, `${id}, ${JSON.stringify(v)}`);
    assert.deepEqual([getTact().now, getTact().beats, tactMark() === jets], [7, 1, true]);
    // (and where a beat hands every color on to the next, the picture is what it was a beat ago with its colors moved on: a copy is due every beat, and behind by its own share of the whole period, in beats)
    jets = { ...jets, period: 3 * TC_PERIOD, tc: { ...tc, m: 6 }, piece: { beats: 3 } };
    assert.deepEqual([0, 1, 2, 3, 5].map((t) => getTact().bloomAt(point('k0'), { t })), [0, 3, 0, 3, 3].map((at) => ({ every: TC_PERIOD, at })));
    jets = { ...jets, period: TC_PERIOD, tc: null, piece: { beats: 1 } }; assert.deepEqual(getTact().bloomAt(point('k0'), null), { every: TC_PERIOD, at: 0 });
    kind = 'chain'; assert.equal(getTact(), null);
    jets = null; kind = 'jets'; assert.equal(getTact().bloomAt(point('k0'), null), null);
  } finally { setJetLook(was); }
});
