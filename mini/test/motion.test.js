// The clock, the stopwatch, the meter and the hand of the page, against a
// simulated screen that knows which pictures it missed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pacing } from '../timing.js';
import { account } from '../meter/skips.js';
import { witness } from '../meter/screen.js';
import { stopwatch } from '../render/stopwatch.js';
import { sampling } from '../shutter.js';
import { contacts } from '../input/contacts.js';
import { trail } from '../input/trail.js';
import { compute } from '../compute.js';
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
function show({
  hz,
  card,
  script = () => 1,
  stall = () => 0,
  active = () => true,
  samples = 1,
  sampler,
  safari = false,
}) {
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
    meter = account(!safari, (frame) => {
      judged.push(frame);
      sampler?.observe(frame);
    });

  function draw(now, beat) {
    const n = pictures.length,
      count = sampler?.choose(60) ?? samples,
      picture = { ms: n < calm ? 5 : card(n, count), active: active(n), of: beat.refresh };
    const work = watch.time(() => {
      clock += script(n);
      picture.done = free = Math.max(free, clock) + picture.ms;
      pictures.push(picture);
      if (query) query.of = picture;
    });
    meter.picture({ now, beat, work, active: picture.active, exposure: { samples: count } });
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

test('a graphics card that cannot carry six instants settles on fewer, and stops losing pictures', () => {
  for (const setup of [{ hz: 120 }, { hz: 60 }, { hz: 60, safari: true }])
    for (const card of [(_, n) => 4 + 2.2 * n, (_, n) => 3 + 3.5 * n]) {
      const sampler = sampling(compute()),
        { judged } = show({ ...setup, card, sampler });
      const late = judged.slice(judged.length / 2),
        counts = late.map(({ exposure }) => exposure.samples);
      assert.ok(Math.min(...counts) >= 3);
      assert.ok(counts.filter((n, i) => i && n !== counts[i - 1]).length <= 3);
      assert.ok(lostIn(late) <= 2);
    }
  // One with room for all six goes back to them soon after a slow picture.
  const sampler = sampling(compute()),
    { judged } = show({ hz: 120, card: (n, count) => (n % 600 === 400 ? 40 : 2) + 0.8 * count, sampler });
  const counts = judged.map(({ exposure }) => exposure.samples);
  assert.ok(Math.min(...counts) < 6 && counts.filter((n) => n < 6).length < 0.2 * counts.length);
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
  function lines() {
    meter.rest();
    return [...new Set(said.splice(0).map(({ fps, skips, unseen }) => [fps, skips, unseen].join('/')))];
  }
  assert.deepEqual(lines(), ['60/0/0', '59/1/0', '60/1/0']);

  // A count from zero forgets the last second as well. Of the skip and a half
  // that the screen told of, no half is left for the next one.
  for (let r = 160; r < 180; r += 2) draw(r);
  meter.missed((170 * 1000) / 120, 3);
  draw(180);
  assert.deepEqual(lines(), ['60/1/0', '58/3/2']);
  meter.clear();
  for (let r = 182; r < 200; r += 2) draw(r);
  draw(201);
  for (let r = 203; r < 380; r += 2) draw(r);
  assert.deepEqual(lines(), ['60/0/0', '59/1/0', '60/1/0']);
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

test('a hand that is heard unevenly moves the picture evenly', () => {
  // WebKit begins its frames up to 4 ms after the refresh.
  for (const late of [0, 4])
    for (const rate of [30, 60, 75, 90, 120, 125]) {
      const path = trail(),
        pacer = pacing(),
        random = dice(rate),
        steps = [];
      let heard = 0;
      path.start(0, [0]);
      for (let k = 1; k < 400; k++) {
        const now = (k * 1000) / 60 + late * random(),
          { at } = pacer.step(now);
        for (let t; (t = ((heard + 1) * 1000) / rate + random()) <= now; heard++) path.add(t, [0.6 * t]);
        const [[a], [b]] = path.read(at);
        steps.push(b - a);
      }
      const off = steps.slice(20).map((x) => (x - 10) ** 2);
      const rms = Math.sqrt(total(off) / off.length);
      assert.ok(rms < (late ? 0.6 : 0.1), `${rate} events a second, up to ${late} ms late: off by ${rms} px`);
      path.read();
      assert.deepEqual(...path.read());
    }
});

// Fingers on a canvas, as [time, type, ...[id, x, y]], and what a picture at
// every 60th of a second makes of them.
function touch(events, until = 900) {
  const heard = {},
    canvas = {
      addEventListener: (type, f) => (heard[type] = f),
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
    };
  const moves = [];
  let move;
  const hand = contacts(canvas, (m) => (move = m));
  for (let now = 1000 / 60; now < until; now += 1000 / 60) {
    while (events[0]?.[0] <= now) {
      const [timeStamp, type, pointerId, clientX, clientY] = events.shift();
      heard['pointer' + type]({ type: 'pointer' + type, timeStamp, pointerId, clientX, clientY, button: 0 });
    }
    move = { from: [0, 0], to: [0, 0], scale: 1, angle: 0 };
    hand.step(now, 1 / 60);
    moves.push({ ...move, now, way: move.to[0] - move.from[0] });
  }
  return moves;
}
const sweep = (rate, last, place) =>
  Array.from({ length: Math.floor((last * rate) / 1000) }, (_, i) => place(((i + 0.7) * 1000) / rate));

test('a picture goes on from the hand into the glide without a leap, at one pixel a millisecond', () => {
  const drag = (rate, wait = 0) => [
    [0, 'down', 1, 100, 100],
    ...sweep(rate, 200, (t) => [t, 'move', 1, 100 + t, 100]),
    [200, 'move', 1, 300, 100],
    [200 + wait, 'up', 1, 300, 100],
  ];
  for (const rate of [60, 120, 240]) {
    const steps = touch(drag(rate)).filter(({ now }) => now > 100 && now < 300);
    for (const { way, now } of steps)
      assert.ok(way > 11 && way < 20, `${rate} a second: ${way} px at ${now}`);
  }
  // A hand that rests before it lifts lets go of a still picture.
  assert.ok(touch(drag(120, 90)).every(({ now, way }) => now < 320 || !way));
  // One that only stops for a moment is followed as closely as before.
  const go = (t) => Math.min(t, 150) + Math.max(0, t - 190);
  let x = 0;
  const pause = touch([
    [0, 'down', 1, 100, 100],
    ...sweep(120, 500, (t) => [t, 'move', 1, 100 + go(t), 100]).filter(([t]) => t < 150 || t > 190),
  ]);
  for (const { way, now } of pause) {
    x += way;
    if (now > 210 && now < 480) assert.ok(go(now) - x < 16, `${go(now) - x} px behind at ${now}`);
  }
  // Whoever asks for less motion gets the way of the finger, and no glide.
  globalThis.matchMedia = () => ({ matches: true });
  const whole = total(touch(drag(120)).map(({ way }) => way));
  delete globalThis.matchMedia;
  assert.ok(Math.abs(whole - 200) < 1e-9);
});

test('two fingers side by side neither zoom nor turn, though one is heard before the other', () => {
  // The second one lifts on the way, and nothing of the way is lost.
  const both = (t) => [1, 2].map((id) => [t, 'move', id, 100 * id + 0.5 * t, 300]);
  const events = [
    [0, 'down', 1, 100, 300],
    [0, 'down', 2, 200, 300],
    ...sweep(120, 300, both).flat(),
    [300, 'move', 1, 250, 300],
    [300, 'up', 2, 350, 300],
    ...sweep(120, 100, (t) => [300 + t, 'move', 1, 250 + 0.5 * t, 300]),
    [400, 'move', 1, 300, 300],
  ];
  const moves = touch(events);
  for (const { scale, angle, now, way } of moves) {
    assert.ok(Math.abs(scale - 1) < 1e-9 && Math.abs(angle) < 1e-9);
    if (now > 100 && now < 380) assert.ok(way > 6 && way < 11, `${way} px at ${now}`);
  }
  assert.ok(Math.abs(total(moves.map(({ way }) => way)) - 200) < 1e-9);
});

test('the screen has a word too, for as long as something moves', () => {
  // Every picture is in time. The screen says at some moments, each in seconds
  // and told 0.3 seconds later, that it left one refresh out.
  function hear(hz, moments, active = () => true) {
    const said = [],
      meter = account(true, (frame) => said.push(frame)),
      div = hz / 60,
      T = 1000 / hz;
    for (let i = 0; i < 180; i++) {
      const now = (i * 1000) / 60,
        beat = { refresh: i * div, div, hz, drawHz: 60, nominalMs: T };
      for (const s of moments) if (Math.round(60 * (s + 0.3)) === i) meter.missed(1000 * s, 1);
      const work = { answered: true, start: now, done: now + 5 };
      meter.picture({ now, beat, active: active(i), work });
    }
    meter.rest();
    return [said.at(-1).skips, lostIn(said), new Set(said.map(({ cause }) => cause).filter(Boolean))];
  }
  const screen = new Set(['screen']);
  assert.deepEqual(hear(60, [1, 1.5, 2.2]), [3, 3, screen]);
  // Half a picture at 120 Hz, so two in one second are one skip.
  assert.deepEqual(hear(120, [1, 1.5]), [1, 1, screen]);
  // Before a motion and after it nobody could see one, but at its end they do.
  const moves = (i) => i >= 60 && i < 120;
  assert.deepEqual(hear(60, [0.5, 0.95, 2.5], moves), [0, 0, new Set()]);
  assert.deepEqual(hear(60, [1.5, 1.95], moves), [2, 2, screen]);
});

test('the page listens to the screen that it is on, once it may', async () => {
  let time = 1000;
  const sources = [],
    heard = [];
  class EventSource {
    constructor(address) {
      Object.assign(this, { address, open: true });
      sources.push(this);
    }
    close() {
      this.open = false;
    }
  }
  const say = (message) => sources.at(-1).onmessage({ data: JSON.stringify(message) });
  function visit(href, state) {
    const permissions = { query: async () => (state ? { state } : Promise.reject(TypeError())) };
    const env = { performance: { now: () => time }, location: { href }, document: {}, EventSource };
    Object.assign(env, { navigator: { permissions }, screenX: 700, screenY: 1744, outerWidth: 900 });
    env.outerHeight = 800;
    return { env, screen: witness((...at) => heard.push(at), env) };
  }
  const page = 'https://example.org/#k=642';
  for (const state of ['prompt', 'denied', undefined]) visit(page, state);
  await null;
  await new Promise(setImmediate);
  assert.equal(sources.length, 0);
  visit(page, 'granted');
  await new Promise(setImmediate);
  assert.equal(sources.length, 1);

  const { env, screen } = visit(page + '&sync=screen', 'prompt');
  await new Promise(setImmediate);
  assert.equal(sources.at(-1).address, 'http://127.0.0.1:8949/events');
  assert.equal(screen.watched(), false);
  const displays = [
    { id: 3, x: 0, y: 0, w: 3008, h: 1692 },
    { id: 1, x: 618, y: 1692, w: 1728, h: 1117 },
  ];
  say({ t: 'hello', displays });
  // The other clock is 500 ahead, and a message takes 2 ms or more.
  for (const delay of [9, 2, 4]) say({ t: 'beat', display: 1, nowMs: time + 500 - delay, of: 2 });
  assert.equal(screen.watched(), true);
  say({ t: 'skip', display: 1, atMs: 1400, n: 1, seen: 2, of: 2 });
  say({ t: 'skip', display: 1, atMs: 1410, n: 1, seen: 1, of: 2 });
  say({ t: 'skip', display: 3, atMs: 1420, n: 1, seen: 2, of: 2 });
  assert.deepEqual(heard, [[902, 1]]);
  // On the other screen nobody watches, and here not without a beat.
  env.screenY = 300;
  assert.equal(screen.watched(), false);
  env.screenY = 1744;
  time += 2500;
  assert.equal(screen.watched(), false);
  // A hidden page lets go, and asks again when it is seen.
  env.document.hidden = true;
  await screen.listen();
  assert.equal(sources.at(-1).open, false);
  env.document.hidden = false;
  const before = sources.length;
  await screen.listen();
  assert.equal(sources.length, before + 1);
});
