// mac-compositor.test.js — whose a hitch is, where the screen left out a picture that the page had handed over in time. His note of Tue 29 Dec 2026, 13:14: "I'm looking at the orbital flow, and there are
// some hitches, and it's recorded in the telemetry." The page was in time. Another program on that Mac kept its compositor at 85 % of a core, and macOS left out one picture in twenty. The helper tells of
// that now (test/compositor-watch.test.js): the page says it where it tells of the screen's hitches, the visit keeps it, and whoever reads an episode is told whose its skips are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { createScreenLink } from '../src/screen.js';
import { createLoadContext } from '../src/load-context.js';
import { createSkipLogger } from '../src/skip-log.js';
import { createPageMeter } from '../src/page-meter.js';
import { createSyncMonitor, syncTitle } from '../src/vsync.js';
import { witness } from '../mini/meter/screen.js';
import { formatReproReport, sanitizeEpisodeFixture } from '../tools/repro-episode.mjs';
import { formatNote, summarize, windowOf } from '../tools/lib/notes-telemetry.mjs';

const T = 1000 / 60, SCREEN = { id: 1, name: 'Panel', x: 0, y: 0, w: 1728, h: 1117, hz: 60, main: true };
/** The browser's end of the helper's line: say(message) is one of its words. */
function line() {
  const made = [];
  class Source { constructor(url) { this.url = url; made.push(this); } close() {} }
  return { made, Source, say: (m) => made.at(-1).onmessage({ data: JSON.stringify(m) }) };
}
const mac = (compositor) => ({ t: 'mac', compositor });

test('the page takes the word of the Mac, and lays it on what was lost since the last one', () => {
  const { made, Source, say } = line(), heard = [];
  let clock = 5000, counts = true;
  const link = createScreenLink({ Source, now: () => clock, where: () => [50, 50], timers: { setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {} }, onHeld: () => counts, onMac: (x) => heard.push(x) });
  const beat = () => say({ t: 'beat', by: 'picture', display: 1, nowMs: clock, of: 1, watching: true });
  const loss = (more) => { beat(); say({ t: 'skip', by: 'picture', how: 'held', display: 1, atMs: clock - 30, n: 1, seen: 1, of: 1, ...more }); };
  link.set(true); made[0].onopen();
  say({ t: 'hello', v: 1, displays: [SCREEN] }); beat();
  assert.deepEqual(['compositor' in link.stats(), 'compositorAtLoss' in link.stats(), link.state()], [false, false, 'watching'], 'a helper that never tells of it');
  say(mac(0.3));
  assert.deepEqual([link.stats().compositor, link.stats().compositorAtLoss, heard], [0.3, null, [0.3]], 'nothing was lost under it');
  clock += 1900; loss(); loss();
  counts = false; loss(); counts = true; loss({ seen: 1, of: 2 }); loss({ display: 9 });      // (at rest, by one counter alone, and on another display: none of them counts)
  assert.equal(link.stats().compositorAtLoss, null);
  say(mac(0.9));
  assert.deepEqual([link.stats().compositor, link.stats().compositorAtLoss], [0.9, 0.9], 'the two that count were lost in the two seconds that this word is of');
  clock += 2000; say(mac(0.2));
  assert.equal(link.stats().compositorAtLoss, 0.9, 'a later word is of a time in which nothing was lost');
  clock += 1000; loss(); clock += 900; say(mac(0.6));
  assert.ok(Math.abs(link.stats().compositorAtLoss - 0.8) < 1e-9);
  // a word that comes long after a loss is of another time, and an old one says nothing of now
  loss(); clock += 60000; say(mac(0.1));
  assert.ok(Math.abs(link.stats().compositorAtLoss - 0.8) < 1e-9);
  clock += 6000;
  assert.equal(link.stats().compositor, null);
  link.reset();
  assert.equal(link.stats().compositorAtLoss, null, 'the count begins again, and this with it');
  for (const bad of [undefined, null, '0.9', -0.1, NaN, 40, {}]) say(mac(bad));
  assert.deepEqual([link.stats().compositor, heard], [null, [0.3, 0.9, 0.2, 0.6, 0.1]]);
});

test('the hover says that the Mac was busy where it was, and else what it has always said', () => {
  const mon = createSyncMonitor({ targetHz: 60 });
  for (let i = 0; i < 120; i++) mon.ended(mon.frame('pattern', 1000 + i * T, 60, 1), 1000 + i * T + 2);
  const screen = (more) => ({ asked: true, state: 'watching', picture: true, display: SCREEN, ...more });
  const said = (more) => /(?:It is|All are|\d+ of them (?:is|are)) the screen's own: [^.]*\./.exec(syncTitle({ ...mon.stats(), screen: screen(more) }))?.[0];
  assert.equal(said({ compositorAtLoss: 0.9 }), undefined, 'nothing was lost, and nothing is said of the Mac');
  assert.doesNotMatch(syncTitle({ ...mon.stats(), screen: screen({ compositor: 0.9, compositorAtLoss: 0.9 }) }), /busy/);
  for (const i of [30, 50, 70]) mon.pictureStood(1000 + (i + 2.5) * T, 1, 60);
  const plain = 'All are the screen\'s own: the page\'s picture was handed over in time, and the display kept its old one or left it out.';
  for (const more of [{}, { compositorAtLoss: null }, { compositorAtLoss: 0.3 }, { compositor: 0.9, compositorAtLoss: 0.59 }]) assert.equal(said(more), plain, JSON.stringify(more));
  assert.equal(said({ compositorAtLoss: 0.86 }), plain.replace(/\.$/, ', while this Mac was busy (its compositor had 86 % of a core).'));
  assert.match(syncTitle({ ...mon.stats(), screen: { ...screen({ compositorAtLoss: 1.24 }), state: 'absent' } }), /this Mac was busy \(its compositor had 124 % of a core\)/, 'it was so, though the helper has gone since');
  assert.doesNotMatch(syncTitle(mon.stats()), /busy/);
});

test('an episode has the mean and the highest of its own time; a short one goes by the word before it, a hidden one by none', () => {
  let clock = 1000;
  const doc = { hidden: false, visibilityState: 'visible' }, win = { setTimeout: () => 1, clearTimeout() {} };
  const load = createLoadContext({ now: () => clock, win, doc, nav: {} }), of = () => { const { compositor, compositorMax } = load.snapshot(); return [compositor, compositorMax]; };
  load.setActive(true);
  assert.equal('compositor' in load.snapshot(), false, 'no helper told of it');
  for (const share of [0.8, 0.934, 0.85]) { clock += 2000; load.noteCompositor(share); }
  assert.deepEqual(of(), [0.86, 0.93]);
  clock += 500; load.reset();
  assert.deepEqual(of(), [0.85, 0.85]);
  clock += 1500; load.noteCompositor(0.2);
  assert.deepEqual(of(), [0.2, 0.2]);
  load.reset(); clock += 5001;
  assert.equal('compositor' in load.snapshot(), false, 'the helper has gone');
  load.noteCompositor(0.7); load.setActive(false); load.setActive(true);
  assert.equal('compositor' in load.snapshot(), false, 'the page was out of sight');
});

/**
 * A visit of two seconds under Play in which the screen leaves out `lost` pictures, and the helper has these words for the Mac: the hover's words and the episode, as the page itself makes them.
 * after: one word more, once nothing moves and the hover has been read (`first`).
 */
async function visit(t, { lost = [40, 60, 61, 90], words = [], picture = true, after = null } = {}) {
  let clock = 5000;
  t.mock.method(performance, 'now', () => clock);
  t.mock.method(globalThis, 'setTimeout', () => 0);
  const { made, Source, say } = line(), hears = {};
  const win = { screenX: 0, screenY: 0, outerWidth: 1200, outerHeight: 900, innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {}, location: { search: '', hash: '' } };
  win.top = win;
  const page = swapGlobals({ window: win, EventSource: Source });
  const button = { title: '', style: { setProperty() {} }, setAttribute() {}, addEventListener: (what, fn) => { hears[what] = fn; } }, pace = { hz: 60, div: 1 };
  let log = null;
  const meter = createPageMeter({
    fpsBtn: button, rootEl: { classList: { toggle() {}, contains: () => false }, dataset: {} }, isDark: () => false, getPrint: () => null, getTimes: () => null, getSkipLog: () => log, getGovernor: () => null,
    getMotionPacer: () => null, looker: {}, isShown2: () => true, isShown3: () => false, getC2El: () => ({ getBoundingClientRect: () => ({ x: 0, y: 0, width: 800, height: 800 }) }), getC3El: () => null,
  });
  meter.syncMon.setTargetHz(60);
  log = createSkipLogger({
    storage: null, now: () => 1.8e12 + clock, perfNow: () => clock, navigator: null, attachLifecycle: false, webdriver: false, hostname: 'yaroslavvb.github.io', protocol: 'https:', origin: 'https://yaroslavvb.github.io', search: '', hash: '',
    flushDelayMs: 0, getDeviceClass: () => 'desktop_high', getGpuRenderer: () => 'GPU', getSync: () => meter.syncStats(), getSyncCursor: () => meter.syncMon.cursor(), getSyncWindowMax: (since, opts) => meter.syncMon.windowMax(since, opts),
    getView: () => ({ sig: '44', kind: 'S', print: 'quotient', chart: 'globe', zoom: 1, tier: 0, playing: true, url: '#k=44&print=quotient' }), send: () => true,
  });
  try {
    log.onViewChange('init'); log.recordAction('play');
    meter.syncApi().set({ screen: 8957 });
    made[0].onopen();
    say({ t: 'hello', v: 1, displays: [SCREEN] });
    const by = picture ? { by: 'picture' } : {}, of = picture ? 1 : 2;
    for (let i = 0; i < 120; i++) {
      clock = 5000 + i * T;
      if (i % 15 === 0) say({ t: 'beat', ...by, display: 1, nowMs: clock, of, watching: true });
      if (lost.includes(i)) say({ t: 'skip', ...by, how: 'held', display: 1, atMs: clock - 5 * T + 2.5 * T, n: 1, seen: of, of });
      if (i % 30 === 29 && words.length) say(mac(words[(i - 29) / 30 % words.length]));
      meter.recordFrame('pattern', clock, pace);
    }
    hears.pointerenter();
    const first = button.title;
    if (after !== null) { clock += 900; say(mac(after)); hears.pointerenter(); }
    const episode = JSON.parse(JSON.stringify(log.flush('manual')).replaceAll(log.getSessionId(), 'ses_1').replaceAll(log.getDeviceId(), 'dev_1'));
    return { first, title: button.title, episode };
  } finally { log.close(); meter.screenLink.set(false); meter.fidelity.dispose(); page.restore(); t.mock.restoreAll(); }
}

test('the whole way through the page, for each way that the helper sees a loss: the counts stay, the hover and the visit say whose they are', async (t) => {
  for (const picture of [true, false]) {
    const before = await visit(t, { picture }), busy = await visit(t, { picture, words: [0.84, 0.92, 0.83, 0.85] }), eased = await visit(t, { picture, words: [0.28, 0.31] });
    assert.ok(before.episode.skips >= 3 && before.episode.diagnostics.skipBreakdown.displayExternal === before.episode.skips, JSON.stringify(before.episode.diagnostics.skipBreakdown));
    const share = ({ episode: { diagnostics: { loadContext: { compositor, compositorMax } } } }) => [compositor, compositorMax];
    assert.deepEqual([share(before), share(busy), share(eased)], [[undefined, undefined], [0.86, 0.92], [0.3, 0.31]]);
    assert.match(busy.title, /the screen's own: [^.]* left it out, while this Mac was busy \(its compositor had \d\d % of a core\)\./);
    assert.equal(eased.title, before.title);
    assert.equal(busy.title.replace(/, while this Mac was busy \([^)]*\)/, ''), before.title, 'one clause, and no other word');
    // the counts are the same to the last one, and the episode has the two numbers more and no more than forty bytes
    for (const told of [busy, eased]) {
      const long = JSON.stringify(told.episode).length;
      delete told.episode.diagnostics.loadContext.compositor; delete told.episode.diagnostics.loadContext.compositorMax;
      assert.deepEqual(told.episode, before.episode);
      assert.ok(long - JSON.stringify(before.episode).length <= 40, `${long - JSON.stringify(before.episode).length} bytes`);
    }
  }
});

test('a word that comes once Play has stopped is in the hover too', async (t) => {
  const { first, title } = await visit(t, { after: 0.9 });
  assert.doesNotMatch(first, /busy/);
  assert.equal(title.replace(', while this Mac was busy (its compositor had 90 % of a core)', ''), first);
  assert.notEqual(title, first);
});

test('who reads an episode is told whose its skips are, and is told nothing new where no helper told', async (t) => {
  const { episode } = await visit(t, { words: [0.86, 0.92, 0.8] }), { episode: before } = await visit(t), n = episode.skips;
  const words = new RegExp(`${n} of ${n} skips are the screen's own, the Mac's compositor at 86 % of a core \\(92 at the most\\)`);
  assert.match(formatReproReport(1, 1, sanitizeEpisodeFixture(episode), {}), new RegExp(`\\nRecorded Mac · ${words.source}\\n`));
  assert.doesNotMatch(formatReproReport(1, 1, sanitizeEpisodeFixture(before), {}), /Recorded Mac|compositor/);
  // (as the collector gives a compact row: the context and the breakdown on the episode itself)
  const note = { y: 2026, mo: 12, d: 29, h: 13, mi: 14, s: null, text: 'Feedback for Orbiflow. There are some hitches.' }, win = windowOf(note);
  const row = (e) => ({ id: 46346, ts: win.at, durationMs: 2000, device: {}, deviceLabel: 'macOS', sig: '44', print: 'quotient', chart: 'globe', zoom: 1, frames: e.frames, skips: e.skips, pops: 0, buildId: '20f3851',
    actions: ['play'], loadContext: e.diagnostics.loadContext, skipBreakdown: e.diagnostics.skipBreakdown });
  const told = (e) => formatNote(note, summarize([row(e)], win), { win, width: 0 });
  assert.match(told(episode), new RegExp(`\\n- Episode 46346 · ${words.source}\\.\\n`));
  assert.doesNotMatch(told(before), /compositor|the screen's own/);
});

test('Orbiflow Mini goes on as before under a word that it does not know', async () => {
  const run = async (words) => {
    const { made, Source, say } = line(), missed = [], seen = [];
    let clock = 1000;
    const env = { performance: { now: () => clock }, location: { href: 'https://example.org/#k=44&sync=screen' }, document: {}, EventSource: Source, screenX: 0, screenY: 0, outerWidth: 900, outerHeight: 800, innerWidth: 900, innerHeight: 700 };
    env.top = env;
    const screen = witness((...at) => missed.push(at), env);
    await new Promise(setImmediate);
    const also = () => { for (const w of words) say(w); };
    also(); say({ t: 'hello', v: 1, displays: [SCREEN] }); also();
    for (let i = 0; i < 40; i++) {
      clock += 250;
      say({ t: 'beat', by: 'picture', display: 1, nowMs: clock + 500, of: 1, watching: true, flow: true }); also();
      if (i % 7 === 3) { say({ t: 'skip', by: 'picture', how: 'held', display: 1, atMs: clock + 480, n: 2, seen: 1, of: 1 }); also(); }
      seen.push(screen.watched(1, true));
    }
    return { missed, seen, made: made.map((s) => s.url) };
  };
  const plain = await run([]);
  assert.ok(plain.missed.length === 12 && plain.seen.every(Boolean), JSON.stringify([plain.missed.length, plain.seen]));
  assert.deepEqual(await run([mac(0.86), mac(0), { t: 'mac' }]), plain);
});
