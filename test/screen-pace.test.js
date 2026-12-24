// screen-pace.test.js: an even stream of pictures at the best rate that the pacer can give on a screen has lost nothing, and
// a page that is slow has, however evenly it goes.
//
// His words, Thu 3 Dec 2026, 22:23: "if there's no skips at 60 frames per second, it should show at 60 frames per second".
// Until Wed 23 Dec 2026 the meter knew the screens of 48 and 50 Hz, and took every other for one that can show sixty a second.
// On one of 100 Hz each picture stood its two refreshes and lost a fifth of a picture; on a phone that saves its battery the
// browser gives a page 30 frames a second, and it lost one for every picture that it showed.
//
// The class: the screens, by their rates. Swept here: 24 to 240 Hz, in a browser that gives a frame its refresh's time (on a
// computer, on Android) and in WebKit; an even stream and one with pictures left out; a script that leaves beats of the clock
// out and makes no picture late; a page held back by its script or its card on clocks of 60 and 120 Hz, and one that is as
// steadily slow on a fast screen as a slow screen is; a motion that never ends; a clock that changes its rate; a window that is
// moved to another screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSyncMonitor } from '../src/vsync.js';
import { createMotionPacer, pictureEvery } from '../src/vendor/motion/motion-60hz.js';
import { attachFastStepUpPacer } from '../src/loop.js';
import { monitorOnBeats, pageOnBeats, steady } from './support/page-on-beats.js';

const T = 1000 / 60, H = 1000 / 120, THIRTY = 1000 / 30;
const SCREENS = [24, 25, 30, 48, 50, 56, 60, 72, 75, 85, 90, 100, 120, 144, 165, 180, 200, 240];
const BROWSERS = { 'a computer': { slowScreens: true, late: false }, Android: { slowScreens: false, late: false }, WebKit: { slowScreens: false, late: true } };
const monitor = (browser, more) => createSyncMonitor({ absSlowShare: 0.45, targetHz: 60, maxClockHz: 240, ...BROWSERS[browser], ...more });
/** A page at rest: so many frames asked for, and nothing drawn in them. */
const empty = (n, ms) => Array(n).fill({ ms, draw: false });
/** `beats`, and the end of the motion with them. */
const motion = (beats) => [...beats, { ms: beats.at(-1).ms ?? beats.at(-1), still: true, rest: true }];

/**
 * The page's own pacer and monitor on a screen: `secs` seconds of motion, with `more(k)` refreshes left out after the k-th
 * picture, and its script `script` ms long (or as long as each of those in turn), in which no beat comes; and a rest: its first
 * ten beats are heard, and then nobody asks for a frame for 0.6 s. `knew`: the pacer had heard the screen before the first
 * picture; `shown`: the browser says of each picture that it was on the screen so many refreshes later.
 */
function show(hz, browser, { secs = 6, motions = 2, script = 3, more = () => 0, knew = true, shown = 0 } = {}) {
  const own = 1000 / hz, scripts = [script].flat(), pacer = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: BROWSERS[browser].late }), { maxClockHz: 240 });
  if (knew) for (let k = 0; k < 14; k++) pacer.observeTs(500 + k * own);
  const mon = monitor(browser, { trust: shown > 0 }), told = [], apart = [], coming = [];
  let t = 1000, pictures = 0, rested = 0, busy = 0;
  const tell = () => { while (coming.length && coming[0][1] <= t) mon.presented(...coming.shift()); };
  for (let m = 0; m < motions; m++) {
    const had = mon.stats();
    let last = 0, from = pictures, left = 0;
    for (const end = t + 1000 * secs; t < end;) {
      t += own;
      if (left > 0) { left--; continue; }
      if (t < busy) continue;
      mon.clock(t, rested); rested = 0; mon.handed(t, 0.4, 0.4); tell();
      if (!pacer.step(t).draw) { mon.paced(t); continue; }
      busy = t + 0.4 + scripts[pictures % scripts.length];
      const s = mon.frame('pattern', t, pacer.hz(), pacer.div());
      mon.ended(s, busy);
      if (shown) coming.push([s, t + shown * own]);
      if (last) apart.push(Math.round((t - last) / own));
      last = t; left = more(pictures - from); pictures++;
    }
    const st = mon.stats();
    told.push({ pictures: pictures - from, lost: st.lostPictures - (st.lostPictures < had.lostPictures ? 0 : had.lostPictures), line: st.fpsLine, full: st.fpsFull, runs: st.skipRuns - had.skipRuns, skips: st.skips });
    t += own; mon.clock(t); mon.idle(t); mon.rest();
    for (let k = 0; k < 10; k++) { t += own; mon.clock(t); tell(); }
    told.at(-1).heard = mon.stats().lostPictures;                      // (of all motions so far)
    rested = 600; t += Math.ceil(rested / own) * own;
  }
  return { mon, told, pictures, apart };
}

test('an even stream on every screen has lost nothing, and the line says how many pictures that is a second', () => {
  for (const hz of SCREENS) for (const browser of Object.keys(BROWSERS)) {
    if (browser === 'WebKit' && hz === 56) continue;                   // (no such screen on a Mac, and rhythm.js takes its beats for those of one of 60, begun late)
    const what = `${hz} Hz, ${browser}`, { mon, told, apart } = show(hz, browser), every = pictureEvery(hz), full = hz / every;
    assert.ok(apart.slice(20).filter((n) => n !== every).length <= (hz === 85 && browser === 'WebKit' ? 3 : 0), `${what}: the pacer gives every picture ${every} refreshes: ${[...new Set(apart)]}`);
    const after = told[1];
    assert.ok(after.lost < 0.01, `${what}: ${after.lost} of ${after.pictures} lost`);
    assert.equal(after.line, Math.floor(full + 0.02), what);
    assert.ok(Math.abs(after.full - full) < 0.02 * full, `${what}: ${after.full}`);
    assert.equal(after.runs, 0, `${what}: a run for the governor`);
    assert.equal(mon.skips(), 0, `${what}: what was taken for lost before the screen was known is taken back`);
  }
});

test('nor has a page with work to do there: its script leaves beats of the clock out, and makes no picture late', () => {
  // (a computer's screen of 48, 50 or 56 Hz is supposed from its first beats on, however long the script is. At 200 and 240 Hz
  // such beats were taken for a slower clock's, and an even picture lost up to a tenth of itself, in every motion)
  for (const hz of SCREENS) for (const browser of Object.keys(BROWSERS)) {
    if (browser === 'WebKit' && hz === 56) continue;
    const place = (1000 * pictureEvery(hz)) / hz;
    for (const share of [[0.35], [0.5], [0.7], [0.9], [0.35, 0.35, 0.7], [0.3, 0.6, 0.85], [0.6, 0.75, 0.9]]) {
      const { told } = show(hz, browser, { script: share.map((k) => k * place - 0.4) }), what = `${hz} Hz, ${browser}, a script of ${share} of a picture's time`;
      assert.ok(told[1].lost < 0.01, `${what}: ${told[1].lost} of ${told[1].pictures} lost`);
      assert.equal(told[1].runs, 0, `${what}: a run for the governor`);
      if (browser === 'a computer' && hz > 40 && hz < 58) assert.equal(told[0].lost, 0, `${what}: before its first rest`);
    }
  }
});

test('and a picture that is left out there is counted, on every screen by that screen\'s own refreshes', () => {
  for (const hz of SCREENS) for (const browser of Object.keys(BROWSERS)) for (const out of [1, 2, 3]) {
    if (browser === 'WebKit' && hz === 56) continue;
    // (once in forty pictures so many more refreshes go by. A screen's refresh is as much of a picture as it is of the time that one has there)
    const { told } = show(hz, browser, { secs: 8, more: (k) => (k % 40 === 39 ? (out + 1) * pictureEvery(hz) - 1 : 0) }), last = told[1], times = Math.floor((last.pictures - 5) / 40);
    assert.ok(Math.abs(last.lost - out * times) <= out + 0.6, `${hz} Hz, ${browser}, ${out} at a time: ${last.lost.toFixed(2)} lost, ${out * times} left out`);
  }
});

test('nor is there more of it on a phone whose browser tells when it showed each picture, had the pacer heard the screen before or not', () => {
  // (the first pictures on a screen of 90 Hz, drawn while the pacer took it for one of 60, were two lost)
  for (const hz of SCREENS) for (const knew of [true, false]) for (const out of [0, 1, 2]) {
    const { told } = show(hz, 'Android', { secs: 8, knew, shown: 2, more: (k) => (out && k % 40 === 39 ? (out + 1) * pictureEvery(hz) - 1 : 0) });
    for (const [what, lost, pictures] of [['the first motion', told[0].heard, told[0].pictures], ['the second', told[1].lost, told[1].pictures]]) {
      const times = Math.floor((pictures - 5) / 40);
      assert.ok(Math.abs(lost - out * times) <= out + 0.6, `${hz} Hz, ${knew ? 'heard' : 'not heard'} before, ${what}: ${lost.toFixed(2)} lost, ${out * times} left out`);
    }
  }
});

test('a page held back to a picture in 33 ms has lost one with each, however evenly it goes: with nothing drawn its clock is a fast one', () => {
  const PICTURES = 90;
  for (const [hz, div] of [[60, 1], [120, 2]]) for (const browser of Object.keys(BROWSERS)) for (const waits of [0, 1, 2, 3]) {
    // (`waits`: the pictures that the card has still to finish when the motion ends hold the first frames after it back too)
    const what = `${hz} Hz, ${browser}, ${waits} waits`, mon = monitor(browser), page = monitorOnBeats(mon, { hz, div });
    for (let m = 1; m <= 3; m++) {
      page.play([...motion(steady(PICTURES, THIRTY)), ...empty(waits, THIRTY), ...empty(10, 1000 / hz)]);
      const { skips, fpsFull } = mon.stats();
      assert.equal(fpsFull, 60, what);
      assert.ok(Math.abs(skips - m * (PICTURES - 1)) <= 4 * m, `${what}: ${skips} lost in ${m} motions of ${PICTURES} pictures`);
    }
  }
});

test('nor is it a slow one where the page is busy with something else then: it is called late, and its beat says nothing of the screen', (t) => {
  // (work of 33 ms on end, as Chrome was seen to give its frames under it on Wed 23 Dec 2026: every 33.3 ms, and the page called 35 to
  // 48 ms after each. In 20 of 22 stretches of ten such beats that was a screen of 30 Hz)
  const slow = motion(steady(60, THIRTY)), busy = Array.from({ length: 10 }, (_, i) => ({ ms: THIRTY, waited: 35 + ((i * 5) % 14), draw: false })), pages = [['the page', pageOnBeats(t)]];
  for (const browser of ['a computer', 'Android']) { const syncMon = monitor(browser); pages.push([browser, { meter: { syncMon }, play: monitorOnBeats(syncMon).play }]); }
  for (const [what, { meter: { syncMon: mon }, play }] of pages) for (const after of [busy, empty(10, T)]) {
    const had = mon.skips();
    play([...slow, ...after]);
    assert.equal(mon.stats().fpsFull, 60, what);
    assert.ok(Math.abs(mon.skips() - had - 56) <= 2, `${what}: ${mon.skips() - had} lost of 60 pictures that stood two refreshes each`);
  }
});

test('a page that is evenly slow on a fast screen is no slow screen: when its clock is heard, what it lost is counted', () => {
  // (a script of 18 ms: a picture every 20.8 ms on a screen of 144 or 240 Hz, as steady as one of 48, and every 20 on one of 200.
  // A computer's is taken for such a screen, but its beat has no time to spare in it, so that is only supposed. Until Wed 23
  // Dec 2026 it stayed so, and had lost nothing)
  for (const hz of [144, 200, 240]) for (const browser of Object.keys(BROWSERS)) {
    const own = 1000 / hz, best = pictureEvery(hz) * own, stands = Math.ceil(18.4 / own) * own, { mon, told } = show(hz, browser, { script: 18 });
    let pictures = 0;
    for (const { heard, pictures: more } of told) {
      pictures += more;
      const due = (pictures * (stands - best)) / best;
      assert.ok(due > 60 && Math.abs(heard - due) <= 0.02 * due + 2, `${hz} Hz, ${browser}: ${heard.toFixed(1)} of ${pictures} lost, ${due.toFixed(1)} due`);
    }
    assert.ok(Math.abs(mon.stats().fpsFull - 1000 / best) < 0.01, `${hz} Hz, ${browser}: a full rate of ${mon.stats().fpsFull}`);
  }
});

test('and one that is unevenly slow there loses as it goes: a beat that is no whole number of a slow screen\'s refreshes gives it away', () => {
  // (four scripts of 18 ms and one of 23: mostly a picture in 20 or 20.8 ms, as on a screen of 50 or 48 Hz. The count was begun
  // anew each time that this was believed: of the 114 lost in this motion at 200 Hz none was left)
  for (const hz of [144, 200, 240]) {
    const own = 1000 / hz, best = pictureEvery(hz) * own, scripts = [18, 18.2, 17.9, 18.1, 23], stands = (script) => Math.ceil((script + 0.4) / own) * own;
    const { told } = show(hz, 'a computer', { script: scripts, motions: 3 });
    for (const { lost, pictures } of told) {
      const due = pictures * scripts.reduce((sum, script) => sum + (stands(script) - best) / best, 0) / scripts.length;
      assert.ok(due > 60 && Math.abs(lost - due) <= 0.03 * due + 3, `${hz} Hz: ${lost.toFixed(1)} of ${pictures} lost, ${due.toFixed(1)} due`);
    }
  }
});

test('and one that is slow on a screen of 72 or 75 Hz loses by that screen\'s time, though its beat looks like 60', () => {
  // (WebKit begins a frame when the script before it ends: a picture in 17 or 18 ms, where one has 13.9 or 13.3)
  for (const hz of [72, 75]) for (const ms of [17, 18]) {
    const mon = monitor('WebKit'), page = monitorOnBeats(mon, { hz }), own = 1000 / hz, slow = [...motion(steady(400, ms)), ...empty(10, own)];
    page.play(slow);
    const had = mon.stats().lostPictures;
    page.play(slow);
    const due = 400 * (ms / own - 1), lost = mon.stats().lostPictures - had;
    assert.ok(Math.abs(lost - due) <= 0.06 * due, `${hz} Hz, a picture in ${ms} ms: ${lost.toFixed(1)} lost, ${due.toFixed(1)} due`);
  }
});

test('"It\'s like showing at 50-45 frames per second on my Chrome iPad": slow after a rest too', () => {
  for (const ms of [20, 20.8, 21.5]) {
    const mon = monitor('WebKit', { maxClockHz: 120 }), page = monitorOnBeats(mon, { hz: 120, div: 2 });
    page.play([...motion(steady(200, ms)), ...empty(10, H), ...motion(steady(200, ms)), ...empty(10, H)]);
    const due = (400 * (ms - T)) / T;
    assert.ok(Math.abs(mon.skips() - due) <= 0.08 * due + 3, `a picture in ${ms} ms: ${mon.skips()} lost, ${due.toFixed(0)} due`);
  }
});

test('a phone that saves its battery: once the clock is heard at rest nothing is lost, and what was taken for lost is taken back', () => {
  for (const browser of ['WebKit', 'Android', 'a computer']) {
    const mon = monitor(browser), page = monitorOnBeats(mon), beats = (n) => Array.from({ length: n }, (_, i) => ({ ms: browser === 'WebKit' ? 33 + (i % 3 === 2 ? 1 : 0) : THIRTY, late: 4 }));
    page.play(motion(beats(50)));
    assert.ok(mon.skips() > 40, `${browser}: while a motion goes on it may be a slow page`);
    page.play(empty(10, THIRTY));
    assert.deepEqual([mon.skips(), mon.hitches(), mon.stats().events.length], [0, 0, 0], `${browser}: taken back`);
    assert.ok(mon.doubtsClock(), `${browser}: and at every rest it is asked again`);
    const runs = mon.runStats().skips;
    page.play([...motion(beats(200)), ...empty(10, THIRTY)]);
    const st = mon.stats();
    assert.deepEqual([st.skips, st.hitches, st.fpsLine, st.fpsFull, mon.runStats().skips - runs, st.clockHz], [0, 0, 30, 30, 0, 30], browser);
    // a picture that stands two of its refreshes is one lost, and a script of 25 ms is in time there
    page.play([...motion([...beats(20), 2 * THIRTY, ...beats(20), { ms: THIRTY, script: 25 }, ...beats(20)]), ...empty(10, THIRTY)]);
    assert.equal(mon.skips(), 1, browser);
  }
});

/** The Jets on a phone that saves its battery, as the telemetry of 16 Dec 2026 has them: 33 and 34 ms from picture to picture, a script of 8 ms, and the card through at every beat. */
const jets = (n, more) => Array.from({ length: n }, (_, i) => ({ ms: 33 + (i % 3 === 2 ? 1 : 0), late: 3, script: 7, card: 6, ...more }));

test('the Jets there never rest: two seconds of thirty even beats, with the page through with every picture in good time, tell the browser', () => {
  const mon = monitor('WebKit', { maxClockHz: 120 }), page = monitorOnBeats(mon);
  // (it stood for half a second where the first programs were made)
  page.play([...jets(8), { ms: 500, script: 7, card: 6 }, ...jets(30)]);
  assert.ok(mon.skips() > 50, `it may be a slow page: ${mon.skips()}`);
  page.play(jets(60));
  const { lostPictures, fpsFull, skipRuns } = mon.stats();
  assert.equal(fpsFull, 30);
  assert.ok(Math.abs(lostPictures - 14) < 0.1, `the half second of it is left: ${lostPictures}`);
  page.play(jets(600));
  const st = mon.stats();
  assert.deepEqual([st.lostPictures, st.skipRuns, st.fpsLine], [lostPictures, skipRuns, 30]);
  page.play([2 * THIRTY, ...jets(20)]);
  assert.ok(Math.abs(mon.stats().lostPictures - lostPictures - 1) < 0.05, 'and one that stands two of its refreshes is one lost');
});

test('and a page that is slow there loses as it goes, however even its beat', () => {
  const every = (n, ms, more) => Array(n).fill({ ms, script: 7, card: 6, ...more }), WAYS = {
    'its script takes 20 ms': every(400, THIRTY, { script: 20 }),
    // (WebKit asks for the next frame when the card has one picture left to do)
    'its card takes 32 ms': every(400, THIRTY, { card: 32 }),
    'one picture in six takes the card 40 ms': Array.from({ length: 400 }, (_, i) => ({ ms: THIRTY, script: 7, card: i % 6 ? 6 : 40 })),
    'nobody can ask its card': every(400, THIRTY, { card: 0 }),
    'its beat is not even': Array.from({ length: 400 }, (_, i) => ({ ms: [33, 25, 42][i % 3], script: 7, card: 6 })),
    'one of its beats in eight is left out': Array.from({ length: 400 }, (_, i) => ({ ms: i % 8 ? THIRTY : 1.5 * THIRTY, script: 7, card: 6 })),
    'forty even ones a second': every(400, 25),
    // (an iPad that has grown hot is given thirty after sixty, and he sees it)
    'it had sixty before': [...every(120, T), ...every(400, THIRTY)],
  };
  for (const [what, beats] of Object.entries(WAYS)) {
    const mon = monitor('WebKit', { maxClockHz: 120 }), due = beats.reduce((sum, { ms }) => sum + (ms - T) / T, 0);
    monitorOnBeats(mon).play(beats);
    assert.equal(mon.stats().fpsFull, 60, what);
    assert.ok(Math.abs(mon.stats().lostPictures - due) <= 0.03 * due + 5, `${what}: ${mon.stats().lostPictures.toFixed(1)} lost, ${due.toFixed(1)} due`);
  }
});

test('what was truly lost before the screen was known stays counted, and only that', () => {
  const mon = monitor('a computer'), page = monitorOnBeats(mon, { hz: 100, div: 2 }), even = (n) => Array(n).fill([10, { ms: 10, draw: false }]).flat();
  // (two pictures stood for 40 and for 30 ms, where 20 are a picture's time there; by its sixtieth beat the screen is known)
  page.play([...even(12), 30, { ms: 10, draw: false }, ...even(8), 20, { ms: 10, draw: false }, ...even(5)]);
  assert.ok(mon.stats().lostPictures > 5, `until then by sixty a second: ${mon.stats().lostPictures}`);
  page.play(even(40));
  const st = mon.stats();
  assert.deepEqual([st.lostPictures, st.skips, st.hitches, st.fpsFull], [1.5, 2, 2, 50]);
  assert.deepEqual(st.events.map((e) => [e.n, e.lost, e.primaryCause]), [[1, 1, 'clock'], [1, 0.5, 'clock']]);
});

test('a slow page on such a screen has lost as much where the screen is known at its first rest as where it was known before', () => {
  // (a script of over 20 ms at 90 and at 100 Hz: a picture stands two, three or four refreshes, and is handed over late now and
  // then, which moves what is lost to the picture beside it)
  for (const hz of [90, 100]) for (const browser of Object.keys(BROWSERS)) {
    const own = 1000 / hz, beats = Array.from({ length: 300 }, (_, k) => ({ ms: own * [3, 2, 3, 4, 3, 3, 2][k % 7], late: [0.4, 0.8 * own, 0.4][k % 3], script: 1.6 * own }));
    const lost = [true, false].map((known) => {
      const mon = monitor(browser), page = monitorOnBeats(mon, { hz, div: 2 });
      if (known) page.play(empty(10, own));
      page.play([...motion(beats), ...empty(10, own)]);
      assert.ok(Math.abs(mon.stats().fpsFull - hz / 2) < 0.1, `${hz} Hz, ${browser}: ${mon.stats().fpsFull}`);
      return mon.stats().lostPictures;
    });
    assert.ok(lost[0] > 80 && Math.abs(lost[1] - lost[0]) <= 0.04 * lost[0], `${hz} Hz, ${browser}: ${lost[1].toFixed(1)} lost, and ${lost[0].toFixed(1)} where it was known`);
  }
});

test('a clock that changes its rate: counted by the one it has, and what was lost before stays counted', () => {
  const mon = monitor('WebKit', { maxClockHz: 120 }), page = monitorOnBeats(mon), one = 2 * T;
  page.play([...motion([...steady(60), one, ...steady(60), one, ...steady(60)]), ...empty(10, T)]);
  assert.equal(mon.skips(), 2);
  // it begins to save its battery: until a motion has ended nobody can say that it is the clock
  page.play([...motion(steady(30, THIRTY)), ...empty(10, THIRTY)]);
  const then = mon.skips();
  assert.ok(then >= 2 + 26, `${then}`);
  page.play([...motion(steady(200, THIRTY)), ...empty(10, THIRTY)]);
  assert.equal(mon.skips(), then);
  // and is on its cable again
  page.play([...motion([...steady(200), one, ...steady(60)]), ...empty(10, T)]);
  assert.equal(mon.skips(), then + 1);
  assert.equal(mon.stats().fpsFull, 60);
});

test('a window moved to a screen of another rate: what was lost on the first stays counted', () => {
  const mon = monitor('a computer'), page = monitorOnBeats(mon, { hz: 120, div: 2 }), at = (hz, n) => Array.from({ length: n * 2 }, (_, i) => ({ ms: 1000 / hz, draw: i % 2 === 0 }));
  page.play([...at(120, 100), { ms: 2 * T + H, draw: false }, ...at(120, 100)]);
  const had = mon.skips();
  assert.ok(had >= 2);
  page.play(at(100, 100));
  const known = mon.skips();
  assert.ok(known - had <= 12, `${known - had} until it was known`);
  page.play(at(100, 300));
  assert.equal(mon.skips(), known);
  assert.equal(mon.stats().fpsFull, 50);
  page.play([...at(120, 400)]);
  assert.equal(mon.skips(), known);
  assert.equal(mon.stats().fpsFull, 60);
});

const PHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', vendor: 'Apple Computer, Inc.' };

test('the page hears its clock when a motion with a slow beat has ended, and asks for no frame after any other', (t) => {
  const page = pageOnBeats(t, PHONE);
  page.play(motion(steady(60)));
  assert.equal(page.asked(), 0, 'after sixty a second');
  page.play(motion(steady(100, THIRTY)));
  assert.equal(page.asked(), 1, 'after thirty');
  const drawn = page.meter.syncMon.frames();
  let frames = 0;
  while (page.asked() && frames < 100) { frames++; page.play(empty(1, THIRTY)); }
  assert.equal(frames, 10, 'ten frames, and no more');
  assert.equal(page.meter.syncMon.frames(), drawn, 'with nothing drawn in them');
  const lost = page.meter.syncMon.skips();
  page.play(motion(steady(100, THIRTY)));
  assert.equal(page.meter.syncMon.skips(), lost, 'and thirty a second is all that it can show');
});

test('nor while anything moves: a beat with a picture in it tells nothing, and a slow page is asked for no more than it draws', (t) => {
  const page = pageOnBeats(t, PHONE), { meter } = page;
  page.play(motion(steady(100, THIRTY)));
  assert.equal(page.asked(), 1, 'it hears its clock,');
  page.play(steady(2, THIRTY));
  assert.equal(page.asked(), 0, 'and stops with the first picture of the next motion');
  // (the page's loop says at every frame in which the Surface turns alone that the pattern is at rest)
  for (let k = 0; k < 30; k++) {
    page.play([{ ms: THIRTY, stream: 'surface' }]); meter.endStreak('pattern');
    assert.equal(page.asked(), 0, `frame ${k} of a turn of the Surface`);
  }
  meter.endStreak('surface');
  assert.equal(page.asked(), 1, 'until all of it is at rest');
});

test('a loop that asks for every other frame, and draws nothing in it, tells no slow screen', (t) => {
  const page = pageOnBeats(t);
  page.play(motion(steady(60)));
  page.play(Array(30).fill({ ms: 2 * T, rested: T, draw: false }));
  assert.equal(page.meter.syncMon.stats().fpsFull, 60);
  page.play(motion([...steady(10), 2 * T, ...steady(10)]));
  assert.equal(page.meter.syncMon.skips(), 1, 'and a picture left out straight after it is one lost');
});

test('the episodes of a phone that saves its battery: the pictures that were lost and no other, in the totals and in the events', (t) => {
  const page = pageOnBeats(t, PHONE), slip = [...steady(30, THIRTY), 2 * THIRTY, ...steady(30, THIRTY)];
  const hear = () => { while (page.asked()) page.play(empty(1, THIRTY)); };
  const said = (ep) => [ep.skips, ep.hitches, ep.lostPictures, ep.skipEvents.reduce((n, e) => n + e.n, 0), Math.round(ep.fpsMotion), ep.hz];
  page.play(motion(steady(60, THIRTY))); hear();
  page.play(motion(steady(60, THIRTY))); hear();
  const first = page.sent('idle');
  assert.deepEqual(said(first), [0, 0, 0, 0, 30, 30]);
  assert.deepEqual([first.stood.hz, first.stood.by], [60, [0, 0, 2 * 55, 0, 0]], 'and each of both motions stood its two sixtieths, those from before the clock was heard too');
  page.play(motion(slip)); hear();
  assert.deepEqual(said(page.sent('idle')), [1, 1, 1, 1, 30, 30]);
});

test('nor has an episode of the Jets there, in which nothing rests', (t) => {
  const page = pageOnBeats(t, PHONE), said = (ep) => [ep.skips, ep.hitches, ep.lostPictures, ep.skipEvents.length, Math.round(ep.fpsMotion), ep.hz];
  page.play(jets(150));
  assert.deepEqual(said(page.sent('burst')), [0, 0, 0, 0, 30, 30]);
  page.play(jets(150));
  assert.deepEqual(said(page.sent('burst')), [0, 0, 0, 0, 30, 30]);
});

test('and where its first motion lost one, or its first episode went out before the clock was heard, they agree too', (t) => {
  const page = pageOnBeats(t, PHONE), slip = [...steady(30, THIRTY), 2 * THIRTY, ...steady(30, THIRTY)];
  const said = (ep) => [ep.skips, ep.skipEvents.reduce((n, e) => n + e.n, 0)];
  page.play(motion(slip).slice(0, -1));
  const [skips, events] = said(page.sent('surface-view'));
  assert.ok(skips > 50 && events > 50, `not known yet: ${skips}, ${events}`);
  page.play(motion(steady(10, THIRTY)));
  while (page.asked()) page.play(empty(1, THIRTY));
  assert.deepEqual(said(page.sent('idle')), [1, 1], 'the one that was lost');
});
