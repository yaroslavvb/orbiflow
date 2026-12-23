// The pace: on a pretended chip in a pretended browser, pictures come in time, and the ink is no coarser than it has to be.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPace } from '../stage/pace.js';

const DOTS = 3.7e6; // his laptop's stage
/** A stage that plays. The browser gives a picture every `beat` ms, or as many beats later as the chip needs: the ink takes `fixed` ms and
 *  `full` ms more when it is as fine as the canvas, and what a coming film was given takes `dear` times as long as it should. */
function stage({ coarse = false, told = true, beat = 1000 / 60, fixed = 1, full = 4, dear = 1, wait = 12 } = {}) {
  const pace = createPace(coarse), chip = { beat, full, dots: DOTS, knock: () => false };
  let n = 0, gap = beat, work = 0;
  pace.fit(DOTS);
  for (let i = 0; i < wait; i++) pace.next(beat, { blank: true, coming: false, hand: false, playing: true, ink: 0 }); // the first film is being solved
  if (told) pace.time(fixed + full / 16, fixed + full / 4);
  /** So many pictures; `film` is the time a film takes to make ready, one after another, and `hand` whether a hand drags. */
  const play = (count, { film = 0, hand = false } = {}) => {
    const seen = { late: 0, films: 0, scales: [], least: 1, ms: 0 };
    for (let left = film; count-- > 0; n++) {
      const spare = pace.next(gap, { blank: false, coming: film > 0, hand, playing: true, ink: pace.fine });
      if (film) { work += spare * dear; left -= spare; if (left <= 0) { left += film; seen.films += 1; } }
      const need = fixed + chip.full * (chip.dots / DOTS) * pace.fine ** 2 + work; work = 0;
      gap = chip.beat * (Math.ceil(need / chip.beat - 1e-9) + (chip.knock(n) ? 1 : 0));
      seen.ms += gap; seen.late += gap > 1.3 * chip.beat; seen.scales.push(pace.scale); seen.least = Math.min(seen.least, pace.fine);
    }
    return seen;
  };
  return { pace, chip, play };
}
const rises = (scales) => scales.filter((v, i) => i && v > 1.1 * scales[i - 1]).length;

test('a quick chip draws the ink as finely as the canvas is, and no picture is late', () => {
  const { pace, play } = stage(), seen = play(3000);
  assert.equal(seen.late, 0); assert.equal(pace.scale, 1); assert.equal(seen.least, 1);
});

test('a slow chip that was timed starts coarse enough, and tries finer ink now and then at the cost of two late pictures', () => {
  const { pace, play } = stage({ full: 40 }), seen = play(3600); // a minute
  assert.ok(seen.scales[0] < 0.5); assert.ok(seen.late <= 6, `${seen.late}`); assert.ok(pace.scale > 0.5 && pace.scale < 0.65, `${pace.scale}`);
});

test('a slow chip that was taken for a quick one is found out within a second, and a new size does not undo that', () => {
  const { pace, chip, play } = stage({ full: 4 }); chip.full = 40;
  const first = play(40), then = play(3600);
  assert.ok(first.ms < 1500, `${first.ms}`); assert.ok(then.late <= 12, `${then.late} late in a minute`); assert.equal(rises(then.scales), 0);
  assert.ok(pace.scale > 0.5 && pace.scale < 0.65, `${pace.scale}`);
  let late = 0;
  for (const part of [0.95, 1, 0.95, 1]) { chip.dots = part * DOTS; pace.fit(chip.dots); late += play(120).late; } // the address bar of a phone comes and goes
  assert.ok(late <= 2, `${late}`);
  chip.dots = DOTS / 6; pace.fit(chip.dots); assert.equal(pace.scale, 1); assert.equal(play(600).late, 0); // a small picture is as fine as can be
});

test('ink that was made coarser while others kept the chip busy is as fine as before within a quarter of a minute', () => {
  const { pace, chip, play } = stage({ full: 5 }); chip.full = 200; play(120); assert.ok(pace.scale < 0.45, `${pace.scale}`);
  chip.full = 5; const seen = play(900); assert.equal(pace.scale, 1); assert.equal(rises(seen.scales), 0); assert.ok(seen.late <= 1, `${seen.late}`);
});

test('a browser that gives fewer pictures is not taken for a slow chip', () => {
  for (const beat of [1000 / 30, 40, 1000 / 45]) { // it saves the battery; it is off the screen; every other picture of a screen of ninety
    const { pace, play } = stage({ beat }), seen = play(600);
    assert.equal(seen.late, 0); assert.equal(seen.least, 1, `${beat}`); assert.ok(Math.abs(pace.beat - beat) < 0.1);
  }
});

test('when the browser becomes slower while it plays the ink is soon as fine again, and when it is quick again so are the pictures', () => {
  const { pace, chip, play } = stage(); play(300);
  chip.beat = 1000 / 30; const slow = play(60), then = play(600); // two seconds, twenty
  assert.ok(slow.least >= 0.4); assert.equal(then.least, 1); assert.equal(rises(then.scales), 0); assert.ok(Math.abs(pace.beat - 1000 / 30) < 0.1);
  chip.beat = 1000 / 60; play(20); assert.ok(Math.abs(pace.beat - 1000 / 60) < 0.1); assert.equal(play(600).least, 1);
});

test('a slow browser on a slow chip: the ink is only as coarse as that beat asks for', () => {
  const { pace, chip, play } = stage({ beat: 1000 / 30 }); chip.full = 60; play(60);
  const seen = play(600); assert.ok(seen.late < 10, `${seen.late}`); assert.ok(pace.scale > 0.55, `${pace.scale}`);
});

test('pictures that others make late now and then do not make the ink go up and down', () => {
  const { pace, chip, play } = stage(); chip.knock = (n) => n % 5 === 0;
  assert.equal(rises(play(3600).scales), 0);
  chip.knock = () => false; play(900); assert.equal(pace.scale, 1);
});

test('a film is made ready behind the ink, and no picture is late for it', () => {
  const { play, pace } = stage({ full: 5 }); play(100); pace.lighten();
  const seen = play(600, { film: 15, hand: true }); // ten seconds of a drag
  assert.ok(seen.late <= 2, `${seen.late}`); assert.ok(seen.films > 150, `${seen.films}`);
});

test('where making a film ready takes three times as long as it should, a picture in twelve is late at most, and films still come', () => {
  for (const coarse of [false, true]) {
    const { play, pace } = stage({ coarse, full: 6, dear: 3 }); play(100); pace.lighten();
    const seen = play(1200, { film: 15, hand: true });
    assert.ok(seen.late < 100, `${seen.late}`); assert.ok(seen.films > 60, `${seen.films}`);
  }
});

test('a film comes within seconds on the slowest chip', () => {
  for (const [fixed, full, dear, most] of [[10, 200, 20, 3.5], [40, 900, 40, 6], [200, 5000, 40, 14]]) { // that is up to twenty, five and one pictures a second
    const { play } = stage({ fixed, full, dear }); play(60);
    const seen = play(60, { film: 70 }), each = seen.ms / 1000 / seen.films;
    assert.ok(each < most, `${each} s for a film at ${full} ms a picture`);
  }
});

test('a few late pictures while films come are forgotten a second later', () => {
  for (const coarse of [false, true]) {
    const { chip, play } = stage({ coarse, full: 9, dear: 2 }); play(100); const before = play(300, { film: 22, hand: true });
    let hits = 6; chip.knock = () => hits-- > 0; play(60, { film: 22, hand: true });
    const then = play(300, { film: 22, hand: true });
    assert.ok(then.films > 0.75 * before.films, `${before.films} films, and then ${then.films}`); assert.ok(then.late <= 4, `${then.late}`);
  }
});

test('after a drag the ink grows fine again by steps too small to see, or at once where nothing moves', () => {
  const { pace, play } = stage({ full: 8 }); play(100); pace.lighten(); assert.ok(pace.fine < pace.scale);
  play(30, { hand: true, film: 15 }); const { least } = play(120); assert.ok(least < 1); assert.equal(pace.fine, pace.scale);
  pace.lighten(); pace.next(1000 / 60, { blank: false, coming: false, hand: false, playing: false, ink: 1 }); assert.equal(pace.fine, pace.scale);
});
