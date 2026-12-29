// A visit to a flow on a card that is late, with the page's own pacer, meter and governor behind one another (test/support/late-card.js).
//
// "Feedback to OrbiFlow: I'm looking at, 2222 on my iPad, and I see significant jitteriness" (Mon 28 Dec 2026, 15:13). That view, Jets with every
// generator turning time round, was drawn sixty times a second for a minute and then forty-eight to fifty-one times for four and a half more, the
// middle picture 19.5 ms after the one before, a fifth of them late, with nothing touched; level 1 was given and brought nothing. After nineteen
// minutes asleep it kept time again: the device had been warm. Here such a card is played in the four ways that WebKit may wait for one (nobody
// can look from outside), and in Chrome on the laptop and on a phone; and beside it all that is late and is no card's doing.
// What the governor makes of a look: test/governor-softer.test.js. What a step costs and how it looks: tools of the lane's report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { costOf, dice, IPAD, LAPTOP, PHONE, said, visit, WAYS } from './support/late-card.js';

/** A card that needs `ms` for a whole picture, a twentieth more or less with each. */
const taking = (ms, r = dice(Math.round(100 * ms))) => (i, step) => costOf(ms, step) * (0.95 + 0.1 * r());
/** Every one of the devices, and each way that is not known. */
const EVERYWHERE = [...WAYS.map((way) => [`an iPad, ${way.hz} Hz, a frame waits for ${way.waitsFor}`, way]),
  ...[60, 120].flatMap((hz) => [[`the laptop in Chrome, ${hz} Hz`, { device: LAPTOP, hz }], [`a phone, ${hz} Hz`, { device: PHONE, hz }]])];

test('his iPad, warm in the middle of his 2222: fifty pictures a second and a seventh lost, and with a softer picture sixty', () => {
  // The way of the four that his numbers fit: 120 beats a second, and a frame waits until the card is through with all but the last picture.
  const way = { hz: 120, waitsFor: 'all but the last', seconds: 60 }, r = dice(1), warm = (i, step, second) => costOf(second < 5 ? 15 : 19.5, step) * (0.97 + 0.06 * r());
  const before = visit({ ...way, card: warm, isWhole: true }).of(20, 60), after = visit({ ...way, card: warm }), then = after.of(20, 60);
  assert.ok(before.hz > 50 && before.hz < 52.5 && before.middle > 19 && before.middle < 20 && before.lostPer1000 > 120, JSON.stringify(before));
  assert.ok(then.hz > 59 && then.middle < 16.8 && then.lostPer1000 < 8, `${JSON.stringify(then)}: ${said(after)}`);
  // (cold it keeps time, and is whole; three steps in the first five seconds of being warm, and its level is not touched)
  assert.ok(after.steps[0][0] > 5 && after.steps[2][0] < 10 && after.step >= 3, said(after));
  assert.deepEqual(after.levels, []);
});

test('in every way that a browser may wait for its card a late one gets as many pictures as it can, and one in time keeps all of its own', () => {
  for (const [who, way] of EVERYWHERE) {
    const inTime = visit({ ...way, seconds: 24, card: taking(12) });
    assert.deepEqual([inTime.steps, inTime.levels, inTime.lost < 1], [[], [], true], `${who}, 12 ms: ${said(inTime)}`);
    // (what each of them can still do: with all but the last waited for, and in Chrome, a card has the whole of a picture's time; with the last, what the script leaves of it)
    const waits = way.waitsFor === 'last', isPhone = way.device === PHONE, ms = waits ? 16 : 20;
    const [before, after] = [true, false].map((isWhole) => visit({ ...way, seconds: 36, card: taking(ms), isWhole })), [b, a] = [before, after].map((v) => v.of(12, 36));
    assert.ok(b.lostPer1000 > 45, `${who}, ${ms} ms, whole: ${b.lostPer1000.toFixed(0)} lost of a thousand`);
    assert.ok(a.lostPer1000 < (isPhone ? 0.8 * b.lostPer1000 : 12), `${who}, ${ms} ms: ${a.lostPer1000.toFixed(0)} lost of a thousand for ${b.lostPer1000.toFixed(0)}, ${said(after)}`);
    // (and never more than sixty a second, which a screen would show unevenly: src/vendor/motion/motion-60hz.js, SOONEST_OF_ITS_OWN)
    assert.ok(a.hz <= 60.5 && after.step > 0, `${who}: ${a.hz.toFixed(1)} a second`);
  }
});

test('what is late and is not the card\'s makes no picture softer', () => {
  const each = (n, ms) => (i) => (i % n === n >> 1 ? ms : 0);
  for (const [who, what] of [
    ...[30, 100, 400].map((ms) => [`the system stops the page for ${ms} ms every three seconds`, { stall: each(200, ms) }]),
    ['for 30 ms twice a second', { stall: each(30, 30) }],
    ['WebKit begins one frame in ten seven ms late, with the card idle', { stall: each(10, 20) }],
    ['a script of 40 ms every three seconds', { script: (i) => 3.4 + each(200, 37)(i) }], ['one of 380 ms', { script: (i) => 3.4 + each(200, 377)(i) }], ['one of 20 ms for each picture', { script: () => 20 }],
    ['one picture that takes the card 120 ms, every seven seconds', { card: (i, k) => costOf(4.3, k) + each(400, 116)(i) }],
    ['a print\'s first twelve pictures, 30 ms each', { card: (i, k) => (i > 60 && i < 84 && i % 2 ? 30 : costOf(4.3, k)) }],
    ['thirty beats a second, by a battery saver, from the fifth second', { later: [5, 30] }], ['a screen that goes from 120 to 60', { later: [5, 60] }],
  ]) for (const [device, way] of EVERYWHERE) {
    const v = visit({ seconds: 14, ...way, ...what });
    assert.deepEqual(v.steps, [], `${device}; ${who}: ${said(v)}`);
  }
});

test('a card that has cooled has its picture back a step at a time, and one that has not is not tried without end', () => {
  const way = { hz: 120, waitsFor: 'all but the last' }, r = dice(7), near = () => 0.97 + 0.06 * r();
  const cooled = visit({ ...way, seconds: 220, card: (i, step, second) => costOf(second < 60 ? 19.5 : 12, step) * near() });
  assert.equal(cooled.step, 0, said(cooled));
  const back = cooled.steps.filter(([at]) => at > 62);
  assert.ok(back.every(([, , why]) => why === 'card-on-time') && back.every(([at], k) => !k || at - back[k - 1][0] >= 20), JSON.stringify(back));
  assert.ok(cooled.of(62, 220).lostPer1000 < 1, 'and nothing is lost on the way');
  // warm for five minutes: it tries for a sharper picture after 20 s, 40 s, 80 s, …
  const warm = visit({ ...way, seconds: 300, card: (i, step) => costOf(19.5, step) * near() }), tries = warm.steps.filter((x) => x[2] === 'card-on-time').map((x) => x[0]);
  assert.ok(tries.length >= 2 && tries.length <= 5, JSON.stringify(tries));
  assert.ok(warm.of(20, 300).lostPer1000 < 9, `${warm.of(20, 300).lostPer1000} lost of a thousand`);
  // and after nineteen minutes asleep it is whole again in some seconds
  const slept = visit({ ...way, seconds: 1300, rests: [[60, 1200]], card: (i, step, second) => costOf(second < 100 ? 19.5 : 12, step) * near() });
  assert.equal(slept.step, 0);
  assert.ok(slept.steps.at(-1)[0] < 1240, JSON.stringify(slept.steps));
});

test('a card that no softer picture helps has the whole of it back, and is let alone for a while', () => {
  // (as late whatever it draws: corners and not pixels)
  for (const [who, way] of EVERYWHERE.filter(([, w]) => w.device !== PHONE && w.hz === 120)) {
    const v = visit({ ...way, seconds: 28, card: () => 24 });
    assert.equal(v.step, 0, `${who}: ${said(v)}`);
    assert.equal(v.steps.filter((x) => x[1] === 1 && x[2] === 'card-late').length, 1, `${who}: ${said(v)}`);
  }
});
