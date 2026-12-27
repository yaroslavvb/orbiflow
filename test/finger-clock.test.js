// finger-clock.test.js — a finger that comes down or lifts turns the frame clock of Chrome on Android, and no picture is lost for it.
//
// The telemetry of his Pixel 10, 14 to 26 Dec 2026: 943 of 2,031 drags lost a picture as the finger lifted, 107 as it came down. By itself
// the browser gives a page sixty frames a second there, on a screen of 120 Hz, and one at every refresh while a finger's moves come. So the
// last of a finger's frames is the last for two refreshes. Where it came one refresh after a picture the pacer let it go as too soon, and the
// old picture stood for four refreshes; where it was a picture's, that waited a refresh too long for the frame that takes it on its way.
//
// The class: every word of a finger that the browser tells the page, wherever on the page it is. Swept here on a stand-in for that browser
// (tools/lib/phone-clock.mjs, its own rules) with the page's own loop, pacer and meter: swipes, one beside a change of the page, one that
// stands still now and then, two fingers, a key that is pressed, a tap; the page in another app's window; a screen of 60 Hz. The other
// browsers, whose clock no finger turns, have every beat as they had it: test/pacer-beats.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as ahead from '../src/ahead.js';
import { attachFastStepUpPacer, createFrameLoop } from '../src/loop.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';
import { createSyncMonitor } from '../src/vsync.js';
import * as rhythm from '../src/rhythm.js';
import { createPhone, underFingers } from '../tools/lib/phone-clock.mjs';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const { askAtOnce, onPress, requestFrame, cancelFrame } = ahead, { turnsWithFinger } = rhythm;      // (by name of the whole module: on a page without them the first test says what that loses)
const H = 1000 / 120, page = { createFrameLoop, createMotionPacer, createSyncMonitor };
const rows = (o) => Object.fromEntries(underFingers(page, { n: 80, ...o }).map((r) => [r.name, r]));
const words = (r) => `${r.name}: ${r.lift.toFixed(2)} pictures lost at a lift and ${r.land.toFixed(2)} as a finger comes down, ${r.soon.toFixed(2)} drawn too soon`;

test('a lift and a press on that phone cost the page next to nothing, and its own meter says what they cost', (t) => {
  const was = rows({ pacer: { byFinger: false } }), is = rows();
  for (const r of Object.values(is)) t.diagnostic(`${words(r)}; before, ${was[r.name].lift.toFixed(2)} and ${was[r.name].land.toFixed(2)}`);
  // what the page lost by the rule alone: that is the fault, and what the telemetry has
  for (const name of ['a swipe', 'a swipe, and the page changes something at both ends', 'a swipe that stands still one time in four']) assert.ok(was[name].lift > 0.65 && was[name].lift < 0.85, `without the finger's beat, ${words(was[name])}`);
  assert.ok(was['a key that is pressed'].lift > 0.9 && was['a key that is pressed'].land > 0.9, words(was['a key that is pressed']));
  // and what it loses with it
  for (const r of Object.values(is)) {
    // half of the lifts still keep a picture up for three refreshes: the picture was due with a frame that the browser does not give
    assert.ok(r.lift <= (/swipe/.test(r.name) ? 0.3 : /two fingers/.test(r.name) ? 0.15 : 0.05), words(r));
    assert.ok(r.land <= 0.05, words(r));
    assert.ok(r.lost <= was[r.name].lost, `${r.name}: ${r.lost.toFixed(1)} lost, ${was[r.name].lost.toFixed(1)} before`);
    assert.ok(Math.abs(r.lost - r.says) <= 1.1, `${r.name}: ${r.lost.toFixed(1)} lost, the page says ${r.says.toFixed(1)}`);
    // one beat for one word, and a finger has two; the frames themselves are the browser's
    assert.ok(r.soon <= 2.02, words(r));
    assert.equal(was[r.name].soon, 0, words(was[r.name]));
  }
  // where no beat comes sooner than it did there is nothing to take: a tap that changes nothing, a screen of 60 Hz
  for (const name of ['a tap that changes nothing', 'a swipe on a screen of 60 Hz']) assert.deepEqual(is[name], was[name]);
});

test('the pacer: one beat for one word of a finger, and none in a browser whose clock no finger turns', () => {
  const at120 = (cfg) => { const p = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: false, ...cfg }), { maxClockHz: 240 }); for (let k = 0; k < 40; k++) p.observeTs(1000 + k * H); p.resetCadence(); return p; };
  const drawn = (p, words, n = 12) => Array.from({ length: n }, (_, k) => { if (words.includes(k)) p.fingerTurned(); return +p.step(2000 + k * H).draw; }).join('');
  assert.equal(drawn(at120({ byFinger: true }), []), '101010101010');
  // (before the third beat, which is due: the word is spent on it. Before the fourth, a refresh after a picture: it is drawn, and the next waits its two refreshes)
  assert.equal(drawn(at120({ byFinger: true }), [2]), '101010101010');
  assert.equal(drawn(at120({ byFinger: true }), [3]), '101101010101');
  assert.equal(drawn(at120({ byFinger: true }), [3, 4, 9]), '101110101101');
  assert.equal(drawn(at120({ byFinger: false }), [3, 4, 9]), '101010101010');
  assert.deepEqual([at120({ byFinger: true }).fingerTurned(), at120({ byFinger: false }).fingerTurned(), at120().fingerTurned()], [true, false, false], 'and here, in Node, it says so');
  // motion goes on by the time that has gone by, as ever: a hand's by a refresh, Play's by its picture. So where the clock is taken for one of 60 Hz still
  for (const hz of [120, 60]) {
    const p = attachFastStepUpPacer(createMotionPacer({ rate: '60hz', late: false, byFinger: true }), { maxClockHz: 240 });
    for (let k = 0; k < 40; k++) p.step(1000 + (k * 1000) / hz);
    let at = 1000 + 40000 / hz; while (!p.step(at).draw) at += 1000 / hz;
    p.fingerTurned();
    const soon = p.step(at + H, { policy: 'catch' }), play = p.step(at + H, { policy: 'step' });
    assert.deepEqual([p.hz(), soon.draw, soon.stepSec.toFixed(4), play.stepSec.toFixed(4)], [hz, true, '0.0083', '0.0167']);
    assert.deepEqual([p.step(at + H + 1000 / 60).draw, p.step(at + H + 1000 / 60).stepSec.toFixed(4)], [true, '0.0167']);
  }
  // which browser that is
  const says = (userAgent) => turnsWithFinger({ userAgent });
  assert.deepEqual([says('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36'),
    says('Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.0.0 Mobile/15E148 Safari/604.1'),
    says('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'),
    says('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0'), turnsWithFinger(null)], [true, false, false, false, false]);
});

test('the loop hears a finger after the last beat\'s picture is drawn, and asks for the next frame inside the lift', (t) => {
  const phone = createPhone();
  t.after(phone.install());
  t.after(() => onPress(null));
  let asked = 0;
  const own = globalThis.requestAnimationFrame, heard = [];
  globalThis.requestAnimationFrame = (cb) => { asked++; return own(cb); };
  // (a loop that waits for a frame, and one that does not)
  askAtOnce();
  assert.equal(asked, 0, 'nobody waits for a frame, and none is asked for');
  const id = requestFrame(() => {});
  askAtOnce();
  assert.equal(asked, 2, 'the loop\'s own, and once more');
  cancelFrame(id);
  askAtOnce();
  assert.equal(asked, 2);
  // on the clock: each lift in a row of fast beats asks once more, and none at rest or as a finger comes down
  const pacer = createMotionPacer({ rate: '60hz' }), loop = createFrameLoop({ beforeFrame(at) { const pace = pacer.step(at); heard.push(['beat', pace.draw]); return { run: pace.draw, pace, keepGoing: true }; } }), told = pacer.fingerTurned;
  pacer.fingerTurned = () => { heard.push(['finger', asked]); return told(); };
  loop.registerStage('a picture', () => { heard.push(['drawn']); phone.drawn({}); return true; });
  loop.setPacer(pacer); loop.request(); phone.run(1600);
  phone.hear((type) => heard.push([type, asked]));
  phone.finger({ down: 1700, up: 1800 }); phone.run(1900);
  loop.close();
  const place = (what, from = 0) => heard.findIndex(([w], i) => i >= from && w === what), down = place('finger'), up = place('finger', down + 1);
  assert.deepEqual([heard[down + 1][0], heard[up + 1][0]], ['pointerdown', 'pointerup'], 'told before any listener of the page\'s own');
  assert.equal(heard[down + 1][1], heard[down][1], 'as it comes down nothing more is asked for');
  assert.equal(heard[up + 1][1], heard[up][1] + 1, 'and as it lifts one frame is');
  assert.deepEqual(heard.slice(up + 2).filter(([w]) => w === 'beat')[0], ['beat', true], 'whose beat is a picture\'s');
  for (const at of [down, up]) { const last = heard.slice(0, at).filter(([w]) => w === 'beat' || w === 'drawn').at(-1); assert.ok(last[0] === 'drawn' || last[1] === false, 'the beat before it had its picture first'); }
});

test('the whole page on a phone: under the running Jets a swipe and a press leave no picture up too long; and on an iPad no two come in one picture\'s time', async (t) => {
  // (this tree's page in plain Node, tools/lib/page-twin/: the clock goes from 60 to 120 Hz with the finger and back, and of the two swipes one is a refresh longer, so
  // that one lifts after a picture and one after a beat let go. FINGER_PAGE=<a built page> tries another page)
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finger-clock-')), env = { ...process.env };
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  if (!env.FINGER_PAGE) assert.equal(spawnSync(process.execPath, [path.join(repo, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: repo, encoding: 'utf8', env }).status, 0);
  const file = env.FINGER_PAGE || path.join(dir, 'index.html'), T = 2 * H, KEY = '#views-key';
  const apart = async (device, slow) => {
    const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest', ms: slow })), at = (x) => ({ x: 0.45 + x, y: 0.5, type: 'touch', ms: H });
    const swipe = (n) => [{ act: 'down', ...at(0) }, ...Array.from({ length: n }, (_, i) => ({ act: 'move', ...at((0.12 * (i + 1)) / n) })), { act: 'up', ...at(0.12) }, ...rest(30)];
    const press = [{ act: 'pointerdown', on: KEY, type: 'touch', ms: H }, ...rest(5), { act: 'pointerup', type: 'touch', ms: H }, ...rest(12)];
    const steps = [...rest(90), { act: 'run', js: 'self.had = o.sync.get().frames - 1', ms: slow }, ...swipe(6), ...swipe(7), ...press, ...press, { act: 'run', js: 'return o.sync.frames(self.had).map((f) => f[1])', ms: slow }];
    const { lines, fell } = await playApart({ file, walk: { id: 'a finger on the running Jets', device, address: '#k=*642&print=jets', theme: 'dark', brief: true, steps } });
    assert.equal(fell, undefined);
    assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.error|  threw |  none: )/.test(l)), [], device);
    const times = JSON.parse(lines.find((l) => l.startsWith('  gives ')).slice(8));
    return times.slice(1).map((x, i) => +(x - times[i]).toFixed(1));
  };
  const phone = await apart('pixel-10', T), ipad = await apart('ipad-chrome', H);
  t.diagnostic(`on the phone ${phone.filter((d) => d < 13).length} pictures under 13 ms after the last and ${phone.filter((d) => d > 17).length} over 17, of ${phone.length}; on the iPad ${ipad.filter((d) => d < 13).length} and ${ipad.filter((d) => d > 17).length}, of ${ipad.length}`);
  assert.deepEqual(phone.filter((d) => d > 17), [], 'the times between the pictures on the phone, ms');
  assert.ok(phone.filter((d) => d < 13).length <= 8 && phone.length > 90 && ipad.length > 50, 'a picture sooner for each word of a finger, and no more');
  assert.deepEqual(ipad.filter((d) => d < 13 || d > 17), [], 'and on the iPad, whose clock no finger turns');
});
