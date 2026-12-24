// A level past its class is for a card that stays late (src/plan-late.js, src/governor.js). Here the card is in time, and something else is
// not: the screen's own rate, a browser that holds its clock, the machine. The page's own pacer, its meter and the governor stand behind one
// another, through minutes of beats. (A reader of the join of six finished branches found each of these, Wed 23 Dec 2026: the one branch gave
// the governor the pictures lost, the other the levels that go by them. Each was right alone.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGovernor } from '../src/governor.js';
import { createSyncMonitor } from '../src/vsync.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { resetFlags } from '../src/flags.js';
import { defineKnob, clearForcedKnobs } from '../src/knobs.js';

const DESK = { isPhone: false, isTouch: false };
const CARDS = {
  'an Iris Xe in Firefox': { renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0), or similar', ...DESK },
  'a GeForce in Firefox': { renderer: 'ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', ...DESK },
  'a small phone': { renderer: 'ANGLE (ARM, Mali-G57 MC2, OpenGL ES 3.2)', isPhone: true, isTouch: true },
  'a UHD 620 in Chrome': { renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)', ...DESK },
};

/**
 * Motion on one device through `stretches`, one after another: [the browser's clock in Hz, for how many seconds, which of its beats never
 * come (none)]. Every beat that comes is on time. `card`: what the card tells of a picture, by the level (nothing: it does not tell).
 */
function visit(who, stretches, card = null) {
  resetFlags(); clearForcedKnobs(); defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], 14);
  const pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz' }), { maxClockHz: 240 }), moves = [];
  const mon = createSyncMonitor({ targetHz: 60, trust: false, maxClockHz: 240, slowScreens: true });
  let t = 2000, drawn = 0;
  const gov = createGovernor({ ...CARDS[who], search: '', hash: '', onTierChange: (s) => moves.push([Math.round((t - 2000) / 100) / 10, s.tier, s.reason]) });
  for (let k = 0; k < 40; k++) pacer.observeTs(1000 + k * 1000 / stretches[0][0]);
  pacer.resetCadence();
  const meter = { stats: () => Object.assign(mon.runStats(), { cardMs: card ? card[gov.tier] : 0, canTell: !!card }) }, isFluid = true;
  for (const [hz, seconds, isMissed = () => false] of stretches) for (let k = 0; k < seconds * hz; k++) {
    t += 1000 / hz;
    if (isMissed(k)) continue;
    const { draw } = pacer.step(t);
    mon.clock(t, 0); mon.handed(t, 0.4);
    if (!draw) continue;
    drawn++;
    const { hz: beat, div } = pacer.snapshot();
    mon.frame('pattern', t, beat, div);
    gov.noteMotion(t, { workloadKey: 'a', hardMotion: false, isFluid });
    gov.sample(t, meter, { isFluid });
  }
  const { tier, mode } = gov;
  gov.dispose();
  return { tier, mode, moves, drawn };
}

test('a page that is on time at every beat moves no level, whatever the screen\'s rate', () => {
  // (at 90 Hz a picture is drawn in every second refresh, 45 a second, and the account of skips says that a quarter of sixty is missing.
  // Not here: 85 Hz, where the pacer thinks it draws in every beat and draws in every second one)
  for (const who of ['an Iris Xe in Firefox', 'a GeForce in Firefox', 'a small phone']) for (const [hz, pictures] of [[50, 50], [60, 60], [75, 75], [90, 45], [100, 50], [120, 60], [144, 72], [165, 55], [240, 60]]) {
    const r = visit(who, [[hz, 40]]);
    assert.ok(Math.abs(r.drawn / 40 - pictures) < 1, `${hz} Hz: ${r.drawn / 40} pictures a second`);
    assert.deepEqual(r.moves, [], `${who}, ${hz} Hz`);
  }
});

test('a small card that is in time comes back to its level after a battery saver, and after some seconds of something else in the machine', () => {
  // (Chrome holds its clock at 30 Hz while the battery is low. The card takes 12 ms, and 5.5 at level 3: too long for level 2 to be given back
  // from there, and short enough for every picture. However many of its pictures something else takes for some seconds, the card was at work
  // for less than half of that time)
  const every = (n) => (k) => k % n === n - 1, only = (n) => (k) => k % n !== 0;       // one beat in n is lost; one in n is given
  const busy = [['one beat in five lost', every(5)], ['one in four', every(4)], ['one in three', every(3)], ['half', every(2)], ['two in three', only(3)], ['three in four', only(4)]];
  for (const card of [[24, 12, 12, 5.5], [21, 10.5, 10.5, 4.2]]) for (const [what, stretches] of [
    ['a minute at 30 Hz', [[60, 20], [30, 60], [60, 120]]],
    ...busy.flatMap(([said, missed]) => [3, 6].map((seconds) => [`${said} for ${seconds} s`, [[60, 20], [60, seconds, missed], [60, 60]]])),
  ]) {
    const r = visit('a UHD 620 in Chrome', stretches, card);
    assert.ok(r.tier === 1 && r.moves.every(([, level]) => level < 3), `${card[1]} ms, ${what}: ${JSON.stringify(r.moves)}`);
  }
});

test('a strong desk that three seconds of something else let go has its lock back, though a picture a second goes on coming late', () => {
  const r = visit('a GeForce in Firefox', [[60, 3, (k) => k % 3], [60, 60, (k) => k % 60 === 7]]);
  assert.deepEqual([r.tier, r.mode, r.moves.map((m) => m[2])], [0, 'locked', ['card-late', 'calm-recovery']], JSON.stringify(r.moves));
});

test('once all is on time again no level goes down, however long the machine was busy before', () => {
  for (const who of ['a GeForce in Firefox', 'an Iris Xe in Firefox']) for (const busy of [10, 17]) {
    const r = visit(who, [[60, busy, (k) => k % 2], [60, 60]]);
    assert.deepEqual(r.moves.filter(([at, , why]) => at > busy + 1.5 && why === 'card-late'), [], `${who}, busy for ${busy} s: ${JSON.stringify(r.moves)}`);
  }
});
