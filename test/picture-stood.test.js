// picture-stood.test.js — the helper looks at the page's own picture (tools/frame-truth/picture-watch.swift) and the page counts what it saw. His note, typed Mon 28 Dec 2026, with a recording of his
// laptop: "there are significant skips, but they are not reflected in the telemetry". In it 65 refreshes of 250 had no new picture, and the page, which had handed over every one within 2 ms, counted none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { swapGlobals } from './_dom.js';
import { createSyncMonitor, pageTimingOnly } from '../src/vsync.js';
import { createScreenLink, patchOf } from '../src/screen.js';

const T = 1000 / 60;
/** The refreshes from each picture to the next in his recording, from where the scroll begins. */
const HIS = [...'111211222111121112112121221211112221211221111321122112211211322212122211212221111211221121111111112122222111111111111221211212212111212211112111121122222111'].map(Number);
const LOST = HIS.reduce((a, n) => a + n - 1, 0);

/** The page draws at every refresh, in time; the screen shows its pictures as his did; the helper tells of it `after` refreshes later. lag: from a picture's frame to the screen. */
function visit({ lag = 2, after = 5, clockToo = false, his = HIS } = {}) {
  const mon = createSyncMonitor({ targetHz: 60 }), holds = [];
  let at = 40;
  for (const n of his) { if (n > 1) holds.push([at + 1, n - 1]); at += n; }
  for (let i = 0, skip = 0; i < at + 20; i++) {
    const t = 1000 + i * T;
    for (const [r, n] of holds) if (r + after === i) mon.pictureStood(1000 + (r + lag) * T, n, 60);
    if (clockToo) { const h = holds.find(([r]) => r === i + 1); if (h) skip = h[1]; }
    if (skip > 0 && clockToo) { skip--; continue; }                           // (the page itself had no frame there)
    mon.clock?.(t);
    mon.ended(mon.frame('pattern', t, 60, 1), t + 2);
  }
  return mon.stats();
}

test('his recording: every refresh without a new picture is a lost one, wherever between the frame and the screen the picture is', () => {
  assert.equal(LOST, 65);
  for (const lag of [2, 3]) {
    const st = visit({ lag });
    assert.equal(Math.round(st.lostPictures), LOST, `${lag} refreshes to the screen`);
    assert.deepEqual([st.skips, st.screenSkips], [LOST, LOST]);
  }
  assert.equal(createSyncMonitor().pictureStood(1000, 1, 60), false);          // (nothing had moved)
});

test('six recordings of the laptop, up to 27 lost in a second: all 1,827 are in the count of skips and in the cause that is saved', () => {
  const { runs } = JSON.parse(fs.readFileSync(new URL('./fixtures/m5-lost-pictures.json', import.meta.url)));
  let sum = 0;
  for (const [name, text] of Object.entries(runs)) {
    const his = [...text].map(Number), lost = his.reduce((a, n) => a + n - 1, 0), st = visit({ his });
    assert.deepEqual([st.skips, Math.round(st.lostPictures), st.causeCounts.screen], [lost, lost, lost], name);
    sum += lost;
  }
  assert.equal(sum, 1827);
});

test('a long stop is counted for the pictures that were due in it, and no rest is', () => {
  const mon = createSyncMonitor({ targetHz: 60 });
  for (let i = 0; i < 60; i++) mon.ended(mon.frame('pattern', 1000 + i * T, 60, 1), 1000 + i * T + 2);
  assert.equal(mon.pictureStood(1000 + 42 * T, 10, 60), true);
  assert.equal(mon.stats().skips, 10);
  mon.rest();
  // (the last picture is on the screen two refreshes after its frame; the helper saw it stand for a dozen, and the page had drawn none)
  mon.pictureStood(1000 + 62 * T, 12, 60);
  assert.ok(mon.stats().skips <= 11, String(mon.stats().skips));
});

test('what the page has counted of a delay is not counted again when it is seen on the screen', () => {
  const page = visit({ clockToo: true, after: 1e9 }), both = visit({ clockToo: true });
  assert.ok(page.lostPictures > 0.8 * LOST);
  assert.ok(both.lostPictures <= page.lostPictures + 0.1 * LOST, `${both.lostPictures} beside ${page.lostPictures}`);
});

test('the star goes only where the picture itself is looked at', () => {
  const st = { ...createSyncMonitor().stats(), by: 'handover', frames: 60 };
  assert.equal(pageTimingOnly({ ...st, screen: { asked: true, state: 'watching', picture: false } }), true);
  assert.equal(pageTimingOnly({ ...st, screen: { asked: true, state: 'watching', picture: true } }), false);
});

test('the page says where its picture is on the screens, in points, and again after the window has moved', () => {
  const win = { screenX: 618, screenY: 1700, outerWidth: 1331, outerHeight: 1000, innerWidth: 1331, innerHeight: 900 };
  win.top = win;
  assert.deepEqual(patchOf({ x: 0, y: 0, width: 1331, height: 900 }, win), { x: 1124, y: 2150, w: 320, h: 200 });
  assert.deepEqual(patchOf({ x: 0, y: 0, width: 665.5, height: 450 }, { ...win, top: undefined }), null);       // (in a frame)
  const near = { ...win, innerWidth: 665.5, innerHeight: 450 };                                                  // (the browser's zoom at 200 %)
  near.top = near;
  assert.deepEqual(patchOf({ x: 0, y: 0, width: 665.5, height: 450 }, near), { x: 1124, y: 2150, w: 320, h: 200 });
  const made = [], every = [], heard = [];
  class Source { constructor(url) { made.push(url); every.push(this); } close() {} }
  let at = { x: 10, y: 20, w: 96, h: 64, every: 1 }, look;
  const link = createScreenLink({ Source, patch: () => at, where: () => [50, 50], now: () => 1000, onHeld: (...a) => heard.push(a), timers: { setTimeout() {}, clearTimeout() {}, setInterval: (fn) => { look = fn; return 1; }, clearInterval() {} } });
  link.set(true);
  every[0].onopen();
  const say = (m) => every.at(-1).onmessage({ data: JSON.stringify(m) });
  say({ t: 'displays', displays: [{ id: 1, x: 0, y: 0, w: 100, h: 100, hz: 60 }] });
  say({ t: 'beat', by: 'picture', display: 1, nowMs: 900, of: 1, watching: true });
  say({ t: 'skip', by: 'picture', display: 1, atMs: 850, n: 2, how: 'held', seen: 1, of: 1 });
  assert.deepEqual([link.stats().picture, heard], [true, [[950, 2, 'held', 60, true]]]);
  look(); at = { ...at, x: 40 }; look();
  assert.deepEqual(made.map((u) => u.split('?')[1]), ['x=10&y=20&w=96&h=64&every=1', 'x=40&y=20&w=96&h=64&every=1']);
});

test('the rule of the helper itself, where there is a Mac to build it', { skip: process.platform !== 'darwin' }, (t) => {
  const from = new URL('../tools/frame-truth/picture-watch.swift', import.meta.url).pathname, bin = from.replace(/\.swift$/, '');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(from).mtimeMs) { t.skip('picture-watch is not built here'); return; }
  assert.match(execFileSync(bin, ['--selftest'], { encoding: 'utf8' }), /^ok: 65 /);
});

test('the page itself asks for its own picture: the pane in front, by its place in the window', async (t) => {
  const asked = [], win = { screenX: 0, screenY: 0, outerWidth: 1200, outerHeight: 900, innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {}, location: { search: '', hash: '' } };
  win.top = win;
  const g = swapGlobals({ window: win, EventSource: class { constructor(url) { asked.push(url); } close() {} } });
  t.after(() => g.restore());
  const { createPageMeter } = await import('../src/page-meter.js');
  const pane = (x, width) => ({ getBoundingClientRect: () => ({ x, y: 0, width, height: 800 }) });
  let front = 2;
  const meter = createPageMeter({
    getPrint: () => null, getTimes: () => null, getSkipLog: () => null, getMotionPacer: () => null, looker: {},
    isShown2: () => front === 2, isShown3: () => front === 3, getC2El: () => pane(0, 800), getC3El: () => pane(800, 400),
  });
  t.after(() => { meter.screenLink.set(false); meter.fidelity.dispose(); });
  meter.syncApi().set({ screen: 8957 });
  assert.equal(asked[0], 'http://127.0.0.1:8957/events?x=240&y=400&w=320&h=200&every=1');
  // (nobody sees a picture move there while the page moves on: the star comes back)
  front = 3;
  meter.screenLink.pause(); meter.screenLink.resume();
  assert.match(asked[1], /x=900&/);
});
