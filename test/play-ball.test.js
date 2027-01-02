// The dial of Play on a ball (src/play-ball.js, src/play-dial.js): a larger dot for each way to a next center, and Play goes over those centers.
//
// His notes of Sun 27 Dec 2026, of ∗642: "I can't go to another six center … when I center on the six center, my little wheel there, should let me go to the … Should have all the other six centers" (20:23), and "If I go at speed one and I select the dot to go to the next six
// center, the time to get to it at speed one should be exactly one period … when I have the flower blooming, I want every time I switch, it switches from one to another, and they both bloom in the center of the screen" (20:27). On the planes the dial had such dots. On a ball it had
// the eight points of the compass alone until Tue 29 Dec.
//
// The class (principle 0): every ball, those of the catalogue and the families that it leaves out, in each of its views; with each kind of center in the middle, with none, as it opens and half way between two; without "Time + Color", with offsets and with time turned round; both
// ways; at rest, under Play, under a hand; and from a link. That Orbiflow Mini has the same dots: test/mini-full.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayRig, pointsOf, kindsOf, bring, far } from './support/play-rig.js';
import { precoded } from '../tools/jets-list.mjs';
import { sphereChartGeom, sphereChartsFor, sphereSubtype, isSheetChart } from '../src/sphere-chart.js';
import { applyViewSphere, panPeirce, standSphere, stepSphere, viewTokenSphere } from '../src/sphere.js';
import { apply3, cross3, dot3, len3, norm3, rodrigues, scale3, transpose3, turnAngle } from '../src/gl-math.js';
import { baseFluidDomain, tcPlaceOf, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcGens, tcLocate, tcRows, tcTurnings } from '../src/tc-kernel.js';
import { offsetsNear, offsetsWith } from '../src/tc-group.js';
import { TC_PERIOD, tcClear, tcFresh, tcParse, tcSet } from '../src/tc-store.js';
import { createPagePlaces } from '../src/page-places.js';

/** The balls of the catalogue, and what it leaves out of the families of one axis, or of none. */
const BALLS = [...new Set([...precoded().filter((sig) => createPlayRig(sig).m.kind === 'S'), '1', '*', 'x', '22', '33', '55', '77', '(13)(13)', '*22', '*33', '*55', '*(13)(13)', '2*', '3*', '5*', '2x', '3x', '5x', '7x', '222', '223', '225', '22(10)', '22(13)', '*222', '*223', '*225', '*22(13)',
  '2*2', '2*3', '2*4', '2*5', '2*7', '332', '*332', '3*2', '432', '*432', '532', '*532'])];
/** So many next ones has a center of each kind, the highest order first: the edges of the solids that they are the corners of, and two on a circle. */
const NEXT = { 332: [3, 3, 4], '*332': [3, 3, 4], '3*2': [6, 4], 432: [4, 6, 6], '*432': [4, 6, 6], 532: [5, 3, 4], '*532': [5, 3, 4] };
const nextOf = (sig) => NEXT[sig] ?? (/^\*?22(\d|\(\d+\))$/.test(sig) && !/222$/.test(sig) ? [0, 2, 2] : /^2\*[3-9]$/.test(sig) ? [0, 2] : sig === '2*2' ? null : []);
/** Of the kinds of 2∗2, both of the order 2, the cones on the circle have two and the corners at the poles none. */
const manyOf = (sig, kinds, i) => (sig === '2*2' ? (kinds[i].id === 'f0' ? 2 : 0) : nextOf(sig)[i] ?? 0);

const DEG = 180 / Math.PI;
const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
/** Some numbers by lot, the same at every run. */
function lot(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
/** The ball turned anyhow. */
function anyhow({ st }, roll) { const z = 2 * roll() - 1, a = 2 * Math.PI * roll(), r = Math.sqrt(1 - z * z), t = Math.PI * roll(); stepSphere(st, r * Math.cos(a) * t, r * Math.sin(a) * t, z * t); }

const go = ({ ctrl }, dir, rate = 1) => { ctrl.setPath({ rate, dir }, true); assert.equal(ctrl.goOn(true), true); return ctrl.getPlay(); };
const dialOf = ({ ctrl }) => ctrl.pathDial().tickPoints;
const larger = (rig) => dialOf(rig).filter(({ line }) => line);
/** What a press on that dot of the dial sets (path-dial.js, aimAt). */
const press = ({ ctrl }, deg) => { const { rate } = ctrl.getPath(); ctrl.setPath({ rate, dir: rate < 0 ? (deg + 180) % 360 : deg }, true); };
/** How far the nearest center of a kind is from the middle. */
const near0 = ([x, y, z]) => 2 * Math.asin(Math.min(1, Math.hypot(x, y, z - 1) / 2));
const off = (m, id) => Math.min(9, ...pointsOf(m, 1).filter((c) => c.id === id).map((c) => near0(c.p)));
const withIn = (sig, id, more) => { const rig = createPlayRig(sig, more); bring(rig.m, kindsOf(rig.m).find((x) => x.id === id).p); return rig; };

test('Sun 27 Dec 2026, 20:23, on a ball: with a center in the middle the dial has a larger dot for each way to a next one like it, at its own angle, and the points of the compass beside them where there is room; in each of its round views', () => {
  let dots = 0, none = 0;
  for (const sig of BALLS) for (const chart of sphereChartsFor(sphereSubtype(createPlayRig(sig).m)).filter((c) => !isSheetChart(c))) {
    const kinds = kindsOf(createPlayRig(sig).m);
    kinds.forEach(({ id, order }, i) => {
      const rig = withIn(sig, id, { chart }), { m, ctrl } = rig, lines = larger(rig), what = `${sig} on ${chart}, ${id} of order ${order} in the middle`;
      assert.equal(lines.length, manyOf(sig, kinds, i), `${what}: ${JSON.stringify(dialOf(rig))}`);
      // (each points against a center of that kind, for it says where the picture goes; and as they look the same after a turn about it, so do the dots)
      const V = m.st.view.slice(), near = pointsOf(m).filter((c) => c.id === id && far(m, c.p) > 0.01);
      for (const { angle, deg } of lines) {
        assert.equal(deg, Math.round(angle) % 360, what);
        assert.ok(near.some(({ p }) => apart((Math.atan2(-p[1], -p[0]) * 180) / Math.PI, angle) < 1e-6), `${what}: nothing stands at ${angle}`);
        assert.ok(lines.some((x) => apart(x.angle, angle + 360 / order) < 1e-6), `${what}: ${angle}, and none a turn on`);
        dots++;
      }
      const small = dialOf(rig).filter(({ line }) => !line).map(({ deg }) => deg);
      assert.deepEqual(small, [0, 45, 90, 135, 180, 225, 270, 315].filter((at) => lines.every(({ deg }) => apart(deg, at) > 9)), what);
      assert.deepEqual([ctrl.pathTicks(), ctrl.pathLineTicks()], [dialOf(rig).map(({ deg }) => deg), lines.map(({ deg }) => deg)], what);
      assert.deepEqual(m.st.view, V, 'and nothing has moved for it');
      if (!lines.length) none++;
    });
  }
  assert.ok(dots > 250 && none > 60, `${dots} dots, and ${none} centers without any`);
});

test('no dot of a ball leads nowhere: those of one axis or of none, and a rosette on Riemann\'s sphere, have the compass alone from any side; on the sheets the ways are the sheet\'s own, on Peirce\'s square too', () => {
  const roll = lot(3), eight = [0, 45, 90, 135, 180, 225, 270, 315];
  for (const sig of BALLS.filter((sig) => sig !== '2*2' && !nextOf(sig).some(Boolean))) for (let i = 0; i < 12; i++) {
    const rig = createPlayRig(sig); if (i) anyhow(rig.m, roll);
    assert.deepEqual([rig.ctrl.pathTicks(), rig.ctrl.pathLineTicks()], [eight, []], sig);
    go(rig, 45); rig.run(30); assert.deepEqual(rig.ctrl.pathTicks(), eight, `${sig} as it goes`);
  }
  for (const sig of ['.', '5.', '*3.']) assert.deepEqual([createPlayRig(sig, { chart: 'riemann' }).ctrl.pathTicks(), createPlayRig(sig, { chart: 'riemann' }).ctrl.pathLineTicks()], [eight, []], sig);
  for (const sig of ['1', '*', 'x', '33', '*225', '432', '*532']) for (const [chart, ways] of [['peirce', eight], ['lee', Array.from({ length: 12 }, (_, i) => 30 * i)], ['mercator', [0, 180]]]) {
    const rig = createPlayRig(sig, { chart });
    assert.deepEqual([rig.ctrl.pathTicks(), rig.ctrl.pathLineTicks()], [ways, ways], `${sig} on ${chart}`);
    // (each comes round: after its length the sheet is as it was)
    for (const dir of ways) assert.ok(go(rig, dir).len > 0, `${sig} on ${chart}, ${dir}`);
  }
});

test('Sun 27 Dec 2026, 20:27, on a ball: along each of these dots a center like the one that Play left stands in the middle at the end of every leg, exactly, and none before; the first a period on, and the others so too, or whole ones where they are farther; both ways about', () => {
  let ways = 0, uneven = 0;
  for (const sig of BALLS) for (const { id } of kindsOf(createPlayRig(sig).m)) for (const { deg } of larger(withIn(sig, id))) for (const rate of [1, -1]) {
    const rig = withIn(sig, id), { m, ctrl } = rig, what = `${sig}, ${id} in the middle, ${deg} at ${rate}`;
    ctrl.setPath({ rate, dir: null }, true); press(rig, deg); assert.equal(ctrl.goOn(true), true);
    const q = ctrl.getPlay(), { list } = q.legs, own = larger(withIn(sig, id)).find((x) => x.deg === deg).angle;
    assert.equal(q.kin, id, what);
    // (it goes the way of the dot, to the last digit and not to a whole degree)
    assert.ok(apart((Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI, own) < 1e-6 && Math.abs(q.axis[2]) < 1e-9, `${what}: ${q.axis}`);
    assert.ok(Math.abs(q.legs.left - list[0].way) < 1e-6 && Math.abs(list[0].time - TC_PERIOD) < 1e-9 && list.every(({ time }) => Math.abs(time / TC_PERIOD - Math.round(time / TC_PERIOD)) < 1e-9), `${what}: ${JSON.stringify(list)}`);
    assert.ok(Math.abs(list.reduce((sum, { way }) => sum + way, 0) - 2 * Math.PI) < 1e-6, `${what}: they go round the ball`);
    for (const { way } of list.slice(0, 3)) {
      const n = Math.ceil(way / 0.05);
      for (let k = 1; k <= n; k++) { ctrl.playStep(q, way / n); if (k > 1 && k < n - 1) assert.ok(off(m, id) > 0.03, `${what}: one was there after ${k} of ${n} parts of a leg`); }
      assert.ok(off(m, id) < 1e-6, `${what}: ${off(m, id)} from the nearest at the end of a leg`);
    }
    if (list.some(({ way }) => Math.abs(way - list[0].way) > 1e-3)) uneven++;
    ways++;
  }
  assert.ok(ways > 150 && uneven > 40, `${ways} ways, ${uneven} of them where two distances come by turns`);
});

/** Assignments of time that fit the ball: halves, thirds and quarters of the period, each with the first generator that can have one, and one that turns time round. */
function timesOf(m) {
  const base = baseFluidDomain(m), k = tcGens(base, 0)?.length ?? 0, none = new Array(k).fill(0), letters = [...none.keys()], out = [];
  for (const n of k ? [2, 3, 4] : []) { const d = letters.map((i) => offsetsWith(tcRows(base), none, n, i, 1)).find((x) => x?.some(Boolean)); if (d) out.push(`t${n}.${d.join('.')}`); }
  const rev = k && tcTurnings(base).list[1], d = rev && offsetsNear(tcRows(base, 0, rev), none, 2);
  if (d) out.push(`t2.${letters.map((i) => (rev[i] ? 'r' : '') + d[i]).join('.')}`);
  return out;
}
/** The part of its round in which the print of this test is in bloom at home. */
const FULL = 0.2;

test('and each comes in bloom, whatever moment Play set out at: a period apart, or as "Time + Color" has the next flower late; where a way turns time round there is none to meet, and it takes a period', () => {
  const seen = { plain: 0, late: 0, turned: 0 }, late = (x) => TC_PERIOD * (x / TC_PERIOD - Math.round(x / TC_PERIOD));
  for (const sig of ['332', '*332', '3*2', '432', '*432', '532', '*532', '223', '*225', '2*3', '2*2']) for (const text of ['', ...timesOf(createPlayRig(sig).m)]) for (const { id } of kindsOf(createPlayRig(sig).m)) {
    let tc = null; const now = { t: 1.3 };
    const rig = createPlayRig(sig, { deps: { getTact: () => ({ tc, beats: 1, now: now.t, bloomAt: (_, v) => ({ every: TC_PERIOD, at: TC_PERIOD * (v ? v.t / tc.m + (v.r ? -FULL : FULL) : FULL) }) }), tactMark: () => tc } }), { m, ctrl } = rig;
    tcClear();
    if (text) { tcSet({ ...tcFresh(), sig: tcSigOf(m), ...tcParse(text) }); tc = tcPlanOn(m, baseFluidDomain(m))?.tc ?? null; assert.ok(tc, `${sig} takes ${text}`); }
    bring(m, kindsOf(m).find((x) => x.id === id).p);
    const dot = larger(rig)[0]; if (!dot) continue;
    const q = go(rig, dot.deg), what = `${sig} ${text}, ${id}, ${dot.deg}`, comes = [];
    let last = [];
    rig.run(60 * 60, (i) => {
      now.t += 1 / 60; if (i % 6) return;
      const near = pointsOf(m, 1).filter((c) => c.id === id).map((c) => ({ c, d: far(m, c.p) })).sort((a, b) => a.d - b.d)[0]; last = [...last.slice(-2), { t: now.t, ...near }];
      const [a, b, c] = last; if (!c || !(b.d <= a.d && b.d < c.d && b.d < 0.1)) return;
      // (it goes straight through the middle: the distances on either side say when)
      const t = (a.t * c.d + c.t * a.d) / (a.d + c.d), v = tc && tc.vals[tcLocate(tc, tcPlaceOf(m, tc, norm3([c.c.p[0] + 0.004, c.c.p[1] + 0.003, c.c.p[2]]))).vi];
      comes.push(late(t - TC_PERIOD * (v ? v.t / tc.m + (v.r ? -FULL : FULL) : FULL)));
    });
    assert.ok(comes.length > 4, `${what}: ${comes.length} came in a minute`);
    if (Number.isNaN(q.legs.bloom)) { assert.ok(text.includes('r') && q.legs.list.every(({ time }) => Math.abs(time / TC_PERIOD - Math.round(time / TC_PERIOD)) < 1e-9), what); seen.turned++; continue; }
    // (where two paces come by turns it goes over from one to the other at each center, in 0.7 s: up to a quarter of a second early at the end of a leg of three. A flower is open for most of a second)
    const paces = q.legs.list.map(({ way, time }) => way / time), isEven = Math.max(...paces) < 1.01 * Math.min(...paces);
    assert.ok(Math.max(...paces) < 2.001 * Math.min(...paces), `${what}: ${JSON.stringify(q.legs.list)}`);
    assert.ok(comes.slice(4).every((x) => Math.abs(x) < (isEven ? 0.04 : 0.25)), `${what}: ${comes.map((x) => x.toFixed(3)).join(' ')}`);
    seen[q.legs.list.some(({ time }) => Math.abs(time / TC_PERIOD - Math.round(time / TC_PERIOD)) > 1e-6) ? 'late' : 'plain']++;
  }
  tcClear();
  assert.ok(seen.plain > 20 && seen.late > 5 && seen.turned > 3, JSON.stringify(seen));
});

/** So many frames of Play, each held to how far it may turn the ball: its own pace, and that of the half-plane's line as it is brought upright. → what `each` said of them */
function heldFrames({ m, ctrl, run }, n, what, each = () => null) {
  const said = [];
  for (let i = 0; i < n; i++) {
    const was = m.st.view.slice(); run(1);
    const q = ctrl.getPlay(), most = (q.v + 0.75 * Math.sqrt(Math.max(1, Math.abs(ctrl.getPath().rate)))) / 60, by = turnAngle(m.st.view, was);
    assert.ok(by < 1.02 * most + 1e-6, `${what}: the ball turned by ${(by * DEG).toFixed(2)} degrees in picture ${i}, and may by ${(most * DEG).toFixed(2)}`);
    said.push(each(q));
  }
  return said;
}
/** The end of the leg that the slide is on, gone to: how far a center of its kind is from the middle there. */
function atEnd({ m, ctrl }) { const q = ctrl.getPlay(), by = q.legs.end - q.done; ctrl.playStep(q, by); q.done += by; return off(m, q.kin); }

test('from any side of the ball the dots are those of the center nearest to the middle, and a press on one leads the ball over to its way: no picture leaps, and the next centers come through the middle itself; at every pace', () => {
  const roll = lot(11); let presses = 0, most = 0;
  for (const sig of BALLS) for (let i = 0; i < 6; i++) {
    const at = createPlayRig(sig); if (i) anyhow(at.m, roll);
    const V = at.m.st.view.slice(), near = kindsOf(at.m).sort((a, b) => far(at.m, a.p) - far(at.m, b.p))[0], dots = larger(at);
    assert.equal(dots.length, near ? manyOf(sig, kindsOf(at.m), kindsOf(at.m).findIndex(({ id }) => id === near.id)) : 0, `${sig}: ${near?.id} is nearest`);
    for (const { deg, angle } of dots.filter((_, k) => k % 2 === 0)) {
      const rate = [1, 0.25, 4, 16][presses % 4], rig = createPlayRig(sig); rig.m.st.view = V.slice();
      const q = go(rig, deg, rate), over = q.over?.by ?? 0, what = `${sig}, ${near.id} ${(far(at.m, near.p) * DEG).toFixed(0)} degrees off, ${deg} at ${rate}`;
      assert.deepEqual(rig.m.st.view, V, 'a press moves nothing at once');
      assert.ok(q.kin === near.id && over <= far(at.m, near.p) + 1e-6, `${what}: led over by ${over}`);
      const n = heldFrames(rig, 200, what, () => rig.ctrl.getPlay().over).findIndex((x) => !x);
      assert.ok(n >= 0 && n < 190, `${what}: it is on its way after ${n} pictures`);
      assert.ok(Math.abs(q.axis[2]) < 1e-12 && apart((Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI, angle) < 1e-6, `${what}: ${q.axis}`);
      for (let k = 0; k < 2; k++) { const miss = atEnd(rig); assert.ok(miss < 1e-6, `${what}: ${miss}`); rig.run(1); }
      assert.equal(rig.ctrl.getPath().dir, deg, what); most = Math.max(most, over); presses++;
    }
  }
  assert.ok(presses > 150 && most > 0.6, `${presses} presses, led over by ${most} at the most`);
});

test('"every time I switch, it switches from one to another, and they both bloom in the center": a dot pressed while a leg is under way, at any moment, leads over to its way with no leap, again and again; the dial stays with one kind of center, and has the way that Play goes', () => {
  const roll = lot(5); let presses = 0;
  for (const sig of ['332', '3*2', '432', '*432', '532', '*532', '223', '*22(13)', '2*5']) for (const { id } of kindsOf(createPlayRig(sig).m)) {
    const rig = withIn(sig, id), { m, ctrl } = rig; if (!larger(rig).length) continue;
    go(rig, larger(rig)[0].deg);
    for (let i = 0; i < 8; i++) {
      const what = `${sig}, ${id}, press ${i}`;
      heldFrames(rig, 20 + Math.floor(400 * roll()), what, (q) => {
        assert.equal(q.kin, id, what);
        // (the way that it goes is there, a larger dot, lit by the path's number; and the others are those of the nearest center of its kind)
        const { dir } = ctrl.getPath(), own = dialOf(rig).reduce((best, x) => (apart(x.deg, dir) < apart(best.deg, dir) ? x : best));
        assert.ok(own.line && apart(own.deg, dir) <= 3 && (q.over || apart(own.angle, (Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI) < 1e-6), `${what}: ${dir} is lit at ${JSON.stringify(own)}`);
      });
      const others = larger(rig).filter(({ deg }) => apart(deg, ctrl.getPath().dir) > 5); if (!others.length) continue;
      const was = m.st.view.slice(); press(rig, others[Math.floor(others.length * roll())].deg); assert.deepEqual(m.st.view, was, 'a press moves nothing at once');
      heldFrames(rig, 200, what); presses++;
      const { over } = ctrl.getPlay(), miss = atEnd(rig); assert.ok(!over && miss < 1e-6, `${what}: ${miss} from the middle`);
    }
  }
  assert.ok(presses > 60, `${presses} presses`);
});

test('Sun 27 Dec 2026, 20:23: "when I center on the six center, my little wheel there … Should have all the other six centers": a center brought to the middle by Reload\'s list while Play goes has its own kind on the dial, however late that is opened, whichever way Play goes', () => {
  let seen = 0;
  for (const sig of ['332', '3*2', '432', '*432', '532', '*532', '2*2']) {
    const kinds = kindsOf(createPlayRig(sig).m);
    for (const { id } of kinds) for (const dir of [null, 45, 'way', 'spin']) for (const late of [1, 200, 700]) {
      const rig = createPlayRig(sig), { m, ctrl } = rig, at = kinds.findIndex((x) => x.id === id), other = kindsOf(m).find((x) => x.id !== id); bring(m, other.p);
      go(rig, dir === 'way' ? larger(rig)[0]?.deg ?? 45 : dir); rig.run(150);
      // (what the page does then: page-places.js, centreOn)
      const asked = ctrl.asked(); ctrl.stopPlay(); bring(m, kindsOf(m).find((x) => x.id === id).p); assert.equal(ctrl.takeUp(asked), true); rig.run(late);
      const q = ctrl.getPlay(), dots = larger(rig), own = q.kin ?? (manyOf(sig, kinds, at) ? id : null);
      if (own !== id) continue;                                            // (the angle that Play goes by means a way of another kind there, or a kind without ways)
      assert.equal(dots.length, manyOf(sig, kinds, at), `${sig}, ${id} after ${dir}, ${late} pictures late: ${JSON.stringify(dots)}`); seen++;
    }
  }
  assert.ok(seen > 150, `${seen} dials`);
});

test('a link takes the way up again, wherever on it the ball stood as it was made: by the whole degree that it has, along the very circle, the same way round', () => {
  const roll = lot(7); let links = 0, kin = 0;
  for (const sig of BALLS) for (const { id } of kindsOf(createPlayRig(sig).m)) for (const { deg } of larger(withIn(sig, id)).slice(0, 2)) for (const rate of [1, -0.5]) {
    const rig = withIn(sig, id), { m, ctrl } = rig, what = `${sig}, ${id}, ${deg} at ${rate}`; ctrl.setPath({ rate, dir: null }, true); press(rig, deg); ctrl.goOn(true);
    for (let i = 0; i < 4; i++) {
      rig.run(10 + Math.floor(500 * roll()));
      const q = ctrl.getPlay(), other = createPlayRig(sig); assert.ok(applyViewSphere(other.m.st, viewTokenSphere(m.st)));
      const p = go(other, ctrl.getPath().dir, rate);
      assert.ok(p.kin && len3(cross3(p.axis, q.axis)) < 1e-6 && dot3(p.axis, q.axis) > 0 && !(p.over?.by > 1e-6), `${what}: ${p.axis} for ${q.axis}, ${p.kin}, ${JSON.stringify(p.over)}, ${JSON.stringify(ctrl.getPath())}`);
      // (and at rest, or as Play is stopped, its dial has that way as a larger dot, lit)
      other.ctrl.stopPlay(); assert.ok(larger(other).some((x) => apart(x.deg, ctrl.getPath().dir) <= 1), `${what}: ${JSON.stringify(dialOf(other))}`);
      links++; if (p.kin === q.kin) kin++;
    }
  }
  assert.ok(links > 500 && kin > 0.6 * links, `${links} links, ${kin} of them by the same kind of center`);
});

test('an old link with a point of the compass goes as it did: straight that way from the middle, unless a way to a next center has that very number; and so does a link that is made on such a ride', () => {
  const caught = []; let straight = 0;
  for (const sig of BALLS) for (const mid of [null, ...kindsOf(createPlayRig(sig).m).map(({ id }) => id)]) for (const dir of [0, 45, 90, 135, 180, 225, 270, 315, 20, 300]) {
    const rig = mid ? withIn(sig, mid) : createPlayRig(sig), by = dir % 45 ? 1.5 : 0.5 + 1e-6, near = larger(rig).find(({ angle }) => apart(angle, dir) <= by || apart(angle, dir + 180) <= by), q = go(rig, dir), a = dir / DEG;
    if (near) { assert.ok(q.kin && apart((Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI, dir) < 25, `${sig} ${mid} ${dir}`); caught.push(`${sig} ${mid ?? 'as it opens'} ${dir}`); continue; }
    if (q.kin) continue;                                                   // (the middle stands on a way of another kind of center: that one, half a degree aside at the most)
    assert.ok(Math.hypot(q.axis[0] + Math.sin(a), q.axis[1] - Math.cos(a), q.axis[2]) < 1e-12 && !q.over, `${sig} ${mid ?? 'as it opens'} ${dir}: ${q.axis}`); straight++;
  }
  // (as they open these are all: a link made at the page's own first view of a ball, with a point of the compass)
  assert.deepEqual(caught.filter((x) => x.includes('opens')).sort(), ['225', '*225', '22(10)'].flatMap((sig) => [`${sig} as it opens 0`, `${sig} as it opens 180`]).sort());
  assert.ok(straight > 1000, `${straight} went straight, ${caught.length} along a way: ${caught.join(', ')}`);
  // (until a point of the compass meant itself within half a degree and no farther 38 of 1419 such links opened on another circle, with the ball led over by up to 39 degrees. On the page of before none did)
  const roll = lot(47); let links = 0, other = 0;
  for (const sig of ['332', '*332', '3*2', '432', '*432', '532', '*532', '223', '2*3']) for (let i = 0; i < 80; i++) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; if (i % 3) anyhow(m, roll); else { const k = kindsOf(m); bring(m, k[(i / 3) % k.length].p); }
    const small = dialOf(rig).filter(({ line }) => !line); if (go(rig, small[Math.floor(small.length * roll())].deg).kin) continue; rig.run(10 + Math.floor(600 * roll()));
    const twin = createPlayRig(sig); applyViewSphere(twin.m.st, viewTokenSphere(m.st)); const on = (r) => apply3(transpose3(r.m.st.view), r.ctrl.getPlay().axis); go(twin, ctrl.getPath().dir);
    links++; if (len3(cross3(on(twin), on(rig))) > 1e-3) { other++; assert.ok(larger(twin).some(({ deg }) => deg === ctrl.getPath().dir), `${sig}, ${ctrl.getPath().dir}: ${on(twin)}, and it was ${on(rig)}`); }
  }
  assert.ok(links > 500 && other < 0.02 * links, `${other} of ${links} links`);
});

test('a hand that turns the ball under Play takes its way along, as he asked on 14 Dec, and the dial and the address say where it goes then; the dot that is lit, pressed again, leads the ball back to its way, and so does any other', () => {
  const roll = lot(9); let hands = 0, back = 0;
  for (const sig of ['332', '432', '*432', '532', '*532', '*225', '2*3', '1', '55', 'x']) for (let i = 0; i < 6; i++) {
    const first = kindsOf(createPlayRig(sig).m)[0], rig = first && i % 2 === 0 ? withIn(sig, first.id) : createPlayRig(sig), { m, ctrl } = rig, dots = larger(rig);
    go(rig, dots.length ? dots[i % dots.length].deg : 45); rig.run(20 + Math.floor(200 * roll()));
    const what = `${sig}, hand ${i}`, was = ctrl.getPlay().axis.slice(), V = m.st.view.slice(), a = 2 * Math.PI * roll(), t = 0.2 + 0.5 * roll();
    // (a drag, a little in each picture)
    for (let k = 0; k < 20; k++) { stepSphere(m.st, (Math.cos(a) * t) / 20, (Math.sin(a) * t) / 20, (0.6 * roll()) / 20); rig.run(1); }
    const q = ctrl.getPlay(), on = apply3(transpose3(m.st.view), q.axis);
    assert.ok(len3(cross3(on, apply3(transpose3(V), was))) < 1e-9, `${what}: it is the same axis on the ball`);
    const heading = (Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI, { dir } = ctrl.getPath();
    assert.ok(apart(heading, dir) <= (q.kin ? 1.5 : 0.75) + 1e-9 && !q.over, `${what}: it goes to ${heading}, and says ${dir}`);
    const lit = dialOf(rig).reduce((best, x) => (apart(x.deg, dir) < apart(best.deg, dir) ? x : best)); assert.ok(apart(lit.angle, heading) < 1.6, `${what}: ${JSON.stringify(lit)} is lit`);
    hands++;
    // (a pace below nought, as an address can have it, takes it back along the very circle, and one above it on again)
    for (const sense of [-1, 1]) { ctrl.setPath({ rate: sense, dir }, true); rig.run(1); const now = apply3(transpose3(m.st.view), ctrl.getPlay().axis); assert.ok(len3(cross3(now, on)) < 1e-9 && sense * dot3(now, on) > 0 && ctrl.getPath().dir === dir, `${what}: turned about, about ${now} for ${on}`); }
    // (pressed again: ctrl.aimAgain, which the dial calls)
    if (Math.abs(q.axis[2]) < 1e-3) continue;
    const stood = m.st.view.slice(); press(rig, lit.deg); ctrl.aimAgain(); assert.deepEqual(m.st.view, stood, 'a press moves nothing at once');
    heldFrames(rig, 200, what); const now = ctrl.getPlay();
    assert.ok(Math.abs(now.axis[2]) < 1e-12 && !now.over, `${what}: ${now.axis}`); if (now.kin && now.legs.list) { assert.ok(atEnd(rig) < 1e-6, what); back++; }
  }
  assert.ok(hands === 60 && back > 10, `${hands} hands, ${back} led back to a way from center to center`);
});

test('a hand turns the ball under Play, and then he presses Reload, or chooses a place of its list: Play goes on from there by the dot that he chose, and not by the angle that the hand had made of it, whatever its pace is by then', () => {
  globalThis.requestAnimationFrame ??= () => 0;
  // (the page's own way home, page-places.js; whatever else of the page it speaks to does nothing)
  const nobody = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : nobody), apply: () => nobody });
  const homeOf = ({ m, ctrl }) => createPagePlaces({
    page: { view: { m, chartKind: 'disc' }, pane: {}, hand: {}, choice: { centreAt: null }, layout: {} }, dom: { $: () => null }, ask: { hasPattern: () => true, onBand: () => false, activeEuclidChart: () => 'plane', zoomTold: () => 1 },
    parts: { disc: nobody, fluid: nobody, meters: nobody, loop: nobody, charts: nobody, cuts: nobody, words: nobody, print: { lent: () => false }, url: { address() {}, touch() {} }, pane: { pane: null, paneBuild() {}, panePush() {}, settleAll() {} }, aim: { uhpAngleFor: () => 0, aim: {}, aimNow() {}, aimedDisc: () => false }, camera: { standAnew() {} }, timeColor: { tcCardBase: () => null }, play: ctrl },
  });
  let ways = 0, changed = 0;
  for (const sig of ['332', '432', '*532', '223', '1', 'x']) for (const goes of [true, false]) for (const swiped of [false, true]) {
    let hand = false, swipe = null;
    const rig = createPlayRig(sig, { deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), { m, ctrl } = rig, dir = larger(rig)[0]?.deg ?? 45, kin = go(rig, dir).kin, home = m.st.view.slice(); rig.run(150);
    hand = true; if (swiped) swipe = { steering: true, dir: [0.6, 0.8], seq: 1, kind: 'flick' }; for (let k = 0; k < 20; k++) { stepSphere(m.st, 0.012, 0.016, 0.003); rig.run(1); } hand = false; rig.run(60);
    const what = `${sig}, ${dir}, ${goes ? 'as it goes' : 'stopped'}${swiped ? ', after a swipe' : ''}`; if (ctrl.getPath().dir !== dir) changed++;
    ctrl.setPath({ ...ctrl.getPath(), rate: 2 }, true); rig.run(10);
    if (!goes) ctrl.stopPlay();
    homeOf(rig).wayHome(); assert.ok(goes || len3(m.st.view.map((v, i) => v - home[i])) < 1e-9, `${what}: ${m.st.view}`); if (!goes) ctrl.goOn(true);
    assert.ok(ctrl.isOn() && ctrl.getPath().dir === dir && ctrl.getPlay().kin === kin, `${what}: ${ctrl.getPath().dir}, on a way of ${ctrl.getPlay().kin}`); if (kin) ways++;
  }
  assert.ok(ways > 10 && changed > 15, `${ways} ways, and the hand had changed ${changed} numbers`);
});

test('another pace is the same way gone along faster or slower, on a ball that a hand has turned too, and while it is still led over', () => {
  for (const sig of ['432', '*532', '1']) for (const led of [false, true]) {
    const rig = createPlayRig(sig), { m, ctrl } = rig; go(rig, larger(rig)[0]?.deg ?? 45); rig.run(led ? 12 : 200);
    if (!led) { stepSphere(m.st, 0.3, 0.1, 0.05); rig.run(2); }
    const on = () => apply3(transpose3(m.st.view), ctrl.getPlay().axis), was = on(), { v } = ctrl.getPlay(), over = !!ctrl.getPlay().over;
    assert.equal(over, led && sig !== '1', `${sig}: ${led}`);
    ctrl.setPath({ ...ctrl.getPath(), rate: 4 }, true); heldFrames(rig, 30, `${sig}, ${led}`);
    assert.ok(led || len3(cross3(on(), was)) < 1e-9, `${sig}: the same axis on the ball`);
    rig.run(180); assert.ok(ctrl.getPlay().v > 2.5 * v, `${sig}: ${v}, and then ${ctrl.getPlay().v}`);
    if (led && sig !== '1') { const { over } = ctrl.getPlay(), miss = atEnd(rig); assert.ok(!over && miss < 1e-6, `${sig}: ${miss}`); }
  }
});

test('"Every time I press play and stop, it starts scrolling in a different direction" (his note of 8 Dec 2026), on a ball: stopped and set going it is on the same circle, and with a pace below nought it goes back along that; on its way, while it is still led over to it, and by a point of the compass', () => {
  const roll = lot(17), seen = { led: 0, way: 0, straight: 0, beside: 0 };
  for (const sig of ['332', '*332', '3*2', '432', '*432', '532', '*532', '223', '*225', '2*3', '22(13)', '1', '55', 'x']) for (let i = 0; i < 40; i++) {
    const rig = createPlayRig(sig), { m, ctrl } = rig, rate = i % 3 ? 1 : -1; anyhow(m, roll);
    const dots = i % 4 && larger(rig).length ? larger(rig) : dialOf(rig), { deg } = dots[Math.floor(dots.length * roll())]; ctrl.setPath({ rate, dir: null }, true); press(rig, deg); ctrl.goOn(true);
    rig.run(5 + Math.floor((i % 2 ? 60 : 500) * roll()));
    const on = () => apply3(transpose3(m.st.view), ctrl.getPlay().axis), is = (sense, what) => { const now = on(); assert.ok(len3(cross3(now, was)) < 1e-9 && sense * dot3(now, was) > 0, `${sig}, ${deg} at ${rate}, ${what}: about ${now}, and it was ${was}`); };
    const { kin, over } = ctrl.getPlay(), was = on(), { dir } = ctrl.getPath();
    // (straight by a point of the compass it may have come to where a way lies on that very degree: its larger dot is there beside the lit one, and Play goes straight on. Until this test asked for that, 60 of 1761 such stops had it led over to the way, by up to 39 degrees)
    const again = (sense, what) => {
      const V = m.st.view.slice(), left = ctrl.getPlay().over?.by ?? 0; ctrl.stopPlay(); ctrl.setPath({ rate, dir }, true);
      const lit = dialOf(rig).filter((x) => x.deg === dir); ctrl.goOn(true); const q = ctrl.getPlay(); assert.deepEqual(m.st.view, V);
      assert.ok(lit.some(({ line, angle }) => line === !!kin && (kin || angle === dir)) && q.kin === kin, `${sig}, ${deg}, ${what}: at rest ${dir} is ${JSON.stringify(lit)}, and Play goes on a way of ${q.kin}, and was on one of ${kin}`);
      if (!kin && larger(rig).some(({ angle }) => apart(angle, dir) <= 1.5)) seen.beside++;
      is(sense, what); assert.ok(Math.abs((q.over?.by ?? 0) - left) < 1e-9, sig);
    };
    again(1, 'stopped and set going');
    heldFrames(rig, i % 8 < 4 ? 20 : 200, sig); if (kin && i % 8 >= 4) { const miss = atEnd(rig); assert.ok(miss < 1e-6, `${sig}, set going again: ${miss} from the middle`); rig.run(1); }
    ctrl.setPath({ rate: -rate, dir }, true); assert.equal(ctrl.getPath().dir, dir); heldFrames(rig, 200, sig); is(-1, 'turned about');
    if (ctrl.getPlay().kin) { const miss = atEnd(rig); assert.ok(!ctrl.getPlay().over && miss < 1e-6, `${sig}: ${miss} from the middle`); }
    again(1, 'turned about at rest'); seen[over ? 'led' : kin ? 'way' : 'straight']++;
  }
  assert.ok(seen.led > 100 && seen.way > 100 && seen.straight > 100 && seen.beside > 3, JSON.stringify(seen));
});

/** A rig whose view of the ball can be another while Play goes, as the page does it (page-charts.js, setChart): the ball stands for that view, and then Play is put down and taken up. */
function lookedAt(sig) {
  let chart = 'globe';
  const rig = createPlayRig(sig, { deps: {
    getSphereChart: () => chart, movePattern: ([x, y], [u, v]) => { assert.ok(isSheetChart(chart)); panPeirce(rig.m.st, u - x, v - y); },
    getDisc: () => ({ stop() {}, hasHand: () => false, moving: () => false, swipeInfo: () => null, euclidGeom: () => null, paintView: () => ({ kind: 'S', W: 1717, H: 852, zoom: 1, originScale: 400, sphereGeom: sphereChartGeom(chart, 1717, 852, rig.m.st.peircePan, 1) }) }),
  } });
  return { ...rig, take(to) { const asked = rig.ctrl.asked(); chart = to; standSphere(rig.m.st, to); rig.ctrl.clearPlay(); if (asked) rig.ctrl.takeUp(asked); } };
}

test('a look at another view of the ball, or at a map of it, while Play goes: back on the globe it goes on along the very circle, by the same number; and on a map the dot that is lit is the way that the map goes', () => {
  const roll = lot(29); let kept = 0, led = 0;
  for (const sig of ['332', '432', '*532', '223', 'x']) for (const view of sphereChartsFor(sphereSubtype(createPlayRig(sig).m)).filter((c) => c !== 'globe')) for (let i = 0; i < 8; i++) {
    const rig = lookedAt(sig), { m, ctrl } = rig; anyhow(m, roll);
    const dots = i % 2 && larger(rig).length ? larger(rig) : dialOf(rig); ctrl.setPath({ rate: i % 3 ? 1 : -1, dir: null }, true); press(rig, dots[Math.floor(dots.length * roll())].deg); ctrl.goOn(true); rig.run(5 + Math.floor((i % 4 < 2 ? 40 : 500) * roll()));
    const on = () => apply3(transpose3(m.st.view), ctrl.getPlay().axis), was = on(), { dir } = ctrl.getPath(), { kin, over } = ctrl.getPlay(), left = over?.by ?? 0, what = `${sig}, ${dir}, ${view}`;
    rig.take(view); rig.run(40); assert.equal(ctrl.getPath().dir, dir, what);
    if (isSheetChart(view)) {
      const { tickPoints, lit } = ctrl.pathDial(), { t } = ctrl.getPlay(), goes = (Math.atan2(t[1], t[0]) * 180) / Math.PI + (ctrl.getPath().rate < 0 ? 180 : 0), own = tickPoints.find(({ deg }) => deg === lit);
      assert.ok(own && apart(own.angle, goes) < 1e-6, `${what}: it goes to ${goes}, and ${JSON.stringify(own)} is lit`);
      rig.take('globe');
      const now = on(), q = ctrl.getPlay(); assert.ok(len3(cross3(now, was)) < 1e-9 && dot3(now, was) > 0 && q.kin === kin && Math.abs((q.over?.by ?? 0) - left) < 1e-9, `${what}, and back: about ${now}, and it was ${was}`);
    } else { const now = on(); assert.ok(len3(cross3(now, was)) < 1e-9 && dot3(now, was) > 0 && ctrl.getPlay().kin === kin, `${what}: about ${now}, and it was ${was}`); }
    kept++; if (left) led++;
  }
  assert.ok(kept > 150 && led > 30, `${kept} looks, ${led} of them while the ball was still led over`);
});

test('as Play goes straight by a point of the compass and a way from center to center comes to lie on that very degree, its larger dot is no dead press: it takes Play over', () => {
  const roll = lot(23); let taken = 0;
  for (const sig of ['332', '3*2', '432', '532', '*532', '223', '2*5']) for (let i = 0; i < 6; i++) {
    const rig = createPlayRig(sig), { ctrl } = rig; anyhow(rig.m, roll); if (go(rig, 45 * i).kin) continue;
    let twin = null; for (let k = 0; k < 3000 && !twin; k++) { rig.run(1); twin = dialOf(rig).find(({ deg, line }) => line && deg === 45 * i); }
    if (!twin || ctrl.getPlay().kin) continue;
    const V = rig.m.st.view.slice(); press(rig, twin.deg); ctrl.aimAgain(); assert.deepEqual(rig.m.st.view, V, 'a press moves nothing at once'); heldFrames(rig, 200, sig);
    const q = ctrl.getPlay(), miss = atEnd(rig); assert.ok(q.kin && !q.over && miss < 1e-6, `${sig}, ${45 * i}: ${q.kin}, ${miss} from the middle`); taken++;
  }
  // (and where Play has stopped there: set going it goes straight on, and by a press on that dot it takes the way. What the press does: page-pops.js, onAimed)
  let stopped = 0;
  for (let i = 0; i < 600; i++) {
    const rig = createPlayRig(i % 2 ? '432' : '*432'), { ctrl } = rig, dir = 45 * (i % 8); bring(rig.m, kindsOf(rig.m)[i % 3].p); if (go(rig, dir).kin) continue;
    rig.run(20 + Math.floor(700 * roll())); ctrl.stopPlay(); const at = dialOf(rig).filter(({ deg }) => deg === dir); if (at.length < 2) continue;
    ctrl.goOn(true); assert.ok(!ctrl.getPlay().kin, `${dir}, set going`); ctrl.stopPlay(); ctrl.aimAgain(); ctrl.goOn(true); assert.ok(ctrl.getPlay().kin && ctrl.getPath().dir === dir, `${dir}, pressed: ${JSON.stringify(at)}`); stopped++;
  }
  assert.ok(taken > 10 && stopped > 10, `${taken} taken as it went, ${stopped} at rest`);
});

test('a swipe takes a ball off its way from center to center: the lit dot is a small one then, where the swipe has it go, and the larger ones are still those of that kind of center', () => {
  for (const [sig, id] of [['*532', 'f0'], ['532', 'f2'], ['432', 'f0'], ['223', 'f2']]) for (const led of [false, true]) {
    let hand = false, swipe = null;
    const rig = createPlayRig(sig, { deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), { m, ctrl } = rig;
    bring(m, kindsOf(m).find((x) => x.id === id).p); if (led) stepSphere(m.st, 0.1, 0.17, 0);
    go(rig, larger(rig)[0].deg); rig.run(led ? 20 : 170); const q = ctrl.getPlay(), what = `${sig}, ${id}, ${led ? 'led over' : 'on its way'}`; assert.ok(q.kin === id && !!q.over === led, `${what}: ${q.kin}, ${JSON.stringify(q.over)}`);
    hand = true; swipe = { steering: true, dir: [0.8, -0.6], seq: 1, kind: 'flick' }; for (let k = 0; k < 15; k++) { stepSphere(m.st, 0.012, 0.016, 0); rig.run(1); } hand = false; heldFrames(rig, 120, what);
    const { dir } = ctrl.getPath(), dots = dialOf(rig), lit = dots.filter(({ deg }) => deg === dir);
    assert.ok(!q.kin && !q.over && q.about === id && apart(dir, (Math.atan2(-0.6, 0.8) * DEG + 360) % 360) < 1, `${what}: ${dir}, ${q.kin}, ${q.about}`);
    assert.ok(lit.length === 1 && !lit[0].line && apart(lit[0].angle, (Math.atan2(-q.axis[0], q.axis[1]) * 180) / Math.PI) < 1e-6 && dots.filter(({ line }) => line).length === manyOf(sig, kindsOf(m), kindsOf(m).findIndex((x) => x.id === id)), `${what}: ${JSON.stringify(dots)}`);
  }
  // (and on a sheet, whose ways are its own)
  for (const sig of ['*532', 'x']) for (const chart of ['peirce', 'lee', 'mercator']) {
    let hand = false, swipe = null;
    const rig = createPlayRig(sig, { chart, deps: { getDisc: () => ({ stop() {}, hasHand: () => hand, moving: () => false, swipeInfo: () => swipe, euclidGeom: () => null, paintView: rig.paintView }) } }), { ctrl } = rig, ways = larger(rig).length, what = `${sig} on ${chart}`;
    go(rig, 180); rig.run(60); assert.equal(ctrl.getPath().dir, 180, what);
    hand = true; swipe = { steering: true, dir: [0.8, -0.6], seq: 1, kind: 'flick' }; rig.run(15); hand = false; rig.run(120);
    const { dir } = ctrl.getPath(), dots = dialOf(rig), lit = dots.filter(({ deg }) => deg === dir);
    assert.ok(dir === 323 && lit.length === 1 && !lit[0].line && dots.length === ways + 1, `${what}: ${dir}, ${JSON.stringify(dots)}`);
    press(rig, 0); ctrl.aimAgain(); rig.run(3); assert.ok(ctrl.getPlay().t[0] > 1 - 1e-9 && ctrl.getPlay().len > 0 && dialOf(rig).length === ways, `${what}: ${ctrl.getPlay().t}`);
  }
});

test('the ways that the dots name are the great circles through two next centers and no other: told apart from the ball\'s own points', () => {
  // (the pole of each way stands a quarter round from both, and the ball turned about it by the distance of the two takes the one to the other)
  let ways = 0;
  for (const sig of BALLS) for (const { id } of kindsOf(createPlayRig(sig).m)) {
    const rig = withIn(sig, id), kin = pointsOf(rig.m).filter((c) => c.id === id), here = kin.reduce((a, b) => (far(rig.m, b.p) < far(rig.m, a.p) ? b : a)).p;
    for (const { deg } of larger(rig)) {
      const { axis } = go(rig, deg), like = kin.filter(({ p }) => Math.abs(dot3(p, axis)) < 1e-6).map(({ p }) => { const turned = Math.atan2(dot3(cross3(p, here), axis), dot3(p, here)); return { p, turned: (turned + 2 * Math.PI) % (2 * Math.PI) }; }).filter(({ turned }) => turned > 1e-6 && turned < 2 * Math.PI - 1e-6).sort((a, b) => a.turned - b.turned);
      const next = like[0], half = norm3([0, 1, 2].map((i) => here[i] + next.p[i])), d = (p) => Math.acos(Math.max(-1, Math.min(1, dot3(p, half))));
      assert.ok(len3([0, 1, 2].map((i) => apply3(rodrigues(...scale3(axis, next.turned)), next.p)[i] - here[i])) < 1e-6, `${sig} ${id} ${deg}`);
      assert.ok(kin.every(({ p }) => d(p) > next.turned / 2 - 1e-6), `${sig} ${id} ${deg}: no other is nearer to the half of the way`);
      rig.ctrl.stopPlay(); ways++;
    }
  }
  assert.ok(ways > 80, `${ways} ways`);
});
