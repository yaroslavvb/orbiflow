// The clock, the stopwatch and the meter of the page, against a simulated
// screen that knows which pictures it missed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pacing } from '../timing.js';
import { account } from '../skips.js';
import { stopwatch } from '../render/stopwatch.js';
import { total } from '../math.js';

// Numbers at random that are the same in every run.
function dice(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

let clock = 0;
performance.now = () => clock;

// A graphics card takes so many milliseconds for each picture, after a calm
// start in which the page learns the rate. The browser asks for no frame while
// two pictures wait for the card, and shows each one at the first refresh
// after it had it and the card was done. Chrome gives a frame the time of its
// refresh. Safari gives the moment when it began, has no timer and draws in
// the frame itself.
const calm = 75;
const lostIn = (list) => total(list.map(({ lost }) => lost));
function show({ hz, card, script = () => 1, stall = () => 0, active = () => true, safari = false }) {
  const T = 1000 / hz,
    div = hz / 60,
    pictures = [],
    judged = [];
  let query,
    free = 0,
    busy = 0,
    waiting;
  const gl = {
    TIMEOUT_EXPIRED: 1,
    QUERY_RESULT: 2,
    getExtension: () => (safari ? null : {}),
    createQuery: () => ({}),
    beginQuery: (_, q) => (query = q),
    fenceSync: () => pictures.at(-1),
    clientWaitSync: ({ done }) => (done < clock ? 0 : 1),
    getQueryParameter: ({ of }, what) => (what === 2 ? of.ms * 1e6 : of.done < clock),
  };
  for (const name of ['endQuery', 'deleteQuery', 'flush', 'deleteSync', 'getParameter']) gl[name] = () => 0;
  const watch = stopwatch(gl),
    pacer = pacing(),
    meter = account(!safari, (frame) => judged.push(frame));

  function draw(now, beat) {
    const n = pictures.length,
      picture = { ms: n < calm ? 5 : card(n), active: active(n), of: beat.refresh };
    const work = watch.time(() => {
      clock += script(n);
      picture.done = free = Math.max(free, clock) + picture.ms;
      pictures.push(picture);
      if (query) query.of = picture;
    });
    meter.picture({ now, beat, work, active: picture.active });
    return picture;
  }
  // The browser takes it in the frame of this time, and shows it a refresh
  // later if it comes more than a third of a picture's time into that frame.
  function take(picture, frame) {
    const late = Math.max(0, Math.ceil((clock - frame - 5.33) / T));
    picture.at = Math.max(Math.round(frame / T) + late, Math.floor(picture.done / T)) + 1;
  }
  for (let k = 100; k < 100 + 20 * hz; k++) {
    const frame = k * T;
    if (busy > frame + T || pictures.filter((p) => p.done > frame).length > 1) continue;
    clock = Math.max(frame + 0.3, busy) + stall(k);
    const now = safari ? clock : frame,
      beat = pacer.step(now);
    watch.look(beat.refresh);
    if (safari) waiting = beat.draw && draw(now, beat);
    meter.handed(beat, clock - now);
    if (waiting) take(waiting, frame);
    waiting = !safari && beat.draw && draw(now, beat);
    busy = clock;
  }
  meter.rest();
  // One that a later one caught up with was never seen.
  const seen = pictures.slice(calm).filter((p, i, all) => p.at && !(all[i + 1]?.at <= p.at));
  let missed = 0;
  seen.reduce((a, b) => {
    if (a.active && b.active && b.of - a.of < 30) missed += Math.max(0, (b.at - a.at) / div - 1);
    return b;
  });
  const said = lostIn(judged.slice(calm));
  return { missed, said, judged, pictures };
}

const usual = (ms, rare, every) => (n) => (n % every ? ms : rare);
const near = (a, b) =>
  assert.ok(Math.abs(a - b) <= 2 + 0.05 * b, `the account says ${a} where ${b} are missed`);

test('the meter counts the pictures that a late graphics card costs, though every frame comes evenly', () => {
  // The browser calls evenly all the while, so its clock tells of nothing.
  const { missed, said, judged } = show({ hz: 120, card: usual(9, 30, 75) });
  assert.ok(missed > 12);
  near(said, missed);
  const { skips } = judged.at(-1);
  assert.ok(judged.every(({ now }, i) => !i || now - judged[i - 1].now < 17));
  assert.ok(judged.some(({ cause, fps }) => cause === 'gpu' && fps === 59));
  assert.ok(skips >= said && skips < 1.2 * said);
});

test('the account agrees with the screen under every load, and says nothing without one', () => {
  for (const hz of [60, 120]) {
    for (const ms of [2, 6, 12]) assert.equal(show({ hz, card: () => ms }).said, 0);
    for (const ms of [20, 25, 34]) {
      const { missed, said } = show({ hz, card: () => ms });
      near(said, missed);
    }
    for (const load of [
      { card: usual(8, 45, 60) },
      { card: () => 8, script: usual(1, 36, 60) },
      { card: () => 8, stall: (k) => (k % 240 === 77 ? 160 : 0) },
    ]) {
      const { missed, said } = show({ hz, ...load });
      assert.ok(missed > 5);
      near(said, missed);
    }
    // A rest is no skip, nor is a picture drawn in time in the frame itself.
    assert.equal(show({ hz, card: () => 8, active: (n) => n % 100 < 60 }).said, 0);
    assert.equal(show({ hz, safari: true, card: () => 8 }).said, 0);
    const late = show({ hz, safari: true, card: usual(5, 30, 60) });
    assert.ok(late.missed > 10 && late.said > 5);
    // Every other picture comes in time, and takes the place of a late one.
    const pairs = show({ hz, safari: true, card: (n) => (n % 2 ? 18 : 12) });
    assert.ok(pairs.missed > 200);
    near(pairs.said, pairs.missed);
  }
});

test('a stop counts for what it cost, up to one second', () => {
  for (const setup of [{ hz: 60 }, { hz: 120 }, { hz: 60, safari: true }, { hz: 120, safari: true }])
    for (const stop of [500, 990, 1500, 5000]) {
      const cost = Math.min(59, 0.06 * stop - 1); // all the pictures due but one
      const { said } = show({ ...setup, card: () => 8, stall: (k) => (k === 11 * setup.hz ? stop : 0) });
      assert.ok(Math.abs(said - cost) <= 1.5, `${stop} ms at ${setup.hz} Hz count for ${said}`);
    }
});

test('every clock gives the same time to every picture, and a slow page is not a slow screen', () => {
  // Chrome gives the time of the refresh, WebKit that of its own late start.
  for (const hz of [60, 72, 75, 90, 100, 120, 144, 165, 240])
    for (const late of hz > 120 ? [0, 2] : [0, 4]) {
      const pacer = pacing(),
        random = dice(hz + late),
        div = Math.round(hz / 60);
      let last;
      for (let k = 0; k < 10 * hz; k++) {
        const beat = pacer.step(5000 + (k * 1000) / hz + late * random());
        if (k < 2 * hz) continue;
        assert.equal(beat.hz, hz);
        if (!beat.draw) continue;
        assert.ok(!last || k - last === div, `${hz} Hz, up to ${late} ms late`);
        last = k;
      }
    }
  for (const ms of [18.9, 20, 22]) {
    const pacer = pacing();
    let first, beat;
    for (let k = 0; k < 600; k++) {
      beat = pacer.step(k * ms);
      if (k === 100) first = beat.refresh;
    }
    assert.equal(beat.hz, 60);
    assert.ok(Math.abs((beat.refresh - first) / (499 * ms * 0.06) - 1) < 0.01);
  }
});

test('one skip takes one from the rate for a second, and half a skip begins one', () => {
  const said = [];
  const meter = account(false, (frame) => said.push(frame));
  const beat = (refresh) => ({ refresh, div: 2, hz: 120, drawHz: 60, nominalMs: 1000 / 120 });
  function draw(refresh) {
    const now = (refresh * 1000) / 120;
    meter.picture({ now, beat: beat(refresh), active: true, work: { answered: true } });
    meter.handed(beat(refresh), 1);
  }
  for (let r = 0; r < 20; r += 2) draw(r);
  draw(21); // three refreshes for two
  draw(23);
  draw(26); // the other half
  for (let r = 28; r < 160; r += 2) draw(r);
  meter.rest();
  const line = said.map(({ fps, skips }) => fps + '/' + skips);
  assert.deepEqual([...new Set(line)], ['60/0', '59/1', '60/1']);
});

// Thirty pictures at 60 Hz. Say when the card is done with each, in ms after
// its frame, and which ones move. Returns how many are lost.
function thirty(done, active = () => true) {
  const said = [],
    meter = account(true, (frame) => said.push(frame)),
    T = 1000 / 60;
  for (let i = 0; i < 30; i++) {
    const now = i * T,
      beat = { refresh: i, div: 1, hz: 60, drawHz: 60, nominalMs: T };
    const work = { answered: true, start: now, done: now + (done(i, T) ?? 9) };
    meter.picture({ now, beat, active: active(i), work });
  }
  return lostIn(said);
}
test('at 60 Hz a card that is a little late costs half a picture', () => {
  assert.equal(
    thirty((i, T) => (i === 20 ? 2 * T + 4 : null)),
    0.5,
  );
});
test('a late still picture costs nothing, and does not hide the moving one behind it', () => {
  const still = (i) => i !== 20;
  assert.equal(
    thirty((i, T) => (i === 20 ? 5 * T : null), still),
    0,
  );
  // The card takes the next one after it, five milliseconds later.
  const queue = (i, T) => ({ 20: 5 * T, 21: 4 * T + 5 })[i];
  assert.equal(thirty(queue, still), 2.5);
  // A card that needs the same time for each is late for none.
  for (const ms of [20, 40, 60])
    assert.equal(
      thirty(
        () => ms,
        (i) => i % 2,
      ),
      0,
    );
});
