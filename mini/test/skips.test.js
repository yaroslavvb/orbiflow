// timing.js, meter/skips.js, meter/screen.js, render/stopwatch.js and render/fineness.js,
// against a simulated screen that knows which pictures it missed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { total } from '../math.js';
import { own, witness } from '../meter/screen.js';
import { account } from '../meter/skips.js';
import { finenessAfter } from '../render/fineness.js';
import { stopwatch } from '../render/stopwatch.js';
import { pacing, tolerance } from '../timing.js';
import { dice } from './kit.js';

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
  safari = false,
  wet = false,
}) {
  const T = 1000 / hz;
  const div = hz / 60;
  const pictures = [];
  const judged = [];
  let before = [];
  let query;
  let free = 0;
  let busy = 0;
  let waiting;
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
  const watch = stopwatch(gl);
  const pacer = pacing();
  const meter = account(!safari, (frame) => judged.push(frame), tolerance);

  function draw(now, beat) {
    const n = pictures.length;
    const fineness = finenessAfter(before);
    const picture = { ms: n < calm ? 5 : card(n, fineness), active: active(n), of: beat.refresh };
    const work = watch.time(() => {
      clock += script(n);
      picture.done = free = Math.max(free, clock) + picture.ms;
      pictures.push(picture);
      if (query) query.of = picture;
    });
    const record = { now, beat, work, active: picture.active, fineness, wet };
    before = [...before, record].slice(-180);
    meter.drawn(record);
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
    const now = safari ? clock : frame;
    const beat = pacer.step(now);
    watch.poll(beat.refresh);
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

test('a card that is too slow gets fewer pixels, and one that is only held up keeps them', () => {
  // The sizes that the picture had, and what its last ten seconds lost.
  function run(load) {
    const { judged } = show(load);
    return [[...new Set(judged.map((p) => p.fineness))], lostIn(judged.slice(-600))];
  }
  for (const hz of [60, 120]) {
    const slow = (ms) => run({ hz, card: (n, fineness) => ms * fineness ** 2 });
    assert.deepEqual(slow(12), [[1], 0]);
    assert.deepEqual(slow(24), [[1, 0.7], 0]);
    assert.deepEqual(slow(40), [[1, 0.7, 0.5], 0]);
    // What a hand on the slider of the nozzle costs passes.
    assert.deepEqual(run({ hz, card: () => 40, wet: true })[0], [1]);
    for (const safari of [false, true])
      for (const load of [
        { card: () => 16 }, // all of its time, and yet in time
        { card: usual(8, 45, 60) },
        { card: (n) => (n % 60 < 24 ? 30 : 6) }, // another program has the card for a while
        { card: (n) => (n % 600 < 40 ? 30 : 6) },
        { card: () => 8, script: usual(1, 36, 30) },
        { card: () => 8, stall: (k) => (k % 60 === 17 ? 90 : 0) },
      ])
        assert.deepEqual(run({ hz, safari, ...load })[0], [1]);
  }
  // It has no time to spare, but the late ones are those before which the page was held up.
  assert.deepEqual(run({ hz: 120, card: () => 16, stall: (k) => (k % 40 === 7 ? 40 : 0) })[0], [1]);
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
      const pacer = pacing();
      const random = dice(hz + late);
      const div = Math.round(hz / 60);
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

test('a browser that calls less often is believed when the page has time to spare', () => {
  for (const hz of [24, 25, 30, 48, 50])
    for (const spare of [true, false]) {
      const pacer = pacing();
      let now = 5000;
      let beat;
      for (let k = 0; k < 80; k++) beat = pacer.step((now += 1000 / hz), spare);
      assert.deepEqual([beat.hz, beat.draw], [spare ? hz : 60, true]);
      // And when it calls as often as it can again, the pictures come so at once.
      const drawn = Array.from({ length: 12 }, () => pacer.step((now += 1000 / 60), spare)).filter(
        (b) => b.draw,
      );
      assert.ok(drawn.length > 10, `${drawn.length} pictures after ${hz} Hz`);
    }
});

// An account that hears of pictures one by one: the refresh at which each is drawn, how many ms later the
// browser and the card are through with it, and whether it moves. The card answers for one when so many more are drawn.
function book({ hz = 60, drawHz = 60, ahead = true, within = tolerance, behind = 1 } = {}) {
  const said = [];
  const { drawn, handed, rest, ...others } = account(ahead, (picture) => said.push(picture), within);
  const nominalMs = 1000 / hz;
  let last;
  const waiting = [];
  function draw(refresh, { had = 1, done = 5, active = true } = {}) {
    const [now, beat] = [refresh * nominalMs, { refresh, hz, drawHz, div: hz / drawHz, nominalMs }];
    if (waiting.length === behind) waiting.shift().work.answered = true;
    if (last && ahead) handed(beat, last.had);
    drawn((last = { now, beat, active, had, work: { start: now, done: now + done } }));
    waiting.push(last);
    if (!ahead) handed(beat, had);
  }
  // What it says of all pictures since it was asked last.
  const told = () => (rest(), said.splice(0));
  return { ...others, draw, told };
}
// What it says of thirty pictures at 60 Hz, or so many.
function judge(of, { count = 30, ...options } = {}) {
  const { draw, told } = book(options);
  for (let i = 0; i < count; i++) draw(i, of(i));
  return told();
}
const T = 1000 / 60;

test('one skip takes one from the rate for a second, and half a skip begins one', () => {
  const { draw, told, missed, clear } = book({ hz: 120, ahead: false });
  const lines = () => [...new Set(told().map(({ fps, skips }) => [fps, skips].join('/')))];
  for (let r = 0; r < 20; r += 2) draw(r);
  draw(21); // three refreshes for two
  draw(23);
  draw(26); // the other half
  for (let r = 28; r < 160; r += 2) draw(r);
  assert.deepEqual(lines(), ['60/0', '59/1', '60/1']);

  // A count from zero forgets the last second as well. Of the skip and a half
  // that the screen told of, no half is left for the next one.
  for (let r = 160; r < 180; r += 2) draw(r);
  missed((170 * 1000) / 120, 3);
  draw(180);
  assert.deepEqual(lines(), ['60/1', '58/3']);
  clear();
  for (let r = 182; r < 200; r += 2) draw(r);
  draw(201);
  for (let r = 203; r < 380; r += 2) draw(r);
  assert.deepEqual(lines(), ['60/0', '59/1', '60/1']);
});

test('at 60 Hz a card that is a little late costs half a picture', () => {
  assert.equal(lostIn(judge((i) => ({ done: i === 20 ? 2 * T + 4 : 9 }))), 0.5);
});
test('a late still picture costs nothing, and does not hide the moving one behind it', () => {
  const still = (done) => lostIn(judge((i) => ({ active: i !== 20, done: done[i] ?? 9 })));
  assert.equal(still({ 20: 5 * T }), 0);
  // The card takes the next one after it, five milliseconds later.
  assert.equal(still({ 20: 5 * T, 21: 4 * T + 5 }), 2.5);
  // A card that needs the same time for each is late for none.
  for (const done of [20, 40, 60]) assert.equal(lostIn(judge((i) => ({ active: i % 2, done }))), 0);
});

test('a slow hand leaves some pictures still, and only a longer stop ends a motion', () => {
  const pause = (n) =>
    lostIn(judge((i) => ({ active: i < 15 - n || i > 14, done: i === 17 ? 5 * T - 1 : 9 })));
  assert.deepEqual([5, 7].map(pause), [3, 0]);
});

test('the browser may have a picture a third of its time late', () => {
  const lost = (had) => lostIn(judge((i) => (i === 20 ? { had } : {}), { ahead: false }));
  assert.deepEqual([5, 6, 13, 14].map(lost), [0, 0.5, 0.5, 1]);
});

test('a frame that the browser left out is not blamed on the page', () => {
  // The frame after the 20th picture comes so many refreshes later, and has it after so many ms.
  function blame(refreshes, had) {
    const { draw, told } = book();
    for (let i = 0; i < 30; i++) draw(i < 20 ? i : i + refreshes - 1, i === 19 ? { had } : {});
    return told().find(({ lost }) => lost)?.cause;
  }
  assert.deepEqual([blame(4, 1), blame(1, 14), blame(1, 1)], ['clock', 'handover', undefined]);
});

test('the iPad shows a picture that comes late by less than its own time', () => {
  // The lateness of each picture in ms, and what is lost.
  const lost = (within, had) =>
    lostIn(judge((i) => ({ had: had(i) }), { count: 60, hz: 120, drawHz: 120, within }));
  // The clock of its page counts in whole ms.
  const [whole, tenth] = [(i) => i % 6, (i) => (i % 10 ? 2 : 10)];
  assert.deepEqual([lost(1, whole), lost(1, tenth)], [0, 5]);
  assert.ok(lost(0.32, whole) > 5);
});

test('a graphics card that never answers does not hold the account up', () => {
  const said = [];
  const { drawn } = account(true, (picture) => said.push(picture), tolerance);
  const beat = { refresh: 0, div: 1, hz: 60, drawHz: 60, nominalMs: 16 };
  for (let i = 0; i < 20; i++) drawn({ now: 16 * i, beat, active: true, work: {} });
  assert.equal(said.length, 12);
});

test('the screen has a word too, for as long as something moves', () => {
  // Every picture is in time. The screen says at some moments, each in seconds
  // and told 0.3 seconds later, that it left one refresh out.
  function hear(hz, moments, moves = () => true) {
    const { draw, told, missed } = book({ hz });
    for (let i = 0; i < 180; i++) {
      for (const s of moments) if (Math.round(60 * (s + 0.3)) === i) missed(1000 * s, 1);
      draw((i * hz) / 60, { active: moves(i) });
    }
    const said = told();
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

// The refreshes from each picture to the next in his recording of 28 December 2026, 2*2 under a scroll. The line said 0 more skips.
const recorded = [
  ...'111211222111121112112121221211112221211221111321122112211211322212122211212221111211221121111111112122222111111111111221211212212111212211112111121122222111',
].map(Number);

test('who looks at our own picture tells of all that he saw, and what we knew is not counted twice', () => {
  const holds = []; // from which refresh on a picture stood too long, and by how many
  recorded.reduce((at, n) => (n > 1 && holds.push([at + 1, n - 1]), at + n), 60);
  const missing = total(holds.map(([, n]) => n));
  function visit(slow) {
    const { draw, told, missed } = book();
    for (let i = 0; i < 400; i++) {
      for (const [r, n] of holds) if (r + 6 === i) missed(r * T, n, true);
      const late = slow && holds.some(([r, n]) => r - 2 <= i && i < r - 2 + n);
      draw(i, { done: late ? 40 : 5 });
    }
    return Math.round(lostIn(told()));
  }
  assert.equal(missing, 65);
  assert.equal(visit(false), missing);
  assert.equal(visit(true), missing, 'a delay that the card told of too is one delay');
});

test('a stall that the screen tells of too is counted once, however long, and its word may come before our picture', () => {
  for (const hz of [60, 120])
    for (const lost of [3, 5, 9, 14]) {
      const { draw, told, missed } = book({ hz });
      const div = hz / 60;
      for (let i = 0; i < 90; i++) {
        // The browser calls no frame for so many pictures. The old one is on the screen two refreshes after its frame.
        if (i === 42) missed(42 * T, lost * div, true);
        draw((i < 40 ? i : i + lost) * div);
      }
      assert.equal(lostIn(told()), lost, `${hz} Hz`);
    }
  // A card that answers for a picture when six more are drawn.
  for (const behind of [1, 3, 6]) {
    const { draw, told, missed } = book({ behind });
    for (let i = 0; i < 200; i++) {
      if (i % 20 === 2 && i > 20) missed((i - 2) * T, 1, true);
      draw(i);
    }
    assert.equal(lostIn(told()), 9, `${behind} pictures later`);
  }
});

// A page on a Mac with two screens, and the program there that sees them: the lines that the page has opened to it,
// and what it hears.
function page(hash, more) {
  const lines = [];
  const heard = [];
  class EventSource {
    constructor(address) {
      lines.push(Object.assign(this, { address, open: true }));
    }
    close() {
      this.open = false;
    }
  }
  const env = {
    EventSource,
    performance,
    location: { href: 'https://example.org/#k=642' + hash },
    navigator: {},
  };
  Object.assign(env, {
    document: new EventTarget(),
    screenX: 700,
    screenY: 1744,
    outerWidth: 900,
    outerHeight: 800,
  });
  Object.assign(env, { top: env, innerWidth: 900, innerHeight: 700 }, more);
  const watched = witness((...at) => heard.push(at), env);
  const say = (message) => lines.at(-1).onmessage({ data: JSON.stringify(message) });
  return { env, lines, heard, say, seen: () => watched({ beat: { div: 1 } }) };
}

test('the page listens to the screen that it is on, once it is asked to', () => {
  assert.equal(page('').lines.length, 0);
  let time = 1000;
  const { env, lines, heard, seen, say } = page('&sync=screen', { performance: { now: () => time } });
  assert.match(lines[0].address, /^http:\/\/127\.0\.0\.1:8949\/events\?/);
  assert.equal(seen(), false);
  const displays = [
    { id: 3, x: 0, y: 0, w: 3008, h: 1692 },
    { id: 1, x: 618, y: 1692, w: 1728, h: 1117 },
  ];
  say({ t: 'hello', displays });
  // The other clock is 500 ahead, and a message takes 2 ms or more.
  for (const delay of [9, 2, 4]) say({ t: 'beat', display: 1, nowMs: time + 500 - delay, of: 2 });
  // Its own windows are not this page. Only who looks at our picture sees all.
  assert.equal(seen(), false);
  say({ t: 'beat', by: 'picture', display: 1, nowMs: time + 498, of: 1 });
  assert.equal(seen(), true);
  say({ t: 'skip', display: 1, atMs: 1400, n: 1, seen: 2, of: 2 });
  say({ t: 'skip', display: 1, atMs: 1410, n: 1, seen: 1, of: 2 });
  say({ t: 'skip', display: 3, atMs: 1420, n: 1, seen: 2, of: 2 });
  assert.deepEqual(heard, [[902, 1, false]]);
  // On the other screen nobody watches, and here not without a beat.
  env.screenY = 300;
  assert.equal(seen(), false);
  env.screenY = 1744;
  time += 2500;
  assert.equal(seen(), false);
  // A hidden page lets go, and asks again when it is seen.
  env.document.hidden = true;
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(lines.length === 1 && !lines[0].open);
  env.document.hidden = false;
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(lines.length === 2 && lines[1].open);
});

test('his Macs listen untold, and sync=noscreen is kept', () => {
  const kept = new Map([['fn.skipLog.deviceId', own[0]]]);
  const localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  const more = { localStorage, navigator: { userAgent: 'Macintosh AppleWebKit Chrome/159.0' } };
  const opened = ['', '&sync=noscreen', '', '&sync=screen', ''].map((hash) => page(hash, more).lines.length);
  assert.deepEqual(opened, [1, 0, 0, 1, 1]);
});

test('the program is told where our picture is, and again when the window has moved', () => {
  const window = { screenX: 100, screenY: 50, outerWidth: 1000, outerHeight: 900 };
  const { env, lines, say } = page('&sync=screen', { ...window, innerWidth: 1000, innerHeight: 800 });
  assert.match(lines[0].address, /events\?x=440&y=450&w=320&h=200&every=1$/);
  const beat = { t: 'beat', by: 'picture', display: 1, nowMs: 5, of: 1 };
  say(beat);
  assert.equal(lines.length, 1);
  env.screenX = 300;
  say(beat);
  assert.match(lines[1].address, /x=640&/);
  // A page inside another cannot know.
  assert.match(page('&sync=screen', { top: null }).lines[0].address, /events$/);
});
