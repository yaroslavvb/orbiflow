// lib/notes.mjs: reading the day's check-ins, which notes are about the page, the rules that classify his words, and the
// join to the telemetry. Synthetic only: fixtures/notes-sample.json is an invented day, and every note here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zonedMs } from '../lib/day.mjs';
import {
  cleanNote, checkinMs, readNotes, spawnFromFixture, isPageNote, classify, sigHint, deviceHintsOf, joinNotes, NOTE_NAME,
  joinNotesFull, ruleCaughtJerk, jerkBaselines, visualBaselines, VISUAL_FAMILIES, namesPage, opensForPage, telemetryBlock,
} from '../lib/notes.mjs';
import { isForPage } from '../../lib/notes-telemetry.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8')); // public config only, never ~/.config
const fx = JSON.parse(readFileSync(join(ROOT, 'fixtures/notes-sample.json'), 'utf8'));
const TZ = config.day.tz;
const MIN = 60_000;

// a note at a wall time of 2026-12-10 (or another date)
const T = (hh, mm, ss = 0, date = '2026-12-10') => zonedMs(date, hh, mm, TZ) + ss * 1000;
const note = (text, ts = T(12, 0), extra = {}) => ({ id: `n-test-${ts}`, ts, pt: '', text, ...extra });
let seq = 0;
// a slim episode ending at `ts` (SlimEpisode in CONTRACT.md, the fields the join reads), one he was there for unless
// `attended: false` says otherwise; `fidGrade` is the top bar's grade when it flushed
const ep = (devKey, ts, o = {}) => {
  const e = {
    id: o.id ?? `ep-${++seq}`, ts, dur: 60_000, devKey, dev: `${devKey} · Chrome 158`, devId: `dev_test_${devKey}`, build: 'b-test',
    sig: '3333', print: 'jets', chart: 'disc', mode: 'flat', act: '', acts: [], frames: 3600, skips: 0, counted: 0, pops: 0,
    popKinds: {}, fid: 'sharp', fidGrade: 'sharp', ghostGrade: 'none', anom: [], reason: 'burst', focused: true, hidden: false,
    sleep: false, sess: `s-${devKey}`, attended: true, ...o,
  };
  if (!('view' in o)) e.view = [e.sig, e.print, e.chart].filter(Boolean).join(' · ');
  return e;
};

// Invented baselines, so the verdicts here do not hang on how many episodes a test makes. VIS has the shape of
// visualBaselines(): per device, how often each family fires in a 7-minute window, and how often the bar reads soft.
const fam = (p75, share, n = 100) => ({ n, p50: 0, p75, share });
const VIS = {
  m5: {
    windows: 100, windowMin: 7, bar: { n: 100, share: 0.25 },
    families: { blur: fam(0, 0.2), ghost: fam(2, 0.5), pops: fam(3, 0.6), switch: fam(2, 0.55), stop: fam(0, 0.25), flicker: fam(0, 0.1),
      blank: fam(0, 0.05), seam: fam(0, 0.02), any: fam(6, 0.9), grade: fam(1, 0.4) },
  },
  ipad: { windows: 100, windowMin: 7, bar: { n: 100, share: 0.3 }, families: { blur: fam(1, 0.34), ghost: fam(4, 0.57), grade: fam(1, 0.45) } },
};
// caughtJerk here is ruleCaughtJerk (DESIGN-v2 §8) with no baselines (a bar of 10 per 1000) unless a test gives some,
// so these tests read the same whether lib/baselines.mjs is there or not
const OPTS = { caughtJerk: ruleCaughtJerk, baselines: {}, visualBaselines: VIS };
const join1 = (text, eps, ts = T(12, 0), cfg = config, opts = {}) => {
  const out = joinNotes([note(text, ts)], eps, cfg, { ...OPTS, ...opts });
  assert.equal(out.length, 1, `expected one joined note for: ${text}`);
  return out[0];
};
const YES = () => ({ caught: 'yes', why: 'stub' });

// ------------------------------------------------------------------------------------------------------------------
// cleanNote, checkinMs

test('cleanNote keeps the first reading of [a|b], drops ∅ and folds spaces', () => {
  assert.equal(cleanNote('[Finchel|Fenchel] Nielsen'), 'Finchel Nielsen');
  assert.equal(cleanNote('[∅|it] stutters'), 'stutters');
  assert.equal(cleanNote('it [stutters|stutter|∅] here'), 'it stutters here');
  assert.equal(cleanNote('a ∅ b'), 'a b');
  assert.equal(cleanNote('[[a|b] x|c] y'), 'a x y');
  assert.equal(cleanNote('  a   b \n c '), 'a b c');
  assert.equal(cleanNote('[note] stays'), '[note] stays');
  assert.equal(cleanNote(null), '');
});

test('checkinMs reads his wall clock in his zone, and honours an explicit offset', () => {
  assert.equal(checkinMs('2026-12-10T12:10:00', config), Date.parse('2026-12-10T20:10:00Z')); // PST
  assert.equal(checkinMs('2026-07-04T09:00:00', config), Date.parse('2026-07-04T16:00:00Z')); // PDT
  assert.equal(checkinMs('2026-12-10 12:10', config), Date.parse('2026-12-10T20:10:00Z'));
  assert.equal(checkinMs('2026-12-10T12:10:00.250', config), Date.parse('2026-12-10T20:10:00.250Z'));
  assert.equal(checkinMs('2026-12-10T12:10:00Z', config), Date.parse('2026-12-10T12:10:00Z'));
  assert.equal(checkinMs('2026-12-10T12:10:00-05:00', config), Date.parse('2026-12-10T17:10:00Z'));
  assert.ok(Number.isNaN(checkinMs('yesterday', config)));
});

// ------------------------------------------------------------------------------------------------------------------
// readNotes

test('readNotes asks recent_checkins for the date and the next one and keeps his day, 03:00 to 03:00', async () => {
  const calls = [];
  const answer = spawnFromFixture(fx.checkins);
  const spawnImpl = (cmd, args, opts) => { calls.push({ cmd, args, opts }); return answer(cmd, args, opts); };
  const notes = await readNotes({ date: fx.date, config, spawnImpl });
  assert.deepEqual(calls.map((c) => c.args), [
    ['--date', '2026-12-10', '--json', '--max-bytes', '0'],
    ['--date', '2026-12-11', '--json', '--max-bytes', '0'],
  ]);
  assert.ok(calls[0].cmd.endsWith('/git0/flush-util/recent_checkins') && !calls[0].cmd.startsWith('~'), calls[0].cmd);
  assert.deepEqual(notes.map((n) => n.id), fx.expect.readIds);
  // 02:40 on the date is the day before; 00:40 and 02:55 on the next date are still this day; 03:20 is the next day
  assert.ok(!notes.some((n) => n.pt === '2026-12-10 02:40'));
  assert.ok(notes.some((n) => n.pt === '2026-12-11 00:40') && notes.some((n) => n.pt === '2026-12-11 02:55'));
  assert.ok(!notes.some((n) => n.pt === '2026-12-11 03:20'));
  for (let i = 1; i < notes.length; i++) assert.ok(notes[i - 1].ts <= notes[i].ts, 'sorted by time');
  const n4 = notes.find((n) => n.id === 'n-1210-121000');
  assert.equal(n4.ts, Date.parse('2026-12-10T20:10:00Z'));
  assert.equal(n4.pt, '2026-12-10 12:10');
  assert.equal(n4.text, 'Finchel Nielsen on the iPad: two three infinity with the chain print in the disc stutters when I scroll.');
  assert.ok(n4.raw.startsWith('[Finchel|Fenchel|∅]'));
  assert.equal(n4.clip, 'recording-20261210-121000');
  assert.deepEqual(Object.keys(n4).slice(0, 4), ['id', 'ts', 'pt', 'text']);
  assert.equal(notes.headers.length, 2);
  assert.deepEqual(notes.warnings, []);
  assert.ok(!Object.keys(notes).includes('warnings'), 'warnings is not enumerable');
});

test('readNotes: the date failing throws, the next date failing is a warning', async () => {
  const rows = fx.checkins['2026-12-10'];
  const ok = (r) => ({ status: 0, stdout: r.map((x) => JSON.stringify(x)).join('\n'), stderr: '' });
  await assert.rejects(readNotes({ date: '2026-12-10', config, spawnImpl: () => ({ status: 3, stdout: '', stderr: 'unread here' }) }),
    /notes not read: .*exit 3 \(unread here\)/);
  await assert.rejects(readNotes({ date: '2026-12-10', config, spawnImpl: () => ({ status: null, stdout: '', stderr: '', error: new Error('spawn ENOENT') }) }),
    /notes not read: .*ENOENT/);
  const half = await readNotes({ date: '2026-12-10', config,
    spawnImpl: (cmd, args) => (args[1] === '2026-12-10' ? ok(rows) : { status: 3, stdout: '', stderr: 'before the folder begins' }) });
  assert.equal(half.length, 12);
  assert.equal(half.warnings.length, 1);
  assert.match(half.warnings[0], /--date 2026-12-11 .*exit 3/);
  await assert.rejects(readNotes({ date: '12/10/2026', config, spawnImpl: () => ok([]) }), /YYYY-MM-DD/);
});

test('readNotes takes a promise (a promisified execFile, which rejects on a non-zero exit) or a ChildProcess', async () => {
  const rows = fx.checkins['2026-12-10'];
  const text = rows.map((x) => JSON.stringify(x)).join('\n');
  const viaPromise = await readNotes({ date: '2026-12-10', config, spawnImpl: async (cmd, args) => ({ stdout: args[1] === '2026-12-10' ? text : '', stderr: '' }) });
  assert.equal(viaPromise.length, 12);
  const rejecting = async () => { const e = new Error('Command failed'); e.code = 2; e.stdout = ''; e.stderr = 'usage'; throw e; };
  await assert.rejects(readNotes({ date: '2026-12-10', config, spawnImpl: rejecting }), /exit 2 \(usage\)/);
  const child = (cmd, args) => {
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    setImmediate(() => {
      if (args[1] === '2026-12-10') { p.stdout.emit('data', text.slice(0, 50)); p.stdout.emit('data', text.slice(50)); }
      p.emit('close', 0);
    });
    return p;
  };
  const viaChild = await readNotes({ date: '2026-12-10', config, spawnImpl: child });
  assert.deepEqual(viaChild.map((n) => n.id), viaPromise.map((n) => n.id));
});

test('readNotes drops empty and broken lines, keeps one note per clip and gives same-second clips their own ids', async () => {
  const lines = [
    '# a comment line',
    '{"ts": "2026-12-10T10:00:00", "stem": "recording-a", "text": "[∅|∅]"}',
    '{not json',
    '{"ts": "2026-12-10T10:00:00", "stem": "recording-b", "text": "first"}',
    '{"ts": "2026-12-10T10:00:00", "stem": "recording-c", "text": "second"}',
    '{"ts": "2026-12-10T10:00:00", "clip": "recording-d", "text": "third"}',
    '{"stem": "recording-e", "text": "no time"}',
  ].join('\n');
  // both dates answer the same clips: one note per clip
  const spawnImpl = () => ({ status: 0, stdout: lines, stderr: '' });
  const notes = await readNotes({ date: '2026-12-10', config, spawnImpl });
  assert.deepEqual(notes.map((n) => [n.id, n.text, n.clip]), [
    ['n-1210-100000', 'first', 'recording-b'],
    ['n-1210-100000b', 'second', 'recording-c'],
    ['n-1210-100000c', 'third', 'recording-d'],
  ]);
});

test('spawnFromFixture answers a date it holds, and a date it does not hold with no clips', () => {
  const s = spawnFromFixture({ '2026-12-10': [{ ts: '2026-12-10T10:00:00', text: 'x' }] });
  assert.deepEqual(s('rc', ['--date', '2026-12-10']), { status: 0, stdout: '{"ts":"2026-12-10T10:00:00","text":"x"}\n', stderr: '' });
  assert.deepEqual(s('rc', ['--date', '2026-12-12']), { status: 0, stdout: '', stderr: '' });
});

// ------------------------------------------------------------------------------------------------------------------
// isPageNote

test('NOTE_NAME knows the dictated spellings of the page and of OrbiFlow', () => {
  for (const s of ['Fenchel Nielsen', 'feedback for Finchel Nielsen', 'Fenchil', 'Penchell Nielsen', 'the Nielson page', 'OrbiFlow',
    'orbi flow', 'Orbit flow', 'orbi-flow']) assert.ok(NOTE_NAME.test(s), s);
  for (const s of ['Remember the dentist on Friday', 'the orbit of a point', 'a fresh flow of ideas']) assert.ok(!NOTE_NAME.test(s), s);
});

// orbiflow's AGENTS.md: his notes for the page open "requests for Orbiflow", and speech recognition also writes OrbiFlow,
// OrbiFold and Orbifold; an orbifold is also the mathematics, so that word names the page only in the opening.
test('a note that opens "requests for OrbiFold" or "feedback for Orbifold" is about the page with no episode at all', () => {
  const t = T(12, 0);
  for (const s of ['Requests for OrbiFold. The slider jumps.', 'Feedback for Orbifold, the rim looks soft.', 'Oh, another request for orbifold: the menu.',
    'Requests for Orbiflow. The slider jumps.', 'Zorbi flow, the chart flips.', 'The OrbiFold page jumps when I let go.', '[Requests|Request] for [Orbifold|Orbit fold] here']) {
    assert.ok(namesPage(s), s);
    assert.ok(isPageNote(note(s, t), [], config), s);
  }
  // the word alone, or past the opening, is the mathematics: only with an episode of his then (the vocabulary)
  for (const s of ['the orbifold 2223 has four cone points', 'Remember to read about the Orbifold notation', 'I keep thinking about this today and tomorrow and next week, the feedback on the orbifold talk was good']) {
    assert.ok(!namesPage(s), s);
    assert.ok(!isPageNote(note(s, t), [], config), s);
  }
  // the same rule as orbiflow's own reader of his notes
  const sentences = ['Requests for OrbiFold. The slider jumps.', 'Feedback for Orbifold, the rim looks soft.', 'the orbifold 2223 has four cone points',
    'Feedback on Nelson: the twist', 'Requests for Orbiflow.', 'or be flow, the menu', 'nothing about the page'];
  for (const s of sentences) assert.equal(opensForPage(s), isForPage(s), s);
});

test('isPageNote: the name alone, or the vocabulary while one of his devices had the page open', () => {
  const t = T(12, 0);
  const vocab = note('The ripples shimmer when I scroll', t);
  assert.equal(isPageNote(note('Finchel Nielsen, a quick thought', t), [], config), true);
  assert.equal(isPageNote(note('OrbiFlow needs a new icon', t), [], config), true);
  assert.equal(isPageNote(vocab, [], config), false);
  assert.equal(isPageNote(vocab, [ep('pixel10', t - 2 * MIN)], config), true);
  assert.equal(isPageNote(vocab, [ep('other', t - 2 * MIN)], config), false, 'a stranger on the page does not count');
  assert.equal(isPageNote(vocab, [ep('m5', t - 6 * MIN - 1000, { dur: 30_000 })], config), false, 'ended before the window');
  assert.equal(isPageNote(note('Remember the dentist', t), [ep('m5', t)], config), false);
  assert.equal(isPageNote(note('the page looks off', t, { raw: '[the page|Fenchel] looks off' }), [], config), true, 'a name in a second engine');
  const withSafari = { ...config, notes: { ...config.notes, hisDev: ['^macOS .* Safari'] } };
  assert.equal(isPageNote(vocab, [ep('other', t, { dev: 'macOS 26 · Safari 26 · M5 Max' })], withSafari), true, 'notes.hisDev');
});

// ------------------------------------------------------------------------------------------------------------------
// classify

test('classify reads an orbifold as dictated, a print and a chart into viewHint', () => {
  assert.equal(classify('now on star two two infinity').viewHint, '∗22∞');
  assert.equal(classify('four star two right now').viewHint, '4∗2');
  assert.equal(classify('three three three three').viewHint, '3333');
  assert.equal(classify('the Voronoi chainmail of four four two in the half plane').viewHint, '442 · chain · uhp');
  assert.equal(classify('the ripples in the client disk').viewHint, 'waves · klein');
  assert.equal(classify('star 238C in the Poincaré disk').viewHint, '∗238c · disc');
  assert.equal(classify('two to infinity on the surface view').viewHint, '22∞ · 3D');
  assert.equal(classify('the jets on the globe').viewHint, 'jets · globe');
  for (const [s, print] of [['the geodesics', 'geodesics'], ['the clocks print', 'clocks'], ['kagome', 'kagome'], ['the weave', 'weave'],
    ['pebbles', 'pebbles'], ['the commas', 'commas']]) assert.equal(classify(s).viewParts.print, print, s);
  for (const [s, sig] of [['OOF', 'oof'], ['the star dot', '∗•'], ['Star 2.3 Infinity', '∗23∞'], ['two, three, infinity', '23∞'],
    ['star X', '∗×'], ['star star', '∗∗'], ['double O', 'oo']]) assert.equal(sigHint(s), sig, s);
  for (const s of ['version 120', 'it drops to like 37 fps', 'since 2026', 'on the Pixel 10', 'at 60 Hz', 'two fingers', 'star']) {
    assert.equal(sigHint(s), null, s);
  }
});

test('classify: the category his words name', () => {
  const cases = [
    ['Fenchel Nielsen, the jets stutter when I drag', 'jerk'],
    ['the frame rate drops when I scroll', 'jerk'],
    ['it keeps skipping on the iPad', 'jerk'],
    ['it feels sluggish today', 'jerk'],
    ['the commas look blurry when I zoom in', 'visual'],
    ['I see ghosts of the lines behind the motion', 'visual'],
    ['it pops when I stop scrolling', 'visual'],
    ['the kagome flickers near the rim', 'visual'],
    ['the slider is thin and hard to grab', 'ui'],
    ['a two-finger pinch zooms the wrong way', 'ui'],
    ['the coloring of star two three eight is wrong, the subgroup is not normal', 'math'],
    ['the cone points are not on the mirror lines, the symmetry is wrong', 'math'],
    ['the geodesics look wrong, they should come back symmetric after they hit the mirror', 'math'],
    ['I want a new print with spirals', 'feature'],
    ['please add a way to save the view as a picture', 'feature'],
    ['the clocks look really nice on the mini', 'other'],
    ['remember to buy coffee', 'other'],
  ];
  for (const [text, cat] of cases) assert.equal(classify(text).category, cat, text);
});

test('classify: negation, praise, retraction, the meter, and words that only look like symptoms', () => {
  assert.notEqual(classify('no skips at all, the motion is smooth').category, 'jerk');
  assert.notEqual(classify("it isn't blurry any more").category, 'visual');
  const retracted = classify('the pebbles look blurry. Never mind, it was the old version.');
  assert.equal(retracted.category, 'other');
  assert.ok(retracted.symptoms.includes('retracted'));
  const praise = classify('the jets look really sharp on the iPad');
  assert.equal(praise.category, 'other');
  assert.ok(praise.symptoms.includes('praise'));
  assert.equal(classify('it looks good, but the rim is blurry').category, 'visual', 'praise followed by but is not praise');
  const notSmooth = classify("the globe is jerky while it plays, it doesn't look smooth at all");
  assert.deepEqual(notSmooth.symptoms, ['jerk', 'not-smooth'], '"doesn\'t look smooth" is no praise');
  assert.ok(!classify("it's blurry but the bar says it's sharp").symptoms.includes('praise'), "the meter's words are not his praise");
  assert.ok(classify("no skips today, it looks smooth").symptoms.includes('praise'));
  const meterUi = classify('give the top bar with skips and pops a fixed width with some padding so it stays put');
  assert.equal(meterUi.category, 'ui');
  assert.ok(meterUi.symptoms.includes('meter-ui'));
  const falseAlarm = classify('the counter registers many skips, though I do not notice them');
  assert.equal(falseAlarm.category, 'other');
  assert.ok(falseAlarm.symptoms.includes('meter-false-alarm'));
  const missed = classify('I can see it skip, yet the counter has not registered a single one');
  assert.equal(missed.category, 'jerk');
  assert.ok(missed.symptoms.includes('missed-by-meter'));
  const some = classify('Some flashes are counted as pops, some are not counted, and it pops a lot.');
  assert.equal(some.category, 'visual');
  assert.ok(some.symptoms.includes('meter-missed-some') && !some.symptoms.includes('missed-by-meter'));
  assert.equal(classify('the freeze groups need a second picture').category, 'other', '"freeze groups" are frieze groups');
  assert.equal(classify('a menu pops up when I long press').category, 'ui', '"pops up" is not a pop');
  assert.deepEqual(classify('the kagome flickers').symptoms, ['flicker'], '"flickers" is not a flick');
  assert.deepEqual(classify('the very first scroll stutters').symptoms, ['cold-start', 'stutter']);
});

test('classify: "noisy" is a fault of the picture only with the picture\'s own words, else a design that shows too much', () => {
  // invented sentences, in the two ways he uses the word
  for (const t of ['the clocks have noisy edges near the rim', 'the rendering keeps changing and looks quite noisy', 'the picture gets noisy when I zoom out']) {
    const c = classify(t);
    assert.equal(c.category, 'visual', t);
    assert.ok(c.symptoms.includes('artifacts'), t);
  }
  for (const t of ["the legend under the slider is too noisy, show just one line", 'the tiles on the big surface look a little noisy, show fewer of them']) {
    const c = classify(t);
    assert.notEqual(c.category, 'visual', t);
    assert.ok(!c.symptoms.includes('artifacts'), t);
  }
});

test('classify: a request for a test names faults as what to look for, so it is a wish, unless he also says what he sees', () => {
  // invented sentences
  for (const t of [
    'Please build a nightly job that tests the latest version on each tablet and phone. Look for ghosts everywhere. Check that the jets never ghost or stutter at double speed.',
    'Set up automated tests which check for flicker and pops on all my devices overnight.',
  ]) {
    const c = classify(t);
    assert.equal(c.category, 'feature', t);
    assert.ok(c.symptoms.includes('asks-for-a-test'), t);
  }
  for (const t of [
    'Please build a nightly job that tests the latest version on each tablet and phone. Right now the clocks ghost a lot on the tablet.',
    'The nightly build is ghosting on the big pillow.',
    'Check the jets on the pillow, they are ghosting badly.',
  ]) {
    const c = classify(t);
    assert.equal(c.category, 'visual', t);
    assert.ok(!c.symptoms.includes('asks-for-a-test'), t);
  }
});

test('classify: meterMissedClaim when his words say the meter missed what he saw', () => {
  for (const s of [
    'I can see it skip, yet the counter has not registered a single one',
    'the pops are not being registered',
    "it's not reflected in the telemetry",
    'the ghosting is not detected',
    'these skips are not counted',
    "it jumps, and it doesn't show up in the pops",
    'Look at the rim, it is clearly soft. The bar reads sharp.',
    "it's blurry but the bar says it's sharp",
    'every flick stutters as it slows, and half the time the stutters are not detected',
  ]) assert.equal(classify(s).meterMissedClaim, true, s);
  for (const s of [
    'a slow swipe ought not to register as a tap', // an infinitive, about a gesture
    'the external monitor shows zero skips all morning', // what a screen showed, against nothing he saw
    'the counter registers many skips, though I do not notice them', // the other way round: a false alarm
    'the skips are registered correctly',
    'the button is not registering my taps', // nothing the meter shows
    'it stutters when I scroll',
  ]) assert.equal(classify(s).meterMissedClaim, false, s);
  assert.deepEqual(classify('the pops are not being registered').symptoms, ['pops', 'missed-by-meter']);
  assert.ok(classify('every flick stutters as it slows, and half the time the stutters are not detected').symptoms.includes('meter-missed-some'));
});

test('classify: a meter word after a short word ("in SM ghosts", dictation for "the") still says the meter missed it (review F3)', () => {
  // invented sentences, after the 12:04 note of Fri 11 Dec 2026 ("SM" was dictation for "the")
  for (const s of ['a seam at the edge flickers again, though nothing of that is showing in XY ghosts', 'the border pulses, and it never shows up in its ghosts']) {
    const c = classify(s);
    assert.equal(c.meterMissedClaim, true, s);
    assert.ok(c.symptoms.includes('missed-by-meter'), s);
  }
});

test('classify: asking for the meter to show skips and ghosts is about the meter (ui), and "looks for" asks for a test (review F4)', () => {
  // invented sentences
  const toggle = classify('I want a toggle that shows the ghost count and the skips');
  assert.equal(toggle.category, 'ui');
  assert.ok(toggle.symptoms.includes('meter-ui'));
  const nightly = classify('Add a nightly run that looks for ghosting at four times on every device.');
  assert.equal(nightly.category, 'feature');
  assert.ok(nightly.symptoms.includes('asks-for-a-test'));
  // ... and what he sees stays a complaint
  for (const s of ['I see skips when I press play at 4x, and the ghost count shows them', 'The skips show up in the ghosts and in the top line']) {
    assert.equal(classify(s).category, 'jerk', s);
  }
});

test('classify: the device he names', () => {
  assert.equal(classify('on my iPad it stutters').deviceHint, 'ipad');
  assert.equal(classify('on the laptop').deviceHint, 'm5');
  assert.equal(classify('with the trackpad').deviceHint, 'm5');
  assert.equal(classify('on the mini').deviceHint, 'mini');
  assert.equal(classify('on the Pixel ten').deviceHint, 'pixel10');
  const phone = classify('on my phone it skips');
  assert.equal(phone.deviceHint, 'pixel10');
  assert.deepEqual(phone.deviceHints, ['pixel10', 'pixel9']);
  assert.equal(phone.deviceSure, false);
  assert.deepEqual(deviceHintsOf('on the Pixel nine'), { keys: ['pixel9'], sure: true }, 'a named Pixel is that Pixel alone');
  assert.deepEqual(deviceHintsOf('on my computer'), { keys: ['m5', 'mini'], sure: false });
  assert.deepEqual(deviceHintsOf('on the iPad and on my computer'), { keys: ['ipad', 'm5', 'mini'], sure: true });
  const none = classify('it stutters');
  assert.equal(none.deviceHint, null);
  assert.equal(none.viewHint, null);
  assert.deepEqual(classify(undefined), {
    category: 'other', symptoms: [], deviceHint: null, viewHint: null, deviceHints: [], deviceSure: false, actHint: null,
    viewParts: { sig: null, print: null, chart: null }, meterMissedClaim: false,
  });
});

// ------------------------------------------------------------------------------------------------------------------
// joinNotes: which episodes, which device

test('joinNotes: an episode joins when [ts - dur, ts] overlaps [t - 6 min, t + 1 min]', () => {
  const t = T(12, 0);
  const caught = (eps) => join1('Fenchel Nielsen, it stutters on the laptop', eps, t, config, { caughtJerk: YES }).caught;
  assert.equal(caught([ep('m5', t - 6 * MIN)]), 'yes', 'ends at t - 6 min');
  assert.equal(caught([ep('m5', t - 6 * MIN - 1000)]), 'no-telemetry', 'ends a second before');
  assert.equal(caught([ep('m5', t + MIN + 60_000)]), 'yes', 'starts at t + 1 min');
  assert.equal(caught([ep('m5', t + MIN + 61_000)]), 'no-telemetry', 'starts a second after');
  assert.equal(caught([ep('m5', t + 3 * MIN, { dur: 5 * MIN })]), 'yes', 'covers t');
  assert.equal(caught([ep('m5', t - 5.5 * MIN, { dur: 150_000 })]), 'yes', 'started before the window, ended inside it');
});

test('joinNotes: a long episode counts by its last 10 minutes (notes.maxSpanMin), so a hidden day does not join every note', () => {
  const t = T(12, 0);
  const long = ep('m5', t + 30 * MIN, { dur: 2 * 3600_000 });
  const text = 'Fenchel Nielsen, it stutters on the laptop';
  assert.equal(join1(text, [long], t, config, { caughtJerk: YES }).caught, 'no-telemetry');
  const uncapped = { ...config, notes: { ...config.notes, maxSpanMin: 0 } };
  assert.equal(join1(text, [long], t, uncapped, { caughtJerk: YES }).caught, 'yes');
});

test('joinNotes: the device he named when it sent an episode, else the nearest he was there for; strangers never speak for him', () => {
  const t = T(12, 0);
  const ipad = ep('ipad', t - 5 * MIN);
  const m5 = ep('m5', t);
  assert.equal(join1('Fenchel Nielsen on the iPad it stutters', [ipad, m5], t).devKey, 'ipad');
  assert.equal(join1('Fenchel Nielsen, it stutters', [ipad, m5], t).devKey, 'm5', 'nearest');
  const mini = ep('mini', t - MIN);
  assert.equal(join1('Fenchel Nielsen, it stutters', [ep('m5', t - 5 * MIN), mini], t).devKey, 'mini');
  const hidden = ep('m5', t, { frames: 0, reason: 'hidden', hidden: true });
  assert.equal(join1('Fenchel Nielsen, it stutters', [hidden, ep('ipad', t - 4 * MIN)], t).devKey, 'ipad', 'a page drawing nothing is not one he was there for');
  const phone = join1('Fenchel Nielsen, my phone skips', [ep('pixel9', t - MIN), m5], t);
  assert.equal(phone.devKey, 'pixel9', '"my phone" allows the Pixel 9');
  const named = join1('Fenchel Nielsen on the Pixel ten it skips', [ep('pixel9', t - MIN), m5], t);
  assert.equal(named.devKey, 'pixel10');
  assert.equal(named.caught, 'no-telemetry');
  assert.equal(named.why, 'he named the Pixel 10; it sent nothing from 11:54 to 12:01 (the Pixel 9 sent 1 episode, the M5 sent 1 episode)');
  const stranger = join1('Fenchel Nielsen, it stutters', [ep('other', t, { counted: 30, skips: 30 })], t);
  assert.equal(stranger.caught, 'no-telemetry');
  assert.equal(stranger.why, 'no telemetry from your devices from 11:54 to 12:01 (1 episode from other devices)');
  assert.deepEqual(stranger.episodes, []);
});

test("joinNotes: only episodes he was there for (telemetry's attended) choose the device and speak for what he saw", () => {
  const t = T(12, 0);
  // the Pixel 9 left playing, nearer and busier, never takes a note from the iPad in his hand
  const playing = ep('pixel9', t, { attended: false, act: 'play', frames: 7200, counted: 40, skips: 40 });
  assert.equal(join1('Fenchel Nielsen, it stutters', [playing, ep('ipad', t - 4 * MIN, { act: 'drag' })], t).devKey, 'ipad');
  // a second window of the page drawing unfocused beside the one he used: its skips are not what he saw
  const seen = [];
  const spy = (eps, devKey, baselines) => { seen.push({ ids: eps.map((e) => e.id), devKey, baselines }); return { caught: 'no', why: 'spy' }; };
  const used = ep('m5', t, { id: 'm5-used', act: 'drag' });
  const beside = ep('m5', t - MIN, { id: 'm5-beside', act: 'drag', attended: false, focused: false, counted: 90, skips: 90 });
  const jb = { m5: { drag: { p50: 1, p75: 2, n: 50 } } };
  const n = join1('Fenchel Nielsen, it stutters on the laptop', [used, beside], t, config, { caughtJerk: spy, baselines: jb });
  assert.deepEqual(seen, [{ ids: ['m5-used'], devKey: 'm5', baselines: jb }]);
  assert.deepEqual([...n.episodes].sort(), ['m5-beside', 'm5-used'], 'every episode of the device joins the note');
  // with none he was there for, all of the device's episodes, saying so
  const alone = join1('Fenchel Nielsen, it stutters on the laptop', [beside], t);
  assert.equal(alone.caught, 'yes');
  assert.equal(alone.why, 'no episode he was there for on the M5 then, so on its 1 episode all the same: 90 skips in 3600 frames of drag (25 per 1000) in 3333 · jets · disc, over the usual 10');
});

test('joinNotes: episodes without `attended` are annotated by lib/telemetry.mjs (a hand action in the page session under a minute before, the page in front of him)', () => {
  const t = T(12, 0);
  const bare = (e) => { const { attended, ...rest } = e; return rest; };
  const hand = bare(ep('m5', t - MIN / 2, { id: 'hand', act: 'drag', sess: 's-1' }));
  const after = bare(ep('m5', t, { id: 'after', sess: 's-1', counted: 9, skips: 9 }));
  const unfocused = bare(ep('m5', t - MIN / 4, { id: 'unfocused', sess: 's-1', focused: false, counted: 50, skips: 50 }));
  const played = bare(ep('pixel9', t, { id: 'played', act: 'play', sess: 's-3', frames: 7200 }));
  const seen = [];
  const spy = (eps) => { seen.push(eps.map((e) => e.id).sort()); return { caught: 'partly', why: 'spy' }; };
  const n = join1('Fenchel Nielsen, it stutters', [hand, after, unfocused, played], t, config, { caughtJerk: spy });
  assert.equal(n.devKey, 'm5');
  assert.deepEqual(seen, [['after', 'hand']]);
  assert.equal(n.caught, 'partly');
  assert.equal(n.why, 'spy');
  assert.equal('attended' in hand, false, "the caller's episodes are not changed");
});

test('joinNotes: with no device named, the view he named picks between two devices in his hands', () => {
  const t = T(12, 0);
  const m5 = ep('m5', t, { sig: '442', print: 'pebbles', chart: 'plane' });
  const ipad = ep('ipad', t - 4 * MIN, { sig: '23∞', print: 'chain', chart: 'disc' });
  assert.equal(join1('Fenchel Nielsen, two three infinity stutters', [m5, ipad], t).devKey, 'ipad');
  assert.equal(join1('Fenchel Nielsen, it stutters', [m5, ipad], t).devKey, 'm5', 'else the nearest');
  const played = ep('pixel9', t, { sig: '23∞', print: 'chain', chart: 'disc', attended: false });
  assert.equal(join1('Fenchel Nielsen, two three infinity stutters', [m5, played], t).devKey, 'm5', 'showing the view does not make a device he was not there for his');
});

test('joinNotes: view, build and address from the episode that matches the view he named, then the nearest', () => {
  const t = T(12, 0);
  const near = ep('m5', t, { sig: '442', print: 'pebbles', chart: 'plane', build: 'b-near', url: 'k=442&print=pebbles' });
  const named = ep('m5', t - 4 * MIN, { sig: '*432', print: 'jets', chart: 'globe', build: 'b-named', url: 'k=*432&print=jets' });
  const n = join1('Fenchel Nielsen, star four three two stutters', [near, named], t);
  assert.equal(n.view, '*432 · jets · globe');
  assert.deepEqual(n.viewParts, { sig: '*432', print: 'jets', chart: 'globe' });
  assert.equal(n.url, 'k=*432&print=jets');
  assert.equal(n.build, 'b-named');
  assert.deepEqual([...n.episodes].sort(), [near.id, named.id].sort());
  const m = join1('Fenchel Nielsen, it stutters', [near, named], t);
  assert.equal(m.view, '442 · pebbles · plane');
  assert.equal(m.build, 'b-near');
  assert.deepEqual(m.hints, { device: null, view: null, act: null });
  const unseen = join1('Fenchel Nielsen on the iPad, star four three two stutters', [], t);
  assert.equal(unseen.view, '∗432', 'the view as he dictated it');
  assert.deepEqual(unseen.viewParts, { sig: '*432', print: null, chart: null }, 'the signature spelt as the telemetry spells it');
  assert.equal(unseen.url, null);
});

// ------------------------------------------------------------------------------------------------------------------
// joinNotes: caught

test("joinNotes: a jerk note is caught when a skip stands out against the device's usual rate (caughtJerk)", () => {
  const t = T(12, 10), at = T(12, 9);
  const jb = { m5: { drag: { p50: 8, p75: 20, n: 200 } } };
  const j = (o, text = 'Fenchel Nielsen, it stutters on the laptop', more = {}) => join1(text, [ep('m5', at, { act: 'drag', ...o })], t, config, { baselines: jb, ...more });
  const over = j({ counted: 90, skips: 90 });
  assert.equal(over.caught, 'yes');
  assert.equal(over.why, '90 skips in 3600 frames of drag (25 per 1000) in 3333 · jets · disc, over the usual 20');
  const usual = j({ counted: 36, skips: 36 });
  assert.equal(usual.caught, 'partly', 'the counter ticked at its usual rate');
  assert.equal(usual.why, '36 skips in 3600 frames (10 per 1000), not over the usual 20 for drag');
  const none = j({});
  assert.equal(none.caught, 'no');
  assert.equal(none.why, '0 skips in 3600 frames and no jerk anomaly; 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  const stall = j({ anom: ['view-switch-stall'] });
  assert.equal(stall.caught, 'yes');
  assert.equal(stall.why, 'a view-switch-stall in 3333 · jets · disc');
  assert.equal(j({ skips: 6, counted: 0, reason: 'tab' }).caught, 'no', 'only counted skips speak');
  // a jerk note that names blur too needs both
  const both = (o) => j({ counted: 90, skips: 90, ...o }, 'Fenchel Nielsen, it looks blurry and it skips on the laptop');
  assert.equal(both({ anom: ['center-pixelated'] }).caught, 'yes');
  const half = both({});
  assert.equal(half.caught, 'partly');
  assert.match(half.why, /^90 skips in 3600 frames of drag .*; no blur detector fired in the 7 minutes around the note/);
  // another caughtJerk (lib/baselines.mjs's) answers in its own words; an answer it does not know is a no
  assert.deepEqual([j({}, undefined, { caughtJerk: () => ({ caught: 'partly', why: 'its words' }) })].map((n) => [n.caught, n.why]), [['partly', 'its words']]);
  const odd = j({}, undefined, { caughtJerk: () => ({ caught: 'maybe' }) });
  assert.equal(odd.caught, 'no');
  assert.equal(odd.why, 'no skip that stood out; 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
});

test('joinNotes: a visual note is caught when a detector of the family he names fires more than it usually does there', () => {
  const t = T(12, 10), at = T(12, 9);
  const v = (text, o = {}, extra = []) => join1(`Fenchel Nielsen, ${text}`, [ep('m5', at, o), ...extra], t);
  const over = v('it pops when I stop', { popKinds: { 'visual-jump': 5 } });
  assert.equal(over.caught, 'yes');
  assert.equal(over.why, "visual-jump ×5 in the 7 minutes around the note: 5, more than the M5's 75th percentile of 3; a pop fires in 60% of 7-minute windows on the M5 anyway");
  const usual = v('it pops when I stop', { popKinds: { 'visual-jump': 2 } });
  assert.equal(usual.caught, 'partly');
  assert.equal(usual.why, "visual-jump ×2 in the 7 minutes around the note: 2, the M5's usual rate (75th percentile 3); a pop fires in 60% of 7-minute windows on the M5 anyway");
  const none = v('it pops when I stop');
  assert.equal(none.caught, 'no');
  assert.equal(none.why, 'no pop fired in the 7 minutes around the note (one fires in 60% of 7-minute windows on the M5); 3600 frames over 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  assert.equal(v('it pops when I stop', { anom: ['center-pixelated'] }).caught, 'no', 'a detector of another family is not what he named');
  // ghosting: the top line's ghost count and the anomalies by episode; a grade alone no longer fires, since one sits in
  // most windows of four devices of five (DESIGN-v3 §7; test/ghosts.test.mjs has the rest)
  const ghost = v('I see ghosts behind the lines', { ghostGrade: 'moderate' });
  assert.equal(ghost.caught, 'no');
  assert.match(ghost.why, /^no ghosting detector fired in the 7 minutes around the note \(one fires in 50% of 7-minute windows on the M5\);/);
  const ghosts = v('I see ghosts behind the lines', { anom: ['severe-ghosting'] }, [ep('m5', T(12, 7), { anom: ['severe-ghosting'] }), ep('m5', T(12, 5), { anom: ['moderate-ghosting'] })]);
  assert.equal(ghosts.caught, 'yes');
  assert.match(ghosts.why, /^severe-ghosting in 2 episodes, moderate-ghosting in 1 episode in the 7 minutes around the note: 3, more than the M5's 75th percentile of 2;/);
  // nothing looks for moiré or jagged edges, whatever else fired
  const moire = v('the edges look jagged and there is moire near the rim', { popKinds: { 'visual-jump': 9 } });
  assert.equal(moire.caught, 'no');
  assert.equal(moire.why, 'no detector looks for jagged or angular edges; no detector looks for moiré; 3600 frames over 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  // a device whose usual rate is not known: it fired, but nobody can say it fired more than usual
  const p9 = join1('Fenchel Nielsen on the Pixel nine, it pops', [ep('pixel9', at, { popKinds: { 'visual-jump': 9 } })], t);
  assert.equal(p9.caught, 'partly');
  assert.equal(p9.why, 'visual-jump ×9 in the 7 minutes around the note (too few windows on the Pixel 9 to know its usual rate)');
});

test("joinNotes: blur is caught by the top bar's grade when he spoke, or by a blur detector firing more than usual", () => {
  const t = T(12, 10), at = T(12, 9);
  const blur = (o, extra = []) => join1('Fenchel Nielsen, it looks blurry', [ep('m5', at, o), ...extra], t);
  const bar = blur({ fidGrade: 'soft', fid: 'soft' });
  assert.equal(bar.caught, 'yes');
  assert.equal(bar.why, "the top bar read soft at 12:09 (it reads soft or blurry in 25% of the M5's attended episodes)");
  assert.equal(blur({ fidGrade: undefined, markFace: '60 fps · 120 Hz · 0 skips · 0 pops · blurry · HQ' }).caught, 'yes', "the grade in the bar's own text");
  const detector = blur({ anom: ['center-pixelated'] });
  assert.equal(detector.caught, 'yes');
  assert.equal(detector.why, "center-pixelated in 1 episode in the 7 minutes around the note: 1, more than the M5's 75th percentile of 0; a blur detector fires in 20% of 7-minute windows on the M5 anyway; the top bar read sharp at 12:09");
  const worst = blur({ fid: 'soft' });
  assert.equal(worst.caught, 'partly', 'a grade that fell to soft at some moment is weak evidence');
  assert.equal(worst.why, "no blur detector fired in the 7 minutes around the note (one fires in 20% of 7-minute windows on the M5); the grade soft or blurry in 1 episode in the 7 minutes around the note: 1, the M5's usual rate (75th percentile 1); a soft or blurry grade fires in 40% of 7-minute windows on the M5 anyway; the top bar read sharp at 12:09");
  const often = blur({ fid: 'soft' }, [ep('m5', T(12, 7), { fid: 'soft' }), ep('m5', T(12, 5), { fid: 'blurry' })]);
  assert.equal(often.caught, 'partly', 'however often');
  assert.match(often.why, /the grade soft or blurry in 3 episodes in the 7 minutes around the note: 3, more than the M5's 75th percentile of 1, but a grade that fell at some moment is weak evidence;/);
  const sharp = blur({});
  assert.equal(sharp.caught, 'no');
  assert.equal(sharp.why, 'no blur detector fired in the 7 minutes around the note (one fires in 20% of 7-minute windows on the M5); the top bar read sharp at 12:09; 3600 frames over 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  // the bar he was looking at: the last episode flushed by 5 s after he spoke, not an earlier soft one nor a later one
  const timing = blur({}, [ep('m5', T(12, 5), { fidGrade: 'soft', fid: 'soft' }), ep('m5', t + 30_000, { fidGrade: 'blurry', fid: 'blurry' })]);
  assert.equal(timing.caught, 'partly');
  assert.match(timing.why, /; the top bar read sharp at 12:09$/);
});

test('joinNotes: when he says the meter missed it, the note is a miss and a detector bug, whatever the telemetry holds', () => {
  const t = T(12, 10), at = T(12, 9);
  const jb = { m5: { drag: { p50: 8, p75: 20, n: 200 } } };
  const skipping = [ep('m5', at, { act: 'drag', counted: 90, skips: 90 })];
  const claim = 'Fenchel Nielsen, I can see it skip, yet the counter has not registered a single one';
  const missed = join1(claim, skipping, t, config, { baselines: jb });
  assert.equal(missed.caught, 'no');
  assert.equal(missed.meterMissedClaim, true);
  assert.equal(missed.detectorBug, true);
  assert.equal(missed.why, 'he says the meter did not show it: a detector bug; around it: 90 skips in 3600 frames of drag (25 per 1000) in 3333 · jets · disc, over the usual 20');
  const agrees = join1(claim, [ep('m5', at, { act: 'drag' })], t, config, { baselines: jb });
  assert.equal(agrees.caught, 'no');
  assert.equal(agrees.why, 'he says the meter did not show it: a detector bug, and the telemetry agrees: 0 skips in 3600 frames and no jerk anomaly; 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  const some = join1('Fenchel Nielsen, it stutters, and half the time the counter does not detect it', skipping, t, config, { baselines: jb });
  assert.equal(some.caught, 'no');
  assert.match(some.why, /^he says the meter caught only some of it: a detector bug; around it: 90 skips/);
  const visual = join1("Fenchel Nielsen, it's blurry but the bar says it's sharp", [ep('m5', at, { anom: ['center-pixelated'] })], t);
  assert.equal(visual.caught, 'no');
  assert.equal(visual.detectorBug, true);
  assert.match(visual.why, /^he says the meter did not show it: a detector bug; around it: center-pixelated in 1 episode/);
  const unseen = join1("Fenchel Nielsen on the iPad, it's blurry but the bar says it's sharp", [], t);
  assert.equal(unseen.caught, 'no', 'his word makes it a miss with no telemetry too');
  assert.equal(unseen.detectorBug, true);
  assert.equal(unseen.why, 'he says the meter did not show it: a detector bug; no telemetry from your devices from 12:04 to 12:11');
  const plain = join1('Fenchel Nielsen, it stutters', skipping, t, config, { baselines: jb });
  assert.deepEqual([plain.caught, plain.meterMissedClaim, plain.detectorBug], ['yes', false, false]);
  const falseAlarm = join1('Fenchel Nielsen, the counter registers many skips, though I do not notice them', skipping, t);
  assert.equal(falseAlarm.caught, 'yes');
  assert.equal(falseAlarm.why, 'the meter counted 90 skips on the M5, most (90) in 3333 · jets · disc at 12:09; he says he did not see them');
  assert.equal(falseAlarm.detectorBug, false);
});

test("joinNotes: a note after the store's reach is not judged yet, never \"no telemetry from your devices\" (review F2)", () => {
  const t = T(12, 30), reach = T(12, 0); // the note 30 minutes after the store's newest row
  const late = join1('Fenchel Nielsen, it stutters', [], t, config, { reach });
  assert.deepEqual([late.caught, late.afterReach], ['no-telemetry', true]);
  assert.equal(late.why, "after the store's reach (12:00): not judged yet");
  // his word that the meter missed it still makes it a miss, said beside the reach
  const claim = join1("Fenchel Nielsen on the iPad, it's blurry but the bar says it's sharp", [], t, config, { reach });
  assert.deepEqual([claim.caught, claim.afterReach, claim.detectorBug], ['no', true, true]);
  assert.equal(claim.why, "he says the meter did not show it: a detector bug; after the store's reach (12:00): not judged yet");
  // a miss the later rows could still answer is not a miss yet; what was caught stays caught
  const jb = { m5: { drag: { p50: 8, p75: 20, n: 200 } } };
  const quiet = join1('Fenchel Nielsen, it stutters', [ep('m5', T(11, 59), { act: 'drag' })], T(12, 0), config, { baselines: jb, reach: T(11, 59, 30) });
  assert.deepEqual([quiet.caught, quiet.afterReach], ['no-telemetry', true]);
  assert.match(quiet.why, /^after the store's reach \(11:59\): not judged yet; so far: /);
  const loud = join1('Fenchel Nielsen, it stutters', [ep('m5', T(11, 59), { act: 'drag', counted: 90, skips: 90 })], T(12, 0), config, { baselines: jb, reach: T(11, 59, 30) });
  assert.deepEqual([loud.caught, loud.afterReach], ['yes', undefined]);
  // before the reach, as ever
  const early = join1('Fenchel Nielsen, it stutters', [], T(11, 0), config, { reach });
  assert.deepEqual([early.caught, early.afterReach], ['no-telemetry', undefined]);
  assert.match(early.why, /^no telemetry from your devices from 10:54 to 11:01$/);
});

test('joinNotes: ui, math and feature notes are no unless an anomaly matches; non-page notes are dropped', () => {
  const t = T(12, 10);
  const ui = join1('Fenchel Nielsen, the slider is thin and hard to grab', [ep('m5', T(12, 9))], t);
  assert.equal(ui.caught, 'no');
  assert.equal(ui.why, 'no instrument looks for UI problems; 1 episode on the M5 (3333 · jets · disc) from 12:08 to 12:09');
  const dead = join1('Fenchel Nielsen, the button does nothing', [ep('m5', T(12, 9), { anom: ['dead-click'] })], t);
  assert.equal(dead.caught, 'yes');
  assert.equal(join1('Fenchel Nielsen, I want a new print', [ep('m5', T(12, 9))], t).why.startsWith('no instrument looks for missing features'), true);
  assert.deepEqual(joinNotes([note('Remember to buy coffee', t)], [ep('m5', T(12, 9))], config, OPTS), []);
  const keys = ['id', 'ts', 'pt', 'text', 'category', 'symptoms', 'hints', 'devKey', 'view', 'viewParts', 'url', 'build', 'buildLag',
    'episodes', 'caught', 'why', 'meterMissedClaim', 'detectorBug'];
  assert.deepEqual(Object.keys(ui), keys);
  assert.equal(ui.pt, '2026-12-10 12:10', 'pt filled in when the note has none');
});

test("joinNotes: buildLag from lib/builds.mjs resolveBuilds's answer, by the build as given or by its bare id", () => {
  const t = T(12, 10), at = T(12, 9);
  const text = 'Fenchel Nielsen, the slider is thin and hard to grab';
  const builds = {
    'b-test': { id: 'b-test', known: true, onMain: true, state: 'on-main', commitsBehind: 3, pageCommitsBehind: 1, hoursBehind: 2.5 },
    abc1234: { id: 'abc1234', sha: `abc1234${'0'.repeat(33)}`, known: true, onMain: false, state: 'off-main', commitsBehind: 7, hoursBehind: 30.5 },
  };
  assert.deepEqual(join1(text, [ep('m5', at)], t, config, { builds }).buildLag, { onMain: true, commitsBehind: 3, hoursBehind: 2.5, known: true });
  const bare = join1(text, [ep('m5', at, { build: 'abc1234@20261210-1200' })], t, config, { builds });
  assert.equal(bare.build, 'abc1234@20261210-1200');
  assert.deepEqual(bare.buildLag, { onMain: false, commitsBehind: 7, hoursBehind: 30.5, known: true });
  assert.equal(join1(text, [ep('m5', at)], t).buildLag, null, 'no answer, no lag');
  assert.equal(join1(text, [ep('m5', at, { build: '' })], t, config, { builds }).buildLag, null, 'no build, no lag');
  assert.equal(join1(text, [ep('m5', at, { build: 'fedcba9' })], t, config, { builds }).buildLag, null, 'a build the answer does not hold');
});

// ------------------------------------------------------------------------------------------------------------------
// the baselines

test("visualBaselines: how often each family fires in a window of the notes' length, per device, over episodes he was there for", () => {
  const t0 = T(9, 0);
  const eps = [];
  for (let i = 0; i < 40; i++) {
    eps.push(ep('m5', t0 + i * 10 * MIN, {
      anom: i < 8 ? ['center-pixelated'] : [],
      popKinds: i % 2 ? { 'visual-jump': 2 } : {},
      fidGrade: i % 4 === 0 ? 'soft' : 'sharp',
    }));
  }
  eps.push(ep('pixel9', t0, { attended: false, anom: ['center-pixelated'] }));
  eps.push(ep('other', t0, { anom: ['center-pixelated'] }));
  const vb = visualBaselines(eps, config);
  assert.deepEqual(Object.keys(vb), ['m5'], 'episodes nobody was there for, and strangers, are not his usual');
  assert.equal(vb.m5.windows, 40);
  assert.equal(vb.m5.windowMin, 7);
  assert.deepEqual(vb.m5.families.blur, { n: 40, p50: 0, p75: 0, share: 0.2 });
  assert.deepEqual(vb.m5.families.pops, { n: 40, p50: 2, p75: 2, share: 0.5 });
  assert.deepEqual(vb.m5.families.switch, vb.m5.families.pops, 'visual-jump is a quality-switch pop');
  assert.deepEqual(vb.m5.families.flicker, { n: 40, p50: 0, p75: 0, share: 0 });
  assert.deepEqual(vb.m5.bar, { n: 40, share: 0.25 });
  for (const k of Object.keys(VISUAL_FAMILIES)) assert.ok(k in vb.m5.families, k);
  // a window holds every episode of the device it overlaps
  const close = visualBaselines([ep('ipad', t0, { anom: ['center-pixelated'] }), ep('ipad', t0 + 3 * MIN, { anom: ['center-pixelated'] })], config);
  assert.deepEqual(close.ipad.families.blur, { n: 2, p50: 2, p75: 2, share: 1 });
});

test('ruleCaughtJerk: the rule of DESIGN-v2 §8, used while lib/baselines.mjs is not there', () => {
  const b = { ipad: { drag: { p50: 5, p75: 30, n: 90 } } };
  const e = (o) => ep('ipad', T(12, 0), { act: 'drag', ...o });
  assert.deepEqual(ruleCaughtJerk([e({ counted: 120 })], 'ipad', b), { caught: 'yes', why: '120 skips in 3600 frames of drag (33.3 per 1000) in 3333 · jets · disc, over the usual 30' });
  assert.deepEqual(ruleCaughtJerk([e({ counted: 100 })], 'ipad', b), { caught: 'partly', why: '100 skips in 3600 frames (27.8 per 1000), not over the usual 30 for drag' });
  assert.equal(ruleCaughtJerk([e({ counted: 40 })], 'ipad', {}).caught, 'yes', 'with no baseline the bar is 10 per 1000');
  assert.equal(ruleCaughtJerk([e({ counted: 2, frames: 100 })], 'ipad', {}).caught, 'partly', 'fewer than 3 skips never stand out');
  assert.equal(ruleCaughtJerk([e({ counted: 5, frames: 50 })], 'ipad', {}).caught, 'partly', 'nor do skips in fewer than 60 frames');
  assert.deepEqual(ruleCaughtJerk([e({ anom: ['cadence-jerk'] })], 'ipad', b), { caught: 'yes', why: 'a cadence-jerk in 3333 · jets · disc' });
  assert.deepEqual(ruleCaughtJerk([e({})], 'ipad', b), { caught: 'no', why: '0 skips in 3600 frames and no jerk anomaly' });
  assert.deepEqual(ruleCaughtJerk([], 'ipad', b), { caught: 'no', why: '0 skips in 0 frames and no jerk anomaly' });
});

test('jerkBaselines: per device and kind of motion, the usual rate of the episodes he was there for', () => {
  const eps = Array.from({ length: 40 }, (_, i) => ep('m5', T(9, 0) + i * MIN, { act: 'drag', counted: i, frames: 1000 }));
  const jb = jerkBaselines(eps, config);
  const d = jb.m5?.drag;
  assert.ok(d && Number.isFinite(d.p50) && Number.isFinite(d.p75) && d.p50 <= d.p75 && d.n >= 1, JSON.stringify(jb));
});

// ------------------------------------------------------------------------------------------------------------------
// joinNotesFull

test('joinNotesFull: baselines from seven days of history, and builds resolved through lib/builds.mjs', async () => {
  const t = T(12, 10), at = T(12, 9);
  const day = [ep('m5', at, { anom: ['center-pixelated'] })];
  const notes = [note('Fenchel Nielsen, it looks blurry', t)];
  // days in which the blur detector fired in every window: once is the M5's usual
  const history = Array.from({ length: 30 }, (_, i) => ep('m5', T(12, 0, 0, '2026-12-08') + i * 10 * MIN, { anom: ['center-pixelated'] }));
  const builds = { 'b-test': { id: 'b-test', known: true, onMain: true, commitsBehind: 0, hoursBehind: 0 } };
  const never = () => { throw new Error('no git call with the builds in hand'); };
  const [withHistory] = await joinNotesFull({ notes, episodes: day, history, config, builds, spawnImpl: never });
  assert.equal(withHistory.caught, 'partly');
  assert.match(withHistory.why, /^center-pixelated in 1 episode in the 7 minutes around the note: 1, the M5's usual rate \(75th percentile 1\); a blur detector fires in 100% of 7-minute windows on the M5 anyway/);
  assert.deepEqual(withHistory.buildLag, { onMain: true, commitsBehind: 0, hoursBehind: 0, known: true });
  const [dayOnly] = await joinNotesFull({ notes, episodes: day, config, builds, spawnImpl: never });
  assert.match(dayOnly.why, /\(too few windows on the M5 to know its usual rate\)/);
  // git failing: no lag, a warning that says why, and no fetch when told not to
  const calls = [];
  const failing = (cmd, args) => { calls.push([cmd, ...args]); return { status: 128, stdout: '', stderr: 'fatal: not a git repository' }; };
  const out = await joinNotesFull({ notes, episodes: day, config, spawnImpl: failing, fetch: false });
  assert.equal(out[0].buildLag, null);
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /^builds not resolved: .*not a git repository/);
  assert.ok(!Object.keys(out).includes('warnings'), 'warnings is not enumerable');
  assert.ok(calls.length >= 1 && calls.every((c) => c[0] === 'git' && !c.includes('fetch')), JSON.stringify(calls));
  // no notes with a build: git is not asked
  assert.deepEqual(await joinNotesFull({ notes: [], episodes: day, config, spawnImpl: never }), []);
});

// ------------------------------------------------------------------------------------------------------------------
// the fixture, end to end

test('fixtures/notes-sample.json: readNotes then joinNotes give the expected notes', async () => {
  const raw = await readNotes({ date: fx.date, config, spawnImpl: spawnFromFixture(fx.checkins) });
  const opts = { baselines: fx.baselines, visualBaselines: fx.visualBaselines, builds: fx.builds, caughtJerk: ruleCaughtJerk };
  const notes = joinNotes(raw, fx.episodes, config, opts);
  assert.deepEqual(notes.map((n) => n.id), Object.keys(fx.expect.notes));
  for (const id of fx.expect.notPage) assert.ok(!notes.some((n) => n.id === id), `${id} is not about the page`);
  for (const n of notes) {
    for (const [k, v] of Object.entries(fx.expect.notes[n.id])) assert.deepEqual(n[k], v, `${n.id} ${k}`);
  }
  // run.mjs filters with isPageNote first: the same notes come out
  const about = raw.filter((n) => isPageNote(n, fx.episodes, config));
  assert.deepEqual(joinNotes(about, fx.episodes, config, opts), notes);
  // and joinNotesFull, with the same baselines and builds in hand, gives them too without asking git
  const full = await joinNotesFull({ notes: raw, episodes: fx.episodes, config, ...opts, spawnImpl: () => { throw new Error('no git'); } });
  assert.deepEqual(full, notes);
  assert.deepEqual(full.warnings, []);
});

// ---------- the telemetry block a fix-queue prompt gives (DESIGN-v3 §10) ----------

test('telemetryBlock: the REQUESTS.md block orbiflow\'s tools/notes-telemetry.mjs prints, made from the local store and never the collector', () => {
  const t = T(11, 47, 30);
  const text = 'synthetic: on the Pixel 10 the jets catch at the end of a fling';
  const eps = [
    ep('pixel10', t - 30_000, { id: 70001, dev: 'Pixel 10 Pro XL', host: 'github-pages', pageSaid: 'orbiflow', build: 'b0rbi01', sig: '*238c', print: 'jets', chart: 'uhp', act: 'fling', skips: 3, frames: 1200, url: 'k=*238c&print=jets&chart=uhp' }),
    ep('pixel10', t + 90_000, { id: 70002, dev: 'Pixel 10 Pro XL', host: 'github-pages', pageSaid: 'orbiflow', build: 'b0rbi01', sig: '*238c', print: 'jets', chart: 'uhp', act: 'drag', frames: 900, url: 'k=*238c&print=jets&chart=uhp' }),
    ep('m5', t - 60_000, { id: 70003, dev: 'MacBook Pro M5', host: 'spacesheep', pageKey: 'old', build: 'b01d000', sig: '3333', act: 'orbit', frames: 3000, url: 'k=3333' }),
    ep('pixel10', t + 3_600_000, { id: 70004, dev: 'Pixel 10 Pro XL', host: 'github-pages', pageSaid: 'orbiflow', frames: 600 }), // an hour later: outside
  ];
  const block = telemetryBlock({ ts: t, text }, eps, config);
  const lines = block.split('\n');
  const flat = block.replace(/\n {2}/g, ' '); // its lines folded at 116 columns, read whole
  assert.equal(lines[0], '## Thu 10 Dec 2026, 11:47, spoken');
  assert.equal(lines[2], `> ${text}`);
  assert.equal(lines[4], '**Telemetry**, 11:43 to 11:51 (3 episodes):');
  assert.match(flat, /^- his words name the Pixel 10: its views come first$/m);
  assert.match(flat, /^- Pixel 10 Pro XL, build `b0rbi01` \(Orbiflow\), on GitHub Pages: `\*238c` · jets · uhp; 2 episodes, 3 skips, 0 pops; fling, drag$/m);
  assert.match(flat, /^- MacBook Pro M5, build `b01d000` \(the old page\), on Spacesheep: `3333` · jets · disc; 1 episode, 0 skips, 0 pops; orbit$/m);
  assert.ok(flat.indexOf('Pixel 10 Pro XL, build') < flat.indexOf('MacBook Pro M5, build'), 'the device he named comes first');
  assert.match(telemetryBlock({ ts: t, text }, [{ ...eps[0], zoom: 1.4 }], config).replace(/\n {2}/g, ' '), /`\*238c` · jets · uhp, zoom 1\.4; 1 episode/);
  const near = flat.match(/^- nearest to the note: .*$/m)?.[0] ?? '';
  assert.match(near, /^- nearest to the note: episode 70001 on Pixel 10 Pro XL, ended 11:47:00, `\*238c` · jets · uhp, 3 skips and 0 pops in 1200 frames\. His view: https:\/\/yaroslavvb\.github\.io\/orbiflow\/#k=\*238c&print=jets&chart=uhp \. Replay: `node tools\/repro-episode\.mjs 70001`$/);
  assert.ok(!block.includes('70004'), 'an episode outside the window is not in it');
  // nothing reported: the block says so; no time, no block
  const none = telemetryBlock({ ts: t, text }, [], config);
  assert.match(none, /^## Thu 10 Dec 2026, 11:47, spoken\n\n> synthetic: .*\n\n\*\*Telemetry:\*\* no episode within 4 minutes of the note\./);
  assert.equal(telemetryBlock({ text }, eps, config), null);
  // joinNotes gives a note about a fault its block, and a request too; a note about nothing wrong gets none
  const joined = joinNotes([note('Orbiflow: synthetic, the jets jerk on the Pixel 10 when I fling', t)], eps, config, OPTS)[0];
  assert.ok(joined.telemetry?.startsWith('## Thu 10 Dec 2026, 11:47, spoken'), JSON.stringify(joined.telemetry));
  assert.equal(joinNotes([note('Orbiflow: synthetic, the jets jerk on the Pixel 10 when I fling', t)], eps, config, { ...OPTS, block: false })[0].telemetry, undefined);
});
