// The cells (lib/lab/cells.mjs), offline: the pace in the key and the address (DESIGN-v3 §6), Play at ×4 from the views
// he used most and from the views his notes named, each lab target's share, his screens from tools/lib/devices.mjs, and
// the rotation's input from the page's own lists. Every episode, note and address here is synthetic: no note text, host,
// serial, session or path of his (the 15:15-shaped note has his view's shape, k=433 · clocks · uhp at rate 5.28 with a
// tc, and made-up v and ids).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { dayBounds, loadConfig } from '../lib/day.mjs';
import * as C from '../lib/lab/cells.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = new URL('../../../', import.meta.url);   // test/ -> tools/jerk-daily/ -> tools/ -> the repository
const BASE = loadConfig(join(ROOT, 'config.json'), join(ROOT, 'no-such-private-file.json'));
const DAY = '2026-12-11';
const TO = dayBounds(DAY, BASE).toMs;   // the end of his day (03:00 the next morning, his zone)
const HOUR = 3_600_000, DAYMS = 86_400_000;
const DENY = ['skiplog', 'device', 'sync', 'repro', 'api', 'coi'];
const { DEVICES } = await import(new URL('tools/lib/devices.mjs', REPO).href);
const prof = (id) => DEVICES.find((d) => d.id === id);
const vpOfProfile = (id, dw = 0, dh = 0) => `${prof(id).viewport.width + dw}x${prof(id).viewport.height + dh}`;

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'jerk-daily-cells-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const config = (t) => ({ ...BASE, dataDir: scratch(t) });
const keysOf = (hash) => C.paramsOf(hash).map(([k]) => k.toLowerCase());
function assertLabSafe(hash, what) {
  assert.ok(hash, `${what}: an address`);
  assert.equal(C.safeHash(hash), hash, `${what}: passes safeHash unchanged`);
  for (const k of DENY) assert.ok(!keysOf(hash).includes(k), `${what}: no ${k}=`);
  assert.ok(!/:\/\/|javascript:/i.test(decodeURIComponent(hash)), `${what}: holds no other address`);
}

// Synthetic labels the config's device patterns would place (a label only says Chrome or Safari to screenOf).
const LABEL = { m5: 'macOS 26 · Chrome 143 · M5 Max', mini: 'macOS 26 · Chrome 143 · M4', ipad: 'iPad · Chrome 159', pixel10: 'Pixel 10 Pro XL · Chrome 143', pixel9: 'Pixel 9 Pro XL · Chrome 143', other: 'Windows · Chrome 143' };
const OWN_VP = { m5: 'laptop', ipad: 'ipad-chrome', pixel10: 'pixel-10', pixel9: 'pixel-9' };
let nextId = 5000;
function ep(devKey, sig, print, chart, frames, extra = {}) {
  const id = nextId++;
  return {
    id, ts: TO - 2 * HOUR, devKey, dev: LABEL[devKey] ?? LABEL.other, vp: OWN_VP[devKey] ? vpOfProfile(OWN_VP[devKey]) : null,
    host: 'github-pages', app: 'orbiflow', pageKey: 'orbiflow', sig, print, chart, act: 'drag', acts: ['drag'], frames, skips: 0,
    attended: true, framed: false, url: `k=${C.tok(sig)}&print=${print}&chart=${chart}&v=0_0.${id}`, ...extra,
  };
}

// ------------------------------------------------------------------------------------------------ the pace
test('the pace is in the key: play@4 at |rate| ≥ 4, else play@1; the exact rate stays in the cell', () => {
  assert.equal(C.paceOf(5.28), 4);
  assert.equal(C.paceOf(-4), 4);
  assert.equal(C.paceOf(4), 4);
  assert.equal(C.paceOf(3.99), 1);
  assert.equal(C.paceOf(null), 1);
  assert.equal(C.paceOf('x'), 1);
  assert.equal(C.actionWord({ action: 'play', rate: 5.28 }), 'play@4');
  assert.equal(C.actionWord({ action: 'play', rate: -6 }), 'play@4');
  assert.equal(C.actionWord({ action: 'play', rate: 2 }), 'play@1');
  assert.equal(C.actionWord({ action: 'play' }), 'play@1');
  assert.equal(C.actionWord({ action: 'play', pace: 4 }), 'play@4');
  assert.equal(C.actionWord({ action: 'drag', rate: 9 }), 'drag');
  assert.equal(C.cellKey({ cls: 'flat', print: 'jets', chart: 'plane', action: 'drag' }), 'flat · jets · plane · drag');
  assert.equal(C.cellKey({ cls: 'hyperbolic', print: 'clocks', chart: 'uhp', action: 'play', rate: 5.28 }), 'hyperbolic · clocks · uhp · play@4');

  const fast = C.cellOf({ sig: '3333', print: 'jets', chart: 'disc', act: 'play', url: 'k=3333&print=jets&chart=disc&rate=4.92&play=1' });
  assert.equal(fast.key, 'hyperbolic · jets · disc · play@4');
  assert.equal(fast.rate, 4.92);
  assert.equal(fast.action, 'play');
  const slow = C.cellOf({ sig: '3333', print: 'jets', chart: 'disc', act: 'play-gen', url: 'k=3333&print=jets&chart=disc&play=1' });
  assert.equal(slow.key, 'hyperbolic · jets · disc · play@1');
  assert.equal(slow.rate, 1);
  const drag = C.cellOf({ sig: '3333', print: 'jets', chart: 'disc', act: 'drag', url: 'k=3333&rate=8' });
  assert.equal(drag.key, 'hyperbolic · jets · disc · drag');
  assert.equal(drag.rate, undefined);
});

test('the pace is in the address: rate=<r>&play=1, play=1 alone at the page\'s own pace', () => {
  assert.equal(C.canonicalAddress({ sig: '433', print: 'clocks', chart: 'uhp', action: 'play', rate: 5.28 }), 'k=433&print=clocks&chart=uhp&rate=5.28&play=1');
  assert.equal(C.canonicalAddress({ sig: '24∞', print: 'chain', chart: 'disc', action: 'play', rate: 4 }), 'k=24i&print=chain&chart=disc&rate=4&play=1');
  assert.equal(C.canonicalAddress({ sig: '24∞', print: 'chain', chart: 'disc', action: 'play' }), 'k=24i&print=chain&chart=disc&play=1');
  assert.equal(C.canonicalAddress({ sig: '24∞', print: 'chain', chart: 'disc', action: 'play', rate: 1 }), 'k=24i&print=chain&chart=disc&play=1');
  assert.equal(C.canonicalAddress({ sig: '*532', print: 'chain', chart: 'globe', action: 'play', rate: -6 }), 'k=*532&print=chain&chart=globe&rate=-6&play=1');
  assert.equal(C.canonicalAddress({ sig: '*532', print: 'chain', chart: 'globe', action: 'play@4', pace: 4 }), 'k=*532&print=chain&chart=globe&rate=4&play=1');
  assert.equal(C.canonicalAddress({ sig: '3333', print: 'jets', chart: 'disc', action: 'drag', rate: 4 }), 'k=3333&print=jets&chart=disc');
  assert.equal(C.canonicalAddress({ sig: '3333', print: '(3D surface)', chart: '(3D surface)', action: 'surface' }), 'k=3333&tab=surface');

  assert.equal(C.rateOf('k=1&rate=5.28&play=1'), 5.28);
  assert.equal(C.rateOf('k=1&rate=-4'), -4);
  assert.equal(C.rateOf('k=1&play=1'), null);
  assert.equal(C.rateOf('k=1&rate=abc'), null);
  assert.ok(C.isPlaying('#k=1&play=1'));
  assert.ok(!C.isPlaying('k=1&play=0'));
  // withPace: rate= and play=1 in place of any, at the end, everything else in its order; rate=1 is left out
  assert.equal(C.withPace('k=3333&play=1&z=2&rate=2', 4), 'k=3333&z=2&rate=4&play=1');
  assert.equal(C.withPace('k=3333&z=2', 1), 'k=3333&z=2&play=1');
  assert.equal(C.withPace('k=3333&z=2', -6), 'k=3333&z=2&rate=-6&play=1');
  assert.equal(C.withPace('k=3333&skiplog=https%3A%2F%2Fx.example&z=2'), 'k=3333&z=2&rate=4&play=1');
  // pinChart: chart= added before the pace when the address names none; an address naming one is left alone
  assert.equal(C.pinChart('k=22i&print=jets&v=1&rate=2&play=1', 'ring'), 'k=22i&print=jets&v=1&chart=ring&rate=2&play=1');
  assert.equal(C.pinChart('k=22i&print=jets', 'ring'), 'k=22i&print=jets&chart=ring');
  assert.equal(C.pinChart('k=22i&chart=plane&print=jets', 'ring'), 'k=22i&chart=plane&print=jets');
  assert.equal(C.pinChart('k=22i&print=jets', '(none)'), 'k=22i&print=jets');
  assert.equal(C.paramOf('k=4*2&print=jets+x&tc=c2.0.1_t3.0.1', 'print'), 'jets x');
  assert.equal(C.paramOf('k=1&c=', 'c'), '');
  assert.equal(C.paramOf('k=1', 'c'), null);
});

test('safeHash: the DENY keys and other addresses go; a long address is cut at a parameter\'s end', () => {
  assert.equal(C.safeHash('#k=3333&skiplog=https%3A%2F%2Fx.example&device=x&sync=probe&z=2.5&repro=1&api=y&coi=1&back=https://e.x'), 'k=3333&z=2.5');
  assert.equal(C.safeHash('k=3333&SkipLog=x&Device=y&z=1'), 'k=3333&z=1');
  const parts = ['k=3333'];
  for (let i = 0; i < 40; i++) parts.push(`x${i}=${'7'.repeat(90)}`);
  const long = parts.join('&');
  const cut = C.safeHash(long);
  assert.ok(long.length > C.HASH_MAX);
  assert.ok(cut.length <= C.HASH_MAX);
  for (const kv of cut.split('&')) assert.ok(parts.includes(kv), 'every kept parameter is whole');
});

test('pickCells keys Play by its pace and keeps the rate of most frames; a v2 cell keyed "· play" is read as play@1', (t) => {
  const cfg = config(t);
  const pep = (url, frames, skips) => ep('m5', '3333', 'jets', 'disc', frames, { act: 'play', acts: ['play'], skips, counted: skips, url, ts: TO - 10 * HOUR });
  const eps = [
    pep('k=3333&print=jets&chart=disc&rate=5.28&play=1', 5000, 10),
    pep('k=3333&print=jets&chart=disc&play=1', 3000, 5),
    pep('k=3333&print=jets&chart=disc&rate=-6&play=1', 1000, 1),
  ];
  const prev = [
    { cell: 'hyperbolic · jets · disc · play', cls: 'hyperbolic', sig: '3333', print: 'jets', chart: 'disc', action: 'play', cleanNights: 1, firstPicked: '2026-12-09' },
    { cell: 'hyperbolic · jets · uhp · play', cls: 'hyperbolic', sig: '*642', print: 'jets', chart: 'uhp', action: 'play', cleanNights: 0, firstPicked: '2026-12-10' },
    { cell: 'spherical · chain · globe · play', cls: 'spherical', sig: '*532', print: 'chain', chart: 'globe', action: 'play', rate: 6, cleanNights: 0, firstPicked: '2026-12-10' },
  ];
  const cells = C.pickCells({ episodes: eps, notes: [], previous: prev, config: cfg, date: DAY });
  const byKey = Object.fromEntries(cells.map((c) => [c.cell, c]));
  const fast = byKey['hyperbolic · jets · disc · play@4'];
  assert.equal(fast.devices.m5.frames, 6000);
  assert.equal(fast.rate, 5.28, 'the rate of most of its frames');
  assert.equal(fast.pace, 4);
  assert.equal(fast.canonical, 'k=3333&print=jets&chart=disc&rate=5.28&play=1');
  const slow = byKey['hyperbolic · jets · disc · play@1'];
  assert.equal(slow.devices.m5.frames, 3000);
  assert.equal(slow.rate, 1);
  assert.equal(slow.canonical, 'k=3333&print=jets&chart=disc&play=1');
  assert.equal(slow.firstPicked, '2026-12-09', 'the v2 cell "· play" is this play@1 cell');
  assert.equal(slow.cleanNights, 0);
  assert.equal(byKey['hyperbolic · jets · uhp · play@1']?.carried, true);
  assert.equal(byKey['hyperbolic · jets · uhp · play@1'].cleanNights, 1);
  assert.equal(byKey['spherical · chain · globe · play@4']?.carried, true, 'a v2 cell that kept a fast rate is play@4');
  assert.ok(!cells.some((c) => / · play$/.test(c.cell)), 'no key without its pace');
});

// ------------------------------------------------------------------------------------------------ his screens
test('screens: the orbiflow table loads, and screenOf picks his profile by device, browser, frame and viewport', () => {
  assert.ok(C.screens, 'tools/lib/devices.mjs loads in the orbiflow layout');
  assert.equal(C.screens.DEVICES, DEVICES);
  const s = (e) => C.screenOf(e, { config: BASE });
  // the iPad in Spacesheep's frame: nearest its own viewport among the frame's profile and the window's
  const nearWindow = s({ devKey: 'ipad', dev: LABEL.ipad, framed: true, vp: vpOfProfile('ipad-chrome', 0, 6) });
  assert.equal(nearWindow.id, 'ipad-chrome');
  assert.equal(nearWindow.engine, 'webkit');
  assert.match(nearWindow.note, /^Chromium at the size of the iPad, Chrome/);
  assert.match(nearWindow.note, /nothing of how WebKit draws or times it/);
  const inFrame = s({ devKey: 'ipad', dev: LABEL.ipad, framed: true, vp: vpOfProfile('ipad-frame') });
  assert.equal(inFrame.id, 'ipad-frame');
  assert.equal(inFrame.of, 'ipad-chrome');
  assert.equal(s({ devKey: 'ipad', dev: LABEL.ipad, framed: true }).id, 'ipad-frame', 'no viewport: the frame');
  assert.equal(s({ devKey: 'ipad', dev: LABEL.ipad, framed: false, vp: vpOfProfile('ipad-frame') }).id, 'ipad-chrome', 'not framed: the window');
  assert.equal(s({ devKey: 'ipad', dev: 'iPad · Safari 26' }).id, 'ipad-safari');
  assert.equal(s({ devKey: 'ipad', dev: 'iPad · CriOS 159 · Safari' }).id, 'ipad-chrome');
  const p9 = s({ devKey: 'pixel9', dev: LABEL.pixel9, vp: vpOfProfile('pixel-9') });
  assert.equal(p9.id, 'pixel-9');
  assert.equal(p9.note, undefined, 'Chromium: nothing to warn of');
  assert.equal(s({ devKey: 'pixel10', framed: true, vp: vpOfProfile('pixel-10-frame') }).id, 'pixel-10-frame');
  assert.equal(s({ devKey: 'm5', framed: true, vp: vpOfProfile('laptop-frame-wide') }).id, 'laptop-frame-wide');
  assert.equal(s({ devKey: 'm5', framed: true, vp: vpOfProfile('laptop-frame', 3, -2) }).id, 'laptop-frame');
  assert.equal(s({ devKey: 'm5', vp: vpOfProfile('laptop-frame-wide') }).id, 'laptop');
  assert.equal(s({ devKey: 'mini' }), null, 'the mini has no profile in the table');
  assert.equal(s({ devKey: 'other' }), null);
  assert.equal(s(null), null);
  // a device in config.json may name its own profiles; a table without them gives none
  const own = { devices: [{ key: 'm5', screens: ['pixel-9'] }] };
  assert.equal(C.screenOf({ devKey: 'm5' }, { config: own }).id, 'pixel-9');
  assert.equal(C.screenOf({ devKey: 'm5' }, { config: BASE, table: [] }), null);
});

test('the cells module holds no size of its own (orbiflow AGENTS.md, "Check at his screens")', () => {
  const src = readFileSync(join(ROOT, 'lib', 'lab', 'cells.mjs'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  assert.ok(!/\b\d{3,4}\s*[x×]\s*\d{3,4}\b/.test(src), 'no WxH literal in the code');
  assert.ok(!/\b(?:width|height)\s*:\s*\d/.test(src), 'no width: or height: literal');
  assert.ok(!/viewport\s*:\s*\{/.test(src), 'no viewport of its own');
});

// ------------------------------------------------------------------------------------------------ (b) named
// A 15:15-shaped note: a visual note with the ghosting symptom on the iPad, in Spacesheep's frame, at rate 5.28.
const T1515 = TO - 12 * HOUR + 15 * 60_000;
const ADDR_1515 = 'k=433&skiplog=https%3A%2F%2Ftelemetry.example%2Fingest&p=012&c=&chart=uhp&print=clocks&tc=c2.0.1_t3.0.1&v=0_-1.5_0.25_1.25&device=test-ipad&rate=5.28&play=1';
const KEPT_1515 = 'k=433&p=012&c=&chart=uhp&print=clocks&tc=c2.0.1_t3.0.1&v=0_-1.5_0.25_1.25&rate=5.28&play=1';
function namedFixture() {
  const e1515 = ep('ipad', '433', 'clocks', 'uhp', 9000, { id: 11, ts: T1515 - 60_000, host: 'spacesheep', framed: true, vp: vpOfProfile('ipad-chrome', 0, 6), act: 'play', acts: ['play'], url: ADDR_1515 });
  const eNear = ep('ipad', '433', 'clocks', 'uhp', 300, { id: 12, ts: T1515 - 5_000, host: 'spacesheep', framed: true, url: 'k=433&print=clocks&chart=disc' });
  const eM5 = ep('m5', '4*2', 'jets', 'plane', 4000, { id: 21, ts: T1515 - 2 * HOUR, url: 'k=4*2&print=jets&chart=plane&v=1_2_0&z=0.5' });
  const eP9 = ep('pixel9', '2222', 'chain', 'plane', 2000, { id: 31, ts: T1515 - 3 * HOUR, act: 'play', url: 'k=2222&print=chain&chart=plane&v=3_4_0&play=1' });
  const eFrieze = ep('m5', '22∞', 'jets', 'ring', 2000, { id: 41, ts: T1515 - 4 * HOUR, url: 'k=22i&print=jets&v=5_6_0&back=https://example.test/x' });
  const ePaused = ep('ipad', '*532', 'drops', 'globe', 800, { id: 51, ts: T1515 - 5 * HOUR, url: 'k=*532&print=drops&chart=globe&rate=8' });
  const eSurface = ep('m5', '3333', 'jets', 'disc', 500, { id: 61, ts: T1515 - 6 * HOUR, url: 'k=3333&print=jets&tab=surface' });
  const note = (id, ts, category, devKey, url, episodes, extra = {}) => ({
    id, ts, pt: `${DAY} ${new Date(ts).toISOString().slice(11, 16)}`, category, symptoms: [], devKey, url, episodes, caught: 'yes', build: 'abc1234', ...extra,
  });
  const notes = [
    note('n-1515', T1515, 'visual', 'ipad', ADDR_1515, [11, 12], { pt: `${DAY} 15:15`, symptoms: ['meter-agrees', 'ghosting'], viewParts: { sig: '433', print: 'clocks', chart: 'uhp' } }),
    note('n-m5', eM5.ts + 1000, 'jerk', 'm5', eM5.url, [21], { pt: `${DAY} 13:15`, viewParts: { sig: '4*2', print: 'jets', chart: 'plane' } }),
    note('n-m5-again', eM5.ts + 9000, 'jerk', 'm5', eM5.url, [21], { pt: `${DAY} 13:16`, viewParts: { sig: '4*2', print: 'jets', chart: 'plane' } }),
    note('n-p9', eP9.ts + 1000, 'jerk', 'pixel9', eP9.url, [31], { pt: `${DAY} 12:15`, viewParts: { sig: '2222', print: 'chain', chart: 'plane' } }),
    note('n-frieze', eFrieze.ts + 1000, 'visual', 'm5', eFrieze.url, [41], { pt: `${DAY} 11:15`, symptoms: ['ghosting'], viewParts: { sig: '22∞', print: 'jets', chart: 'ring' } }),
    note('n-paused', ePaused.ts + 1000, 'jerk', 'ipad', ePaused.url, [51], { pt: `${DAY} 10:15`, viewParts: { sig: '*532', print: 'drops', chart: 'globe' } }),
    note('n-surface', eSurface.ts + 1000, 'jerk', 'm5', eSurface.url, [61], { pt: `${DAY} 09:15` }),
    note('n-none', T1515 + HOUR, 'jerk', null, null, [], { pt: `${DAY} 16:15`, caught: 'no-telemetry' }),
    note('n-ui', T1515 + 2 * HOUR, 'ui', 'm5', eM5.url, [21]),
    note('n-blur', T1515 + 3 * HOUR, 'visual', 'm5', eM5.url, [21], { symptoms: ['blur'] }),
  ];
  return { notes, episodes: [e1515, eNear, eM5, eP9, eFrieze, ePaused, eSurface] };
}

test('isNamedNote: a jerk note, or a visual note with the ghosting symptom', () => {
  assert.ok(C.isNamedNote({ category: 'jerk' }));
  assert.ok(C.isNamedNote({ category: 'visual', symptoms: ['meter-agrees', 'ghosting'] }));
  assert.ok(!C.isNamedNote({ category: 'visual', symptoms: ['blur'] }));
  assert.ok(!C.isNamedNote({ category: 'visual' }));
  assert.ok(!C.isNamedNote({ category: 'feature', symptoms: ['ghosting'] }));
  assert.ok(!C.isNamedNote(null));
});

test('named cells: his stored address verbatim after safeHash; rate=5.28 and tc kept, the DENY keys stripped', () => {
  const { notes, episodes } = namedFixture();
  const { cells, left } = C.namedCells({ notes, episodes, config: BASE });
  const c = cells.find((x) => x.notes.some((n) => n.id === 'n-1515'));
  assert.equal(c.hash, KEPT_1515, 'verbatim, in order, less skiplog= and device=');
  assert.equal(C.paramOf(c.hash, 'rate'), '5.28');
  assert.equal(C.paramOf(c.hash, 'tc'), 'c2.0.1_t3.0.1');
  assert.ok(!keysOf(c.hash).includes('skiplog') && !keysOf(c.hash).includes('device'));
  assert.deepEqual(c.changes, ['skiplog=, device= dropped']);
  assert.equal(c.cell, 'hyperbolic · clocks · uhp · play@4');
  assert.equal(c.rate, 5.28);
  assert.equal(c.pace, 4);
  assert.equal(c.playing, true);
  assert.equal(c.sig, '433');
  assert.equal(c.episode, 11, 'the episode whose address is the note\'s, not the nearest');
  assert.equal(c.notes[0].hhmm, '15:15');
  assert.equal(c.screen, 'ipad-chrome', 'its viewport in the frame is the window\'s: the iPad Chrome profile');
  assert.match(c.screenNote, /^Chromium at the size of the iPad, Chrome/);
  assert.equal(c.why, 'the 15:15 note on the iPad (ghosting), at ×5.28');
  assert.deepEqual(left.map((l) => l.note).sort(), ['n-none', 'n-surface']);
  assert.match(left.find((l) => l.note === 'n-none').why, /no address to replay/);
  assert.match(left.find((l) => l.note === 'n-surface').why, /3D surface/);
  assert.ok(!cells.some((x) => x.notes.some((n) => n.id === 'n-ui' || n.id === 'n-blur')), 'not jerk or ghosting: no cell');
});

test('named cells: a view not playing gets rate=4&play=1 (his own fast rate kept); one playing at ×1 stays as it was', () => {
  const { notes, episodes } = namedFixture();
  const { cells } = C.namedCells({ notes, episodes, config: BASE });
  const byNote = (id) => cells.find((x) => x.notes.some((n) => n.id === id));
  const m5 = byNote('n-m5');
  assert.equal(m5.hash, 'k=4*2&print=jets&chart=plane&v=1_2_0&z=0.5&rate=4&play=1');
  assert.deepEqual(m5.changes, ['rate=4&play=1 added (not playing)']);
  assert.equal(m5.cell, 'flat · jets · plane · play@4');
  assert.equal(m5.notes.length, 2, 'two notes on one address make one cell');
  assert.equal(m5.notes[0].id, 'n-m5-again', 'newest first');
  assert.equal(m5.why, 'the 13:15 and 13:16 notes on the M5 (jerk), at ×4');
  const paused = byNote('n-paused');
  assert.equal(paused.hash, 'k=*532&print=drops&chart=globe&rate=8&play=1');
  assert.equal(paused.rate, 8);
  assert.match(paused.changes[0], /his rate=8 kept/);
  const p9 = byNote('n-p9');
  assert.equal(p9.hash, 'k=2222&print=chain&chart=plane&v=3_4_0&play=1', 'playing at the page\'s own pace: verbatim');
  assert.equal(p9.cell, 'flat · chain · plane · play@1');
  assert.equal(p9.rate, 1);
  assert.deepEqual(p9.changes, []);
  assert.match(p9.why, /as he had it playing/);
  const frieze = byNote('n-frieze');
  assert.equal(frieze.hash, 'k=22i&print=jets&v=5_6_0&chart=ring&rate=4&play=1', 'its chart pinned: the default changed');
  assert.equal(frieze.sig, '22∞');
  assert.equal(frieze.cell, 'flat · jets · ring · play@4');
  assert.deepEqual(frieze.changes, ['back= dropped', 'chart=ring added (the address named none)', 'rate=4&play=1 added (not playing)']);
  // newest note first
  assert.deepEqual(cells.map((x) => x.notes[0].id), ['n-1515', 'n-m5-again', 'n-p9', 'n-frieze', 'n-paused']);
  for (const x of cells) assertLabSafe(x.hash, `named ${x.notes[0].id}`);
});

// ------------------------------------------------------------------------------------------------ (a) used
function usedFixture() {
  const at = (h) => TO - h * HOUR;
  const eps = [
    // flat · jets · plane: 8,000 frames (the M5's 5,000 with rate=2 and no chart in its address; the iPad's 3,000)
    ep('m5', '4*2', 'jets', 'plane', 5000, { ts: at(30), act: 'play', url: 'k=4*2&print=jets&v=1_1_0&rate=2&play=1' }),
    ep('ipad', '632', 'jets', 'plane', 3000, { ts: at(40) }),
    // hyperbolic · jets · disc: 6,500 (the iPad's longest episode had changed view before it flushed: not taken)
    ep('ipad', '3333', 'jets', 'disc', 2000, { ts: at(50), url: 'k=3333&print=jets&chart=disc&v=0_0.2' }),
    ep('ipad', '3333', 'jets', 'disc', 4000, { ts: at(51), url: 'k=2222&print=chain&chart=plane&v=9_9_0' }),
    ep('m5', '3333', 'jets', 'disc', 500, { ts: at(52) }),
    // spherical · chain · globe: 4,000 on the Pixel 10
    ep('pixel10', '*532', 'chain', 'globe', 4000, { ts: at(60) }),
    // with cusps · clocks · uhp: 1,500, the Pixel 9's own top
    ep('pixel9', '23∞', 'clocks', 'uhp', 1500, { ts: at(70), url: 'k=23i&print=clocks&chart=uhp&v=0_0.7' }),
    // hyperbolic · chain · uhp: 900, the mini's own top, with no address that opens it
    ep('mini', '*642', 'chain', 'uhp', 900, { ts: at(80), url: 'k=2222&print=chain&chart=plane' }),
    // left out
    ep('other', '4*2', 'pebbles', 'plane', 1_000_000, { ts: at(3) }),                 // a stranger: the page is public
    ep('m5', '*642', 'jets', 'uhp', 900_000, { ts: at(4), attended: false }),         // nobody there
    ep('m5', '2222', 'drops', 'plane', 800_000, { ts: at(5), host: 'local' }),        // a local copy
    ep('ipad', '2222', 'drops', 'plane', 700_000, { ts: TO - 8 * DAYMS }),            // older than 7 days
    ep('ipad', '3333', 'jets', 'disc', 600_000, { ts: at(6), url: 'k=3333&print=jets&tab=surface' }),   // the 3D surface
    ep('ipad', '3333', 'jets', 'disc', 500_000, { ts: at(7), pageKey: 'unknown' }),   // no page of his
    ep('ipad', '3333', 'jets', 'disc', 400_000, { ts: at(8), app: 'some-other-app' }),
    ep('ipad', null, 'jets', 'disc', 300_000, { ts: at(9) }),                         // no view
    ep('m5', '4*2', 'jets', 'plane', 200_000, { ts: TO + HOUR }),                     // after the window
  ];
  return eps;
}

test('used cells: the top 3 of his attended frames by class · print · chart, plus each device\'s top; strangers left out', () => {
  const { cells, out, frames, views } = C.usedCells({ episodes: usedFixture(), config: BASE, toMs: TO });
  assert.deepEqual(out, { outside: 2, stranger: 1, unattended: 1, host: 1, page: 2, surface: 1, noView: 1 });
  assert.equal(frames, 8000 + 6500 + 4000 + 1500 + 900);
  assert.equal(views, 5);
  assert.deepEqual(cells.map((c) => [c.cell, c.rank, c.top, c.topOf]), [
    ['flat · jets · plane · play@4', 1, true, ['m5']],
    ['hyperbolic · jets · disc · play@4', 2, true, ['ipad']],
    ['spherical · chain · globe · play@4', 3, true, ['pixel10']],
    ['hyperbolic · chain · uhp · play@4', 5, false, ['mini']],
    ['with cusps · clocks · uhp · play@4', 4, false, ['pixel9']],
  ]);
  assert.ok(!cells.some((c) => c.print === 'pebbles' || c.print === 'drops'), 'the stranger\'s million frames make no view of his');
  const [flat, disc, sph, mini, p9] = cells;
  // the view's longest episode's own address, its rate replaced by rate=4&play=1, its chart pinned
  assert.equal(flat.hash, `k=4*2&print=jets&v=1_1_0&chart=plane&rate=4&play=1`);
  assert.equal(flat.address, 'his');
  assert.equal(flat.devKey, 'm5');
  assert.equal(flat.screen, 'laptop');
  assert.equal(flat.screenNote, null);
  assert.equal(flat.sig, '4*2');
  assert.deepEqual(flat.framesBy, { m5: 5000, ipad: 3000 });
  assert.equal(flat.share, 0.3828);
  assert.match(flat.hashBy.ipad, /^k=632&print=jets&chart=plane&v=0_0\.\d+&rate=4&play=1$/);
  assert.deepEqual(flat.sigBy, { m5: '4*2', ipad: '632' });
  assert.equal(flat.why, 'the most used view of the 7 days; the M5\'s most used: 8,000 frames while you used it (M5 5,000, iPad 3,000)');
  // an address that opens another view is not taken, even from the longest episode
  assert.equal(disc.hash, 'k=3333&print=jets&chart=disc&v=0_0.2&rate=4&play=1');
  assert.equal(disc.framesBy.ipad, 6000);
  assert.equal(disc.screen, 'ipad-chrome');
  assert.match(disc.screenNote, /WebKit/);
  assert.equal(sph.screen, 'pixel-10');
  // no address opens the mini's view: its canonical address, and no screen (the mini is no profile of the table)
  assert.equal(mini.address, 'plain');
  assert.equal(mini.hash, 'k=*642&print=chain&chart=uhp&rate=4&play=1');
  assert.equal(mini.screen, null);
  assert.equal(mini.devKey, 'mini');
  assert.match(mini.why, /^the mini's most used: 900 frames/);
  // a device's own top, not in the top 3: its own episode
  assert.equal(p9.hash, 'k=23i&print=clocks&chart=uhp&v=0_0.7&rate=4&play=1');
  assert.equal(p9.screen, 'pixel-9');
  for (const c of cells) {
    assert.equal(c.rate, 4);
    assert.equal(c.pace, 4);
    assertLabSafe(c.hash, `used ${c.cell}`);
    for (const [k, h] of Object.entries(c.hashBy)) assertLabSafe(h, `used ${c.cell} on ${k}`);
  }
});

test('used cells: the window is the 7 days to toMs; with no mark on any episode they are marked here, on copies', () => {
  const s1 = TO - 30 * HOUR;
  const eps = [
    { id: 1, ts: s1, devKey: 'm5', sess: 'a', host: 'github-pages', app: 'orbiflow', sig: '3333', print: 'jets', chart: 'disc', act: 'drag', frames: 100, url: 'k=3333&print=jets&chart=disc' },
    { id: 2, ts: s1 + 59_999, devKey: 'm5', sess: 'a', host: 'github-pages', app: 'orbiflow', sig: '3333', print: 'jets', chart: 'disc', act: 'ambient', frames: 5000, url: 'k=3333&print=jets&chart=disc&z=2' },
    { id: 3, ts: s1 + 59_999, devKey: 'm5', sess: 'b', host: 'github-pages', app: 'orbiflow', sig: '4*2', print: 'jets', chart: 'plane', act: 'ambient', frames: 9000, url: 'k=4*2&print=jets&chart=plane' },
  ];
  const { cells, out } = C.usedCells({ episodes: eps, config: BASE, toMs: TO });
  assert.equal(out.unattended, 1, 'a session with no hand on it');
  const boundary = C.usedCells({ episodes: [eps[0], { ...eps[1], ts: s1 + 60_000 }], config: BASE, toMs: TO });
  assert.equal(boundary.out.unattended, 1, 'a full minute after the last interaction is unattended');
  assert.equal(boundary.cells[0].frames, 100);
  assert.deepEqual(cells.map((c) => c.cell), ['hyperbolic · jets · disc · play@4']);
  assert.equal(cells[0].frames, 5100);
  assert.equal(cells[0].hash, 'k=3333&print=jets&chart=disc&z=2&rate=4&play=1', 'the longest attended episode\'s address');
  assert.ok(eps.every((e) => !('attended' in e)), 'the caller\'s episodes are not changed');
  assert.equal(C.usedCells({ episodes: eps, config: BASE, toMs: s1 - 1 }).out.outside, 3);
  assert.equal(C.usedCells({ episodes: eps, config: BASE, toMs: s1 + 8 * DAYMS }).out.outside, 3, 'older than the 7 days');
});

// ------------------------------------------------------------------------------------------------ each target's share
function playFixture(t) {
  const { notes, episodes } = namedFixture();
  const cfg = config(t);
  const play = C.playCells({ episodes: [...episodes, ...usedFixture()], notes, config: cfg, date: DAY });
  return { play, cfg };
}

test('playCells: named and used beside each other, the window ending with his day', (t) => {
  const { play } = playFixture(t);
  assert.equal(play.date, DAY);
  assert.deepEqual(play.window, { fromMs: TO - 7 * DAYMS, toMs: TO, days: 7 });
  assert.deepEqual(play.rules, { fast: 4, top: 3, days: 7 });
  assert.equal(play.named.length, 5);
  assert.equal(play.left.length, 2);
  assert.ok(play.used.length >= 5);
  assert.ok(play.usedOut.stranger >= 1);
  assert.ok(Number.isFinite(play.usedFrames) && play.usedViews >= 5);
});

test('playCellsFor: the M5 at most 6, named first then (a); a phone at most 3 of its own; the mini everything; the iPad none', (t) => {
  const { play, cfg } = playFixture(t);
  const m5 = C.playCellsFor(play, 'm5', { config: cfg });
  assert.equal(m5.length, cfg.lab.m5.cells);
  assert.deepEqual(m5.map((x) => x.id), ['n1', 'n2', 'n3', 'n4', 'n5', 'u1']);
  assert.deepEqual(m5.slice(0, 2).map((x) => x.from), ['m5', 'm5'], 'his notes on the M5 first');
  assert.equal(m5[2].hash, KEPT_1515, 'then the fast ones, newest first: the 15:15 view');
  assert.equal(m5[2].rate, 5.28);
  assert.equal(m5[2].pace, 4);
  assert.equal(m5[2].screen, null, 'the M5 runs at its own size');
  assert.ok(!m5.some((x) => x.source === 'used' && x.cell === 'flat · jets · plane · play@4'), 'a used view a note already holds is left out');
  assert.equal(m5[5].cell, 'hyperbolic · jets · disc · play@4', 'then the used views by the M5\'s own frames');
  assert.equal(m5[5].from, 'm5', 'on its own address');
  assert.equal(m5[5].sig, '3333');
  assert.deepEqual(C.playCellsFor(play, 'm5', { config: cfg, n: 3 }).map((x) => x.id), ['n1', 'n2', 'n3'], 'the smoke run');

  const p9 = C.playCellsFor(play, 'pixel9', { config: cfg });
  // its note at ×1 first, then its own most used view (the same view at ×4, from its own address)
  assert.deepEqual(p9.map((x) => [x.id, x.cell, x.from]), [
    ['n1', 'flat · chain · plane · play@1', 'pixel9'],
    ['u1', 'flat · chain · plane · play@4', 'pixel9'],
  ]);
  assert.equal(p9[1].hash, 'k=2222&print=chain&chart=plane&v=3_4_0&rate=4&play=1');
  const p10 = C.playCellsFor(play, 'pixel10', { config: cfg });
  assert.deepEqual(p10.map((x) => x.cell), ['spherical · chain · globe · play@4']);
  assert.ok(p10.length <= 3);
  assert.deepEqual(C.playCellsFor(play, 'ipad', { config: cfg }), [], 'no iPad lab');
  assert.deepEqual(C.playCellsFor(play, 'nowhere', { config: cfg }), []);
  assert.deepEqual(C.playCellsFor(null, 'm5'), []);

  const mini = C.playCellsFor(play, 'mini', { config: cfg });
  assert.equal(mini.length, play.named.length + play.used.length, 'every (a) and (b) cell');
  assert.deepEqual(mini.filter((x) => x.source === 'used').map((x) => x.cell), [...play.used].sort((a, b) => a.rank - b.rank).map((c) => c.cell), 'the used in rank order');
  const m1515 = mini.find((x) => x.hash === KEPT_1515);
  assert.equal(m1515.screen, 'ipad-chrome', 'replayed on the mini at the iPad\'s size (play4x.mjs --device ipad-chrome)');
  assert.match(m1515.screenNote, /Chromium/);
  assert.equal(mini.find((x) => x.cell === 'hyperbolic · chain · uhp · play@4').screen, null);
  for (const target of ['m5', 'pixel9', 'pixel10', 'mini']) {
    const list = C.playCellsFor(play, target, { config: cfg });
    assert.equal(new Set(list.map((x) => x.hash)).size, list.length, `${target}: no address twice`);
    for (const x of list) assertLabSafe(x.hash, `${target} ${x.id}`);
  }
});

test('playCellsFor: a device\'s own address of a used view names its own signature of the class', () => {
  const used = [{
    source: 'used', cell: 'flat · jets · plane · play@4', cls: 'flat', sig: '4*2', print: 'jets', chart: 'plane', rate: 4, pace: 4,
    hash: 'k=4*2&print=jets&chart=plane&v=1&rate=4&play=1',
    hashBy: { m5: 'k=4*2&print=jets&chart=plane&v=1&rate=4&play=1', pixel9: 'k=632&print=jets&chart=plane&v=2&rate=4&play=1' },
    sigBy: { m5: '4*2', pixel9: '632' }, devKey: 'm5', framesBy: { m5: 900, pixel9: 100 }, rank: 1, screen: 'laptop', screenNote: null, why: 'synthetic',
  }];
  const [p9] = C.playCellsFor({ named: [], used }, 'pixel9');
  assert.equal(p9.hash, used[0].hashBy.pixel9);
  assert.equal(p9.sig, '632');
  assert.equal(p9.view, '632 · jets · plane');
  assert.equal(p9.from, 'pixel9');
  assert.equal(p9.screen, null, 'a phone runs at its own size');
  const [mini] = C.playCellsFor({ named: [], used }, 'mini');
  assert.equal(mini.hash, used[0].hash);
  assert.equal(mini.sig, '4*2');
  assert.equal(mini.view, '4*2 · jets · plane');
  assert.equal(mini.from, 'm5');
  assert.equal(mini.screen, 'laptop');
  assert.deepEqual(C.playCellsFor({ named: [], used }, 'pixel10'), [], 'a view the Pixel 10 never used is not its own');
});

test('playOf: the day\'s play, else the day before\'s, else the standing one', (t) => {
  const cfg = config(t);
  const write = (rel, j) => { const p = join(cfg.dataDir, ...rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, JSON.stringify(j)); };
  const given = { named: [], used: [{ hash: 'k=1&rate=4&play=1' }] };
  assert.equal(C.playOf({ play: given, config: cfg, date: DAY }), given);
  assert.equal(C.playOf({ config: cfg, date: DAY }), null);
  write(['cells.json'], { date: '2026-12-09', cells: [], play: { named: [{ hash: 'root' }], used: [] } });
  assert.equal(C.playOf({ config: cfg, date: DAY }).named[0].hash, 'root');
  assert.equal(C.playOf({ config: cfg, date: '2026-12-08' }), null, 'a standing list newer than the day is not that day\'s');
  write(['days', '2026-12-10', 'cells.json'], { date: '2026-12-10', cells: [], play: { named: [{ hash: 'yesterday' }], used: [] } });
  assert.equal(C.playOf({ config: cfg, date: DAY }).named[0].hash, 'yesterday');
  write(['days', DAY, 'cells.json'], { date: DAY, cells: [] });
  assert.equal(C.playOf({ config: cfg, date: DAY }).named[0].hash, 'yesterday', 'a day file without play');
  write(['days', DAY, 'cells.json'], { date: DAY, cells: [], play: { named: [{ hash: 'today' }], used: [] } });
  assert.equal(C.playOf({ config: cfg, date: DAY }).named[0].hash, 'today');
});

// ------------------------------------------------------------------------------------------------ the rotation's input
const catalogueKind = (k) => (k === 'S' ? 'S' : k === 'E_wallpaper' ? 'wallpaper' : k === 'E_frieze' ? 'frieze' : k === 'E_rosette' ? 'rosette' : /^H_/.test(k) ? 'H' : null);

test('rotationInput reads the charts from the page\'s own modules and the surfaces from its catalogue', async () => {
  const [ch, sph, euc] = await Promise.all(['src/chart.js', 'src/sphere-chart.js', 'src/euclid-chart.js'].map((f) => import(new URL(f, REPO).href)));
  const r = await C.rotationInput();
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.charts, {
    H: ch.CHARTS, S: sph.SPHERE_CHARTS, wallpaper: euc.EUCLID_WALLPAPER_CHARTS, frieze: euc.EUCLID_FRIEZE_CHARTS, rosette: euc.EUCLID_ROSETTE_CHARTS,
  });
  const cat = JSON.parse(readFileSync(new URL('data/famous-orbifolds.json', REPO), 'utf8'));
  const want = {};
  for (const e of cat.entries) { const k = catalogueKind(e.kind); if (k) (want[k] ??= []).push(e.id); }
  assert.deepEqual(Object.fromEntries(Object.entries(r.surfaces).map(([k, v]) => [k, v.map((x) => x.id)])), want);
  const covered = Object.keys(r.charts).filter((k) => want[k]?.length);
  assert.deepEqual(r.kinds.map((k) => k.kind), covered);
  assert.equal(r.chartCount, covered.reduce((s, k) => s + r.charts[k].length, 0));
  const bad = cat.entries.filter((e) => !catalogueKind(e.kind));
  if (bad.length) assert.match(Object.values(r.without).join(' | '), new RegExp(`${bad.length} in the catalogue, and no chart`));
  for (const k of Object.keys(r.charts)) if (!want[k]) assert.equal(r.without[k], 'charts, and no entry in the catalogue');
  for (const list of Object.values(r.surfaces)) for (const s of list) assert.ok(s.ascii && !/[∞×•∗]/.test(s.ascii), `${s.id}: an address token`);
});

test('rotationInput holds no list of its own: a fake repository gives exactly its own lists, and a broken one is named', async (t) => {
  const dir = scratch(t);
  const put = (rel, text) => { const p = join(dir, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
  put('package.json', '{"type":"module"}');
  put('src/chart.js', "export const CHARTS = ['h-one', 'h-two'];\n");
  put('src/sphere-chart.js', "export const SPHERE_CHARTS = ['s-one'];\n");
  put('src/euclid-chart.js', "export const EUCLID_WALLPAPER_CHARTS = ['w-one', 'w-two', 'w-three', 'w-four'];\nexport const EUCLID_FRIEZE_CHARTS = ['f-one'];\nexport const EUCLID_ROSETTE_CHARTS = ['r-one', 'r-one'];\n");
  put('data/famous-orbifolds.json', JSON.stringify({ version: 1, entries: [
    { id: 'a', sig: '2∞∞', ascii: '2ii', kind: 'H_cusped' }, { id: 'b', sig: '*235', kind: 'S' }, { id: 'c', sig: 'x', kind: 'E_wallpaper' },
    { id: 'd', sig: '∞∞', kind: 'E_frieze' }, { id: 'e', sig: '*5•', kind: 'E_rosette' }, { id: 'f', sig: '?', kind: 'bad' }, { id: 'g', sig: '3333', kind: 'H_compact' },
  ] }));
  const r = await C.rotationInput({ root: dir });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.charts, { H: ['h-one', 'h-two'], S: ['s-one'], wallpaper: ['w-one', 'w-two', 'w-three', 'w-four'], frieze: ['f-one'], rosette: ['r-one'] });
  assert.deepEqual(Object.fromEntries(Object.entries(r.surfaces).map(([k, v]) => [k, v.map((x) => x.id)])), { H: ['a', 'g'], S: ['b'], wallpaper: ['c'], frieze: ['d'], rosette: ['e'] });
  assert.equal(r.surfaces.H[0].ascii, '2ii');
  assert.equal(r.surfaces.frieze[0].ascii, 'ii', 'no ascii: the signature as an address writes it');
  assert.equal(r.chartCount, 2 + 1 + 4 + 1 + 1);
  assert.deepEqual(r.without, { bad: '1 in the catalogue, and no chart' });
  // a list that is not one, and a module that is missing: named, and their kinds left out
  const dir2 = scratch(t);
  for (const f of ['package.json', 'src/chart.js', 'data/famous-orbifolds.json']) { mkdirSync(dirname(join(dir2, f)), { recursive: true }); writeFileSync(join(dir2, f), readFileSync(join(dir, f))); }
  writeFileSync(join(dir2, 'src', 'sphere-chart.js'), "export const SPHERE_CHARTS = 'globe';\n");
  const b = await C.rotationInput({ root: dir2 });
  assert.deepEqual(Object.keys(b.charts), ['H']);
  assert.equal(b.errors.length, 4);
  assert.ok(b.errors.some((e) => e.startsWith('src/sphere-chart.js SPHERE_CHARTS: SPHERE_CHARTS is not a list of chart names')));
  assert.equal(b.errors.filter((e) => e.startsWith('src/euclid-chart.js')).length, 3);
  assert.deepEqual(b.kinds.map((k) => k.kind), ['H']);
  const none = await C.rotationInput({ root: scratch(t) });
  assert.equal(none.errors.length, 6, 'five lists and the catalogue');
  assert.equal(none.chartCount, 0);
});

test('the rotation section names no chart: the page\'s own chart names appear nowhere in its code', async () => {
  const [ch, sph, euc] = await Promise.all(['src/chart.js', 'src/sphere-chart.js', 'src/euclid-chart.js'].map((f) => import(new URL(f, REPO).href)));
  const names = new Set([...ch.CHARTS, ...sph.SPHERE_CHARTS, ...euc.EUCLID_WALLPAPER_CHARTS, ...euc.EUCLID_FRIEZE_CHARTS, ...euc.EUCLID_ROSETTE_CHARTS]);
  const src = readFileSync(join(ROOT, 'lib', 'lab', 'cells.mjs'), 'utf8');
  const at = src.indexOf("// The rotation's input");
  assert.ok(at > 0, 'the section is there');
  const code = src.slice(at).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  for (const n of names) assert.ok(!new RegExp(`['"\`]${n}['"\`]`).test(code), `no '${n}'`);
});

test('surfacesForNight: one entry of each kind a night, each entry once over as many nights as the kind has', () => {
  const surfaces = { A: ['a0', 'a1', 'a2'], B: ['b0', 'b1'], E: [] };
  const n0 = C.nightNumber('2026-12-11');
  assert.equal(n0, Math.round(Date.UTC(2026, 11, 11) / DAYMS));
  assert.equal(C.nightNumber(n0), n0);
  assert.equal(C.nightNumber('11 Dec'), null);
  const seen = { A: new Set(), B: new Set() };
  for (let i = 0; i < 6; i++) {
    const s = C.surfacesForNight({ surfaces }, n0 + i);
    assert.deepEqual(Object.keys(s), ['A', 'B'], 'a kind with no entry gives none');
    if (i < 3) seen.A.add(s.A);
    if (i < 2) seen.B.add(s.B);
  }
  assert.equal(seen.A.size, 3);
  assert.equal(seen.B.size, 2);
  assert.deepEqual(C.surfacesForNight(surfaces, '2026-12-12'), C.surfacesForNight({ surfaces }, n0 + 1), 'the map itself, or rotationInput\'s answer');
  assert.deepEqual(C.surfacesForNight(surfaces, 'not a night'), {});
});
