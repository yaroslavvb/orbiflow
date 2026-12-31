// The by-case census's own tests (tools/by-case.mjs, tools/lib/by-case.mjs): that it counts what it says and refuses
// a place that is added, tells a place that moved from one that is new, and that the command judges, tightens and
// deals the baseline as its head says, on small trees of its own, with git and without. The ratchet itself, which a
// change of src/ runs, is test/by-case.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { KINDS, RULES, ABOUT, GENERATED, isGenerated, isCounted, isPlan, placesOf, countsOf, census, compare, newPlaces, movedOf, overSums, byLine, sumsOf, tighten, deal, raisedSince, sinceWords, sidesOf, lowerOf, firstBaseline, baselineText, table, report, why } from '../tools/lib/by-case.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.join(root, 'tools', 'by-case.mjs');
/** Every src/*.js of this tree but the ones the build writes itself, as this file reads them (the tool reads them its own way). */
const srcHere = () => fs.readdirSync(path.join(root, 'src')).filter((f) => /^[^.].*\.js$/.test(f) && !GENERATED.includes(`src/${f}`) && (fs.statSync(path.join(root, 'src', f), { throwIfNoEntry: false }) || { isFile: () => false }).isFile()).map((f) => [`src/${f}`, fs.readFileSync(path.join(root, 'src', f), 'utf8')]);
const three = (c) => [c.print, c.device, c.chart];
/** What a file's line says after "by that it is new" where git was asked and found no line leaving: the ways a line that moved reads so, and what a lane does then. */
const CAUSES = 'A line that moved reads so where it was reworded on its way, or where it left its file in a commit before the one that brought it here (a move made in two commits, taken out first): a lane that moved one that way says so in its report, and from where, and the one who keeps the baseline deals it with --deal --all. It reads so too where the file it left took a new place in the same change: that place is then the new one';

// ---------------------------------------------------------------------------------------------- what is counted
test('what counts: the three expressions the 706 were counted by', () => {
  assert.deepEqual(KINDS, ['print', 'device', 'chart']);
  // (a change here changes every count: it comes with a baseline recorded anew)
  assert.equal(String(RULES.print), String.raw`/(?:print(?:Kind)?|\.kind|kind)\s*[!=]==?\s*'(jets|fluid|fields|waves|clocks|scrolls|chain|pebbles|commas|weave|kagome|drops|pinwheels|rings|ripples)'/g`);
  assert.equal(String(RULES.device), '/(isPhone|isTablet|tablet_high|mobile_low|mobile_mid|desktop_high|gpuClass|isIOS|isSafari|isWebKit|isAndroid|SYNC_ANDROID|PowerVR)/g');
  assert.equal(String(RULES.chart), String.raw`/chart\w*\s*[!=]==?\s*'(disc|uhp|klein|globe|stereo|peirce|projdisc|lambert|plane|proj|riemann|ring)'/g`);
  for (const [text, want] of [
    ["if (print === 'jets') go();", [1, 0, 0]],
    ["o.kind !== 'kagome' && printKind == 'ripples' || S.print!='waves'", [3, 0, 0]],
    ["print.kind === 'fields' ? 1 : 0", [1, 0, 0]],
    ["chart === 'uhp' || chartKey !== 'klein' || o.chart == 'globe'", [0, 0, 3]],
    ["isPhone && gpuClass === 'tablet_high'", [0, 3, 0]],
    ["/PowerVR/.test(renderer) || SYNC_ANDROID || isIOS || isSafari || isWebKit || isAndroid || isTablet", [0, 7, 0]],
    ["tier === 'mobile_low' ? 1 : tier === 'mobile_mid' ? 2 : tier === 'desktop_high' ? 4 : 3", [0, 3, 0]],
    ["if (print === 'fluid' && chart === 'disc' && isPhone) {}", [1, 1, 1]],
    // it reads the text, not the program: a comment counts, and so does a longer name that holds one of the words
    ['// on a phone (mobile_low) the bloom is off', [0, 1, 0]],
    ['const isPhoneS = innerWidth < 500;', [0, 1, 0]],
    // what is not a place: another name's value, a name that is not listed, and the forms the expressions do not see
    ["kind === 'H' || chart === 'mercator' || print === 'none'", [0, 0, 0]],
    ['isMobile || isTouch || navigator.maxTouchPoints > 1', [0, 0, 0]],
    ['print === "jets" || chart === "uhp"', [0, 0, 0]],
    ["switch (print) { case 'jets': break; }", [0, 0, 0]],
    ["sphereChart === 'stereo' || euclidChart === 'plane'", [0, 0, 0]],
    ['', [0, 0, 0]],
  ]) assert.deepEqual(three(countsOf(placesOf(text))), want, text);
  assert.deepEqual(countsOf(placesOf("isPhone; print === 'jets'")), { print: 1, device: 1, chart: 0, all: 2 });
  assert.deepEqual(countsOf(null), { print: 0, device: 0, chart: 0, all: 0 });
});

test('a place has its line, its column, the name it asks for and the line\'s words', () => {
  const text = [
    '// the pen',
    "const w = print === 'jets' ? 2 : 1;",
    '',
    "  if (isPhone && gpuClass === 'mobile_low') w *= 0.5;",
    'const far = chart ===',
    "  'uhp';",
  ].join('\n');
  const p = placesOf(text);
  assert.deepEqual(p.print, [{ line: 2, col: 11, asks: 'jets', text: "const w = print === 'jets' ? 2 : 1;" }]);
  assert.deepEqual(p.device.map((x) => [x.line, x.col, x.asks]), [[4, 7, 'isPhone'], [4, 18, 'gpuClass'], [4, 32, 'mobile_low']]);
  assert.equal(p.device[0].text, "if (isPhone && gpuClass === 'mobile_low') w *= 0.5;");
  // a place that begins on one line and ends on the next stands on the line it begins on
  assert.deepEqual(p.chart, [{ line: 5, col: 13, asks: 'uhp', text: 'const far = chart ===' }]);
  assert.deepEqual(byLine(p.device), [{ line: 4, n: 3, asks: ['isPhone', 'gpuClass', 'mobile_low'], text: p.device[0].text }]);
  // line ends of either kind, and a text with no line end at all
  assert.deepEqual(placesOf('a;\r\nif (isPhone) {}\r\n').device, [{ line: 2, col: 5, asks: 'isPhone', text: 'if (isPhone) {}' }]);
  assert.deepEqual(placesOf('isTablet').device, [{ line: 1, col: 1, asks: 'isTablet', text: 'isTablet' }]);
  // a very long line is shown as the stretch around the place, and kept whole beside it
  const long = `${'a'.repeat(3000)} isPhone ${'b'.repeat(3000)}`, cut = placesOf(`x\n${long}\ny`).device;
  assert.equal(cut.length, 1);
  assert.ok(cut[0].line === 2 && cut[0].col === 3002 && cut[0].text.length <= 182 && /^…a+ isPhone b+…$/.test(cut[0].text), cut[0].text);
  assert.equal(cut[0].whole, long);
  // a place is told by its whole line: near the start of a long line the stretch shown begins where the line does and
  // shifts with its indent, and the same line indented anew, in its file or another, is still the same line
  const indented = (n) => placesOf(`${' '.repeat(n)}if (isPhone) { ${'x'.repeat(200)} }\n`).device;
  assert.notEqual(indented(2)[0].text, indented(4)[0].text);
  assert.deepEqual([newPlaces(indented(4), indented(2)), movedOf(indented(4), [{ file: 'src/old.js', places: indented(2) }])], [[], { moved: 1, from: ['src/old.js'] }]);
  // counted twice, the same; and an expression that something else has used is not left half way
  assert.equal(RULES.device.test('isPhone isPhone'), true);
  assert.equal(placesOf('isPhone').device.length, 1);
  assert.deepEqual(placesOf(text), p);
  RULES.device.lastIndex = 0;
});

test('the files that are read are src/*.js but the ones the build writes itself, and the plan is src/plan-*.js and src/device-profile.js', () => {
  for (const f of ['src/page.js', 'src/fluid-gl-step.js', 'src/plan-frame.js', 'src/device-profile.js', 'src/geo-worker.js', 'src/famous.js', 'src/my-cards-data.js']) assert.equal(isCounted(f), true, f);
  for (const f of ['src/vendor/motion/motion-60hz.js', 'src/vendor/x.js', 'src/page.css', 'src/page.template.html', 'src/a.mjs', 'src/.a.js', 'src/.js', 'tools/check.mjs', 'test/a.test.js', 'docs/src/a.js', 'xsrc/a.js', 'src/']) assert.equal(isCounted(f), false, f);
  // the build's own copies: the geo worker's bundle and the three lists of data
  for (const f of ['src/geo-worker-data.js', 'src/famous-data.js', 'src/cards-data.js', 'src/play-cache-data.js']) assert.deepEqual([isCounted(f), isGenerated(f), isPlan(f)], [false, true, false], f);
  for (const f of ['src/geo-worker.js', 'src/vendor/geo-worker-data.js', 'geo-worker-data.js', 'src/plan-frame.js']) assert.equal(isGenerated(f), false, f);
  for (const f of ['src/plan-frame.js', 'src/plan-quality.js', 'src/plan-.js', 'src/device-profile.js']) assert.equal(isPlan(f), true, f);
  // (the report's r3 says src/frame-plan.js: by that name it would be an engine)
  for (const f of ['src/frame-plan.js', 'src/plane.js', 'src/planner.js', 'src/device-profile-gl.js', 'src/my-device-profile.js', 'src/plan/frame.js', 'src/vendor/plan-x.js', 'tools/plan-space.mjs']) assert.equal(isPlan(f), false, f);
  const c = census({ 'src/b.js': 'isPhone', 'src/a.js': 'x', 'src/vendor/v.js': 'isPhone', 'src/notes.txt': 'isPhone', 'tools/t.mjs': 'isPhone', 'src/geo-worker-data.js': 'odd:"the isPhone arm repeats the default on mobile_low"' });
  assert.deepEqual([c.read, Object.keys(c.files)], [2, ['src/a.js', 'src/b.js']]);
  assert.deepEqual(census(new Map([['src/b.js', 'isPhone']])), census([['src/b.js', 'isPhone']]));
});

// ----------------------------------------------------------------------------------------------- the judgement
const SOME = {
  'src/a.js': "isPhone; isPhone;\nchart === 'uhp'",                                    // device 2, chart 1
  'src/b.js': "print === 'jets'",                                                     // print 1
  'src/fresh.js': 'isTablet',                                                         // a file the baseline does not name
  'src/clean.js': 'const one = 1;',
  'src/plan-frame.js': "isPhone; print === 'jets'; chart === 'uhp'; gpuClass",        // the plan: 4 places
  'src/vendor/v.js': 'isPhone',                                                       // not read
};
const ALLOWS = { about: 'x', recorded: { total: 9 }, files: {
  'src/a.js': { print: 0, device: 1, chart: 3 },                                      // device: one over; chart: two under
  'src/b.js': { print: 1, device: 0, chart: 0 },                                      // as many as allowed
  'src/gone.js': { print: 2, device: 0, chart: 1 },                                   // a file that is no longer there
} };

test('more than the baseline allows is over, fewer is under, a file it does not name may hold none, and the plan is counted apart', () => {
  const v = compare(census(SOME), ALLOWS);
  assert.deepEqual(v.over.map(({ places, ...o }) => o), [
    { file: 'src/a.js', kind: 'device', now: 2, allowed: 1, named: true },
    { file: 'src/fresh.js', kind: 'device', now: 1, allowed: 0, named: false },
  ]);
  assert.deepEqual(v.over[0].places.map((p) => p.line), [1, 1]);
  assert.deepEqual(v.under, [
    { file: 'src/a.js', kind: 'chart', now: 1, allowed: 3 },
    { file: 'src/gone.js', kind: 'print', now: 0, allowed: 2, gone: true },
    { file: 'src/gone.js', kind: 'chart', now: 0, allowed: 1, gone: true },
  ]);
  assert.deepEqual([v.now, v.allowed, v.plan], [{ print: 1, device: 3, chart: 1, all: 5 }, { print: 3, device: 1, chart: 4, all: 8 }, { print: 1, device: 2, chart: 1, all: 4 }]);
  assert.deepEqual([v.judged, v.read, v.files, v.planFiles, v.excess, v.slack, v.share], [true, 5, 3, 1, 2, 5, 4 / 9]);
  // the words: the first line says it all; then each file and kind with both numbers and its lines
  const words = report(v);
  assert.equal(words[0], 'by-case: 5 places in 3 files of src/ ask which print, chart or device it is: 2 of them NEW; 5 fewer than allowed in other lines');
  assert.match(words[1], /^NEW \(2 places\): .*may not be added.*the plan \(src\/plan-\*\.js, src\/device-profile\.js\).*never raised/);
  assert.ok(words.includes('  - src/a.js, device: 2 places, the baseline allows 1'), words.join('\n'));
  assert.ok(words.includes('      which of them are new could not be told (no earlier version of the file was found that holds as few):'));
  assert.ok(words.includes('      line 1, 2 places (isPhone ×2): isPhone; isPhone;'));
  assert.ok(words.includes('  - src/fresh.js, device: 1 place, and the baseline does not name the file: it may hold none'));
  assert.ok(words.includes('      line 1 (isTablet): isTablet'));
  assert.ok(words.includes('  - src/a.js, chart: 1 place, the baseline allows 3') && words.includes('  - src/gone.js, print: the file is gone, the baseline allows 2'));
  // with the lines the tool found beside it, those are the ones shown, and who brought them
  const told = { ...v, over: [{ ...v.over[0], lines: [{ line: 7, n: 1, asks: ['isPhone'], text: 'x(isPhone)' }], told: 'git', since: { commit: 'abc1234', subject: 'a commit' } }, { ...v.over[1], lines: byLine(v.over[1].places), told: 'git', since: null }] };
  const more = report(told);
  assert.ok(more.includes('      line 7 (isPhone): x(isPhone)') && more.includes('      brought by `abc1234` a commit') && more.includes('      by a change that is not committed yet'), more.join('\n'));
  assert.ok(!more.some((l) => l.includes('could not be told')));
  // the table: the engines with the most places first, their sum, what is allowed, and the plan apart with its share
  const rows = table(v);
  assert.match(rows[0], /^ +print +device +chart +all$/);
  assert.deepEqual(rows.slice(1, 5).map((l) => l.split(/\s+/)[0]), ['src/a.js', 'src/b.js', 'src/fresh.js', 'src/gone.js']);
  assert.match(rows[1], /^src\/a\.js +\. +2 +1 +3 +NEW: device \+1; chart -2, can be tightened$/);
  assert.match(rows[4], /^src\/gone\.js .*gone/);
  assert.ok(rows.some((l) => /^the engines, 3 files of 5 +1 +3 +1 +5$/.test(l)) && rows.some((l) => /^the baseline allows +3 +1 +4 +8$/.test(l)), rows.join('\n'));
  assert.ok(rows.some((l) => /^src\/plan-frame\.js +1 +2 +1 +4$/.test(l)) && rows.includes('the plan\'s share: 4 of 9 places (44%)'), rows.join('\n'));
  const byCount = table(compare(census({ 'src/a.js': 'isPhone', 'src/b.js': 'isPhone; isPhone; isPhone', 'src/c.js': 'isPhone', 'src/d.js': 'isPhone; isPhone' }), null));
  assert.deepEqual(byCount.slice(1, 5).map((l) => l.split(/\s+/)[0]), ['src/b.js', 'src/d.js', 'src/a.js', 'src/c.js']);
  assert.ok(byCount.includes('the plan (src/plan-*.js, src/device-profile.js): no such file holds a place yet') && !byCount.some((l) => l.startsWith('the baseline allows')), byCount.join('\n'));
  // a long list is cut, and says where the rest is
  const many = report(compare(census({ 'src/long.js': Array.from({ length: 15 }, (_, i) => `x${i}(isPhone);`).join('\n') }), { files: {} }));
  assert.deepEqual(many.slice(2), ['  - src/long.js, device: 15 places, and the baseline does not name the file: it may hold none',
    ...Array.from({ length: 12 }, (_, i) => `      line ${i + 1} (isPhone): x${i}(isPhone);`), '      and 3 more lines (node tools/by-case.mjs --why src/long.js)']);
});

test('as many as allowed, or fewer, passes; and a pass says how many can be tightened', () => {
  const c = census(SOME), exact = firstBaseline(c, { at: '2026-12-13', build: 'abc1234' });
  assert.deepEqual(exact.files, { 'src/a.js': { print: 0, device: 2, chart: 1 }, 'src/b.js': { print: 1, device: 0, chart: 0 }, 'src/fresh.js': { print: 0, device: 1, chart: 0 } });
  assert.deepEqual(exact.recorded, { at: '2026-12-13', build: 'abc1234', print: 1, device: 3, chart: 1, total: 5 });
  const even = compare(c, exact);
  assert.deepEqual([even.over, even.under, even.excess, even.slack], [[], [], 0, 0]);
  assert.deepEqual(report(even), ['by-case: 5 places in 3 files of src/ ask which print, chart or device it is: as many as test/by-case-baseline.json allows']);
  const fewer = compare(census({ ...SOME, 'src/a.js': 'isPhone' }), exact);
  assert.deepEqual([fewer.over, fewer.slack], [[], 2]);
  // (a pass does not invite the one who reads it to write the baseline: that is its keeper's)
  assert.deepEqual(report(fewer), ['by-case: 3 places in 3 files of src/ ask which print, chart or device it is: 2 fewer than test/by-case-baseline.json allows; the one who keeps that file takes them out of it (node tools/by-case.mjs --tighten), and a lane leaves it as it is',
    'can be tightened (2 places), by the one who keeps test/by-case-baseline.json: node tools/by-case.mjs --tighten lowers it to today\'s counts', '  - src/a.js, device: 1 place, the baseline allows 2', '  - src/a.js, chart: 0 places, the baseline allows 1']);
  // nothing to judge by (the count of another commit): the count alone
  const bare = compare(c, null);
  assert.deepEqual([bare.judged, bare.over, bare.under, bare.now.all, bare.plan.all], [false, [], [], 5, 4]);
  assert.match(report(bare)[0], /^by-case: 5 places in 3 files .*nothing is judged$/);
});

test('a place that is new to its file on a line that left another file has moved: it is not called new, and the words say who deals the baseline again', () => {
  // by the line's words, wherever it stands and however it is indented; a line that left once answers once
  const left = () => [{ file: 'src/old.js', places: placesOf('a(isPhone);\nb(isPhone);\nb(isPhone);\n').device }, { file: 'src/other.js', places: placesOf('c(gpuClass);\n').device }];
  const pool = left();
  assert.deepEqual(movedOf(placesOf('    b(isPhone);\nz(isPhone);\nc(gpuClass);\n').device, pool), { moved: 2, from: ['src/old.js', 'src/other.js'] });
  assert.deepEqual(pool.map((l) => l.places.map((p) => p.text)), [['a(isPhone);', 'b(isPhone);'], []], 'what answered is taken out');
  assert.deepEqual(movedOf(placesOf('b(isPhone);\nb(isPhone);\nc(gpuClass);').device, pool), { moved: 1, from: ['src/old.js'] });
  assert.deepEqual(movedOf(placesOf('a(isPhone, 1);').device, left()), { moved: 0, from: [] }, 'a line reworded on its way reads as new');
  // a line that left two files (code that was copied, taken out of both) answers once, and the other file's stays
  const twins = [{ file: 'src/one.js', places: placesOf('t(isPhone);\n').device }, { file: 'src/two.js', places: placesOf('t(isPhone);\n').device }];
  assert.deepEqual([movedOf(placesOf('t(isPhone);\n').device, twins), twins.map((l) => l.places.length)], [{ moved: 1, from: ['src/one.js'] }, [0, 1]]);
  assert.deepEqual([movedOf([], left()), movedOf(placesOf('a(isPhone);').device, []), movedOf(null, null)], [{ moved: 0, from: [] }, { moved: 0, from: [] }, { moved: 0, from: [] }]);
  // what the same file lost as other commits saw it: the line that answered is taken out of each of those once, and
  // out of no other file's, so that a line which left once answers once whatever commits brought its copies
  const seen = (text) => ({ file: 'src/old.js', places: placesOf(text).device });
  const [now, earlier, later, other] = [seen('t(isPhone);\n'), seen('t(isPhone);\nt(isPhone);\nu(isPhone);\n'), seen('t(isPhone);\n'), { file: 'src/two.js', places: placesOf('t(isPhone);\n').device }];
  assert.deepEqual(movedOf(placesOf('t(isPhone);').device, [now], [earlier, later, other]), { moved: 1, from: ['src/old.js'] });
  assert.deepEqual([now, earlier, later, other].map((l) => l.places.map((p) => p.text)), [[], ['t(isPhone);', 'u(isPhone);'], [], ['t(isPhone);']]);
  assert.deepEqual(movedOf(placesOf('t(isPhone);').device, [later]), { moved: 0, from: [] }, 'and it answers there no more');

  // a file renamed: its two places stand in a file the baseline does not name, and the file it names is gone
  const renamed = compare(census({ 'src/new.js': 'x(isPhone);\ny(isPhone);\n' }), { files: { 'src/old.js': { print: 0, device: 2, chart: 0 } } });
  const start = 'by-case: 2 places in 1 file of src/ ask which print, chart or device it is: ';
  // where git could not be asked, every place counts as new; but the words say that places which only moved are not
  const blind = report(renamed);
  assert.equal(blind[0], `${start}2 of them NEW; 2 fewer than allowed in other lines`);
  assert.match(blind[1], /^NEW \(2 places\): /);
  assert.match(blind[2], /^OR MOVED\? \(device: 2 places over in src\/new\.js, and 2 fewer than allowed in src\/old\.js\) Places that only moved between files, a file renamed or split or a helper put into another file, are not new, and nothing is to be taken out for them\. Which of these lines left another file could not be told from git\. test\/by-case-baseline\.json is then dealt again by the one who keeps that file, and not by a lane: node tools\/by-case\.mjs --deal gives every file today's count, and is refused where a kind's sum would rise\. A lane says in its report which places moved, and from where\.$/);
  assert.equal(blind[3], '  - src/new.js, device: 2 places, and the baseline does not name the file: it may hold none');
  // with what git told beside it: both lines left src/old.js. Nothing is called new
  const told = (moved, from = ['src/old.js']) => ({ ...renamed, over: [{ ...renamed.over[0], lines: byLine(renamed.over[0].places), told: 'git', since: null, moved, from }] });
  const words = report(told(2));
  assert.equal(words[0], `${start}2 moved into a file that may not hold them; 2 fewer than allowed in other lines`);
  assert.match(words[1], /^MOVED \(2 places\): the lines they stand on left another file: a file renamed or split, or a helper put into another file\. They are not new, and nothing is to be taken out for them\. test\/by-case-baseline\.json is then dealt again by the one who keeps that file, and not by a lane: node tools\/by-case\.mjs --deal /);
  // (what the files hold fewer is not offered for tightening while a file is over: it is the room a deal needs)
  assert.match(words[words.length - 2], /^fewer than allowed \(2 places\): a deal gives this room to the files the places went to; --tighten takes out what is left of it, and lowers nothing of a kind while a file is over in it$/);
  assert.deepEqual([overSums(told(2)), overSums(told(1)), overSums(told(0, [])), overSums(renamed)], [{ fresh: 0, moved: 2 }, { fresh: 1, moved: 1 }, { fresh: 2, moved: 0 }, { fresh: 2, moved: 0 }]);
  assert.ok(!words.some((l) => /^NEW|^OR MOVED|could not be told/.test(l)) && words.includes('      all 2 stand on lines that left src/old.js: moved, not new'), words.join('\n'));
  // one of the two moved: one is NEW and one MOVED. Git was asked, so no question is put of the new one
  const half = report(told(1));
  assert.equal(half[0], `${start}1 of them NEW and 1 moved into a file that may not hold them; 2 fewer than allowed in other lines`);
  assert.deepEqual(half.slice(1, 3).map((l) => l.split(/[:)]/)[0]), ['NEW (1 place', 'MOVED (1 place']);
  assert.ok(!half.some((l) => /^OR MOVED/.test(l)) && half.includes('      1 of these 2 places stands on a line that left src/old.js: moved, not new'), half.join('\n'));
  // (and of the other one, that git did not find it leaving: the ways a line that moved reads so, and what a lane does)
  assert.ok(half.includes(`      the other 1 place: git shows no line of it leaving a file that now holds fewer than it may: by that it is new. ${CAUSES}`), half.join('\n'));
  // git was asked and no line left another file: both are new, it says that it looked, and it names no file whose
  // room only an earlier change left (while lanes take places out, files under their line are the rule)
  const none = report(told(0, []));
  assert.ok(none[0] === blind[0] && /^NEW \(2 places\)/.test(none[1]) && !none.some((l) => /^OR MOVED|^MOVED/.test(l)), none.join('\n'));
  assert.ok(none.includes(`      git shows none of these lines leaving a file that now holds fewer than it may: by that they are new. ${CAUSES}`), none.join('\n'));
  // what is over is counted as new first: a file with room for two takes in two moved lines and a new one
  const room = compare(census({ 'src/a.js': 'p(isPhone);\nq(isPhone);\nr(isPhone);\n', 'src/b.js': '' }), { files: { 'src/a.js': { print: 0, device: 2, chart: 0 }, 'src/b.js': { print: 0, device: 2, chart: 0 } } });
  const roomy = (moved) => report({ ...room, over: [{ ...room.over[0], lines: byLine(room.over[0].places), told: 'git', since: null, moved, from: moved ? ['src/b.js'] : [] }] });
  assert.match(roomy(2)[0], /: 1 of them NEW; 2 fewer than allowed in other lines$/);
  assert.match(roomy(3)[0], /: 1 moved into a file that may not hold them; 2 fewer than allowed in other lines$/);
  assert.ok(roomy(3).includes('      all 3 stand on lines that left src/b.js: moved, not new') && roomy(2).includes('      2 of these 3 places stand on lines that left src/b.js: moved, not new'));
  // a single place
  const single = compare(census({ 'src/new.js': 'x(isPhone);\n' }), { files: { 'src/old.js': { print: 0, device: 1, chart: 0 } } });
  assert.ok(report({ ...single, over: [{ ...single.over[0], lines: byLine(single.over[0].places), told: 'git', since: null, moved: 1, from: ['src/old.js'] }] }).includes('      it stands on a line that left src/old.js: moved, not new'));
  // a place added where nothing of its kind is under: no question of a move, and nothing is said of one
  const plain = report(compare(census({ 'src/a.js': 'isPhone; isPhone;' }), { files: { 'src/a.js': { print: 0, device: 1, chart: 0 }, 'src/b.js': { print: 2, device: 0, chart: 0 } } }));
  assert.ok(/: 1 of them NEW; 2 fewer than allowed in other lines$/.test(plain[0]) && !plain.some((l) => /MOVED|git shows none/.test(l)), plain.join('\n'));
});

test('tightening lowers a number to today\'s count, takes out a file left with none, and never raises one or names a new file', () => {
  const t = tighten(ALLOWS, census(SOME));
  assert.deepEqual(t.files, { 'src/a.js': { print: 0, device: 1, chart: 1 }, 'src/b.js': { print: 1, device: 0, chart: 0 } });
  // (the first count is kept; the words of "about" are the tool's of today, so that the file says what the tool does)
  assert.deepEqual([t.about, t.recorded], [ABOUT, ALLOWS.recorded]);
  assert.deepEqual(tighten(t, census(SOME)), t, 'a second time changes nothing');
  // a named file that became the plan's is no engine's any more
  assert.deepEqual(tighten({ files: { 'src/plan-frame.js': { print: 1, device: 2, chart: 1 } } }, census({ 'src/plan-frame.js': SOME['src/plan-frame.js'] })).files, {});
  // while a file is over in a kind, no number of that kind is lowered, in any file: the room may be what its places left.
  // Here device is over in src/a.js and src/fresh.js, so src/gone.js keeps its device and loses its chart
  const held = { files: { ...ALLOWS.files, 'src/gone.js': { print: 0, device: 4, chart: 1 }, 'src/b.js': { print: 1, device: 3, chart: 0 } } };
  assert.deepEqual(tighten(held, census(SOME)).files, { 'src/a.js': { print: 0, device: 1, chart: 1 }, 'src/b.js': { print: 1, device: 3, chart: 0 }, 'src/gone.js': { print: 0, device: 4, chart: 0 } });
  assert.deepEqual(tighten(held, census({ ...SOME, 'src/a.js': 'isPhone', 'src/fresh.js': '' })).files, { 'src/a.js': { print: 0, device: 1, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 } }, 'and once nothing is over, all of it is');
  // whatever the counts are, no number of the result is above the one before, and no file is new
  for (const texts of [SOME, {}, { 'src/a.js': 'isPhone '.repeat(50), 'src/zz.js': "chart === 'uhp'" }]) {
    const next = tighten(ALLOWS, census(texts));
    for (const [file, a] of Object.entries(next.files)) for (const kind of KINDS) assert.ok(ALLOWS.files[file] && a[kind] <= ALLOWS.files[file][kind], `${file} ${kind}`);
  }
  // a number that a hand wrote wrong (less than none, not whole, no number) allows nothing more for it, and is written whole
  const odd = { files: { 'src/a.js': { print: -3, device: 1.9, chart: 'two' }, 'src/b.js': { print: 1 } } };
  assert.deepEqual(compare(census(SOME), odd).over.map((o) => [o.file, o.kind, o.now, o.allowed]), [['src/a.js', 'device', 2, 1], ['src/a.js', 'chart', 1, 0], ['src/fresh.js', 'device', 1, 0]]);
  assert.deepEqual(tighten(odd, census(SOME)).files, { 'src/a.js': { print: 0, device: 1, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 } });
  assert.match(baselineText(odd), /"src\/a\.js": +\{ "print": {3}0, "device": {3}1, "chart": {3}0 \},/);
});

test('a deal gives every file today\'s count, names the file places came to and drops the one they left; it adds nothing, and says which kind would rise', () => {
  // src/old.js is src/new.js now, one of the three device places of src/a.js went to src/b.js, and src/c.js lost a chart
  const before = { about: 'x', recorded: { total: 9 }, files: { 'src/old.js': { print: 0, device: 2, chart: 0 }, 'src/a.js': { print: 1, device: 3, chart: 0 }, 'src/b.js': { print: 0, device: 1, chart: 0 }, 'src/c.js': { print: 0, device: 0, chart: 2 } } };
  const texts = { 'src/new.js': 'x(isPhone); y(isPhone);', 'src/a.js': "print === 'jets'; isPhone; isPhone", 'src/b.js': 'isPhone; isTablet', 'src/c.js': "chart === 'uhp'", 'src/plan-frame.js': 'isPhone; isPhone', 'src/clean.js': '' };
  const now = census(texts);
  assert.deepEqual([sumsOf(before), sumsOf({ files: {} }), sumsOf(null)], [{ print: 1, device: 6, chart: 2, all: 9 }, { print: 0, device: 0, chart: 0, all: 0 }, { print: 0, device: 0, chart: 0, all: 0 }]);
  assert.deepEqual(compare(now, before).over.map((o) => [o.file, o.kind, o.now, o.allowed]), [['src/b.js', 'device', 2, 1], ['src/new.js', 'device', 2, 0]]);
  const d = deal(before, now);
  assert.deepEqual(d.rose, []);
  // engine files that hold a place, and no other: not the plan's file, not an empty one, not the one that is gone
  assert.deepEqual(d.baseline.files, { 'src/a.js': { print: 1, device: 2, chart: 0 }, 'src/b.js': { print: 0, device: 2, chart: 0 }, 'src/c.js': { print: 0, device: 0, chart: 1 }, 'src/new.js': { print: 0, device: 2, chart: 0 } });
  assert.deepEqual([d.baseline.about, d.baseline.recorded], [ABOUT, before.recorded]);
  assert.deepEqual(sumsOf(d.baseline), { print: 1, device: 6, chart: 1, all: 8 });
  for (const kind of KINDS) assert.ok(sumsOf(d.baseline)[kind] <= sumsOf(before)[kind], kind);
  const v = compare(now, d.baseline);
  assert.deepEqual([v.over, v.under, v.now, v.allowed], [[], [], { print: 1, device: 6, chart: 1, all: 8 }, { print: 1, device: 6, chart: 1, all: 8 }]);
  assert.deepEqual(deal(d.baseline, now), { baseline: d.baseline, rose: [] }, 'a second time changes nothing');
  // one place more than moved: the device's sum would rise, so this deal is not to be written. Room in another kind is no room for it
  const more = deal(before, census({ ...texts, 'src/b.js': 'isPhone; isTablet; isIOS' }));
  assert.deepEqual(more.rose, [{ kind: 'device', holds: 7, allowed: 6 }]);
  assert.deepEqual(deal(before, census({ ...texts, 'src/c.js': "chart === 'uhp'; chart === 'disc'; chart === 'klein'; print === 'fluid'" })).rose, [{ kind: 'print', holds: 2, allowed: 1 }, { kind: 'chart', holds: 3, allowed: 2 }]);
  // held to another baseline than the one that is dealt (an earlier commit's)
  assert.deepEqual(deal({ files: {} }, now, before).rose, []);
  assert.deepEqual(deal(before, now, { files: {} }).rose.map((r) => [r.kind, r.holds, r.allowed]), [['print', 1, 0], ['device', 6, 0], ['chart', 1, 0]]);
  // tightening in the same state lowers nothing of the device, where files are over, and the chart that is only under
  assert.deepEqual(tighten(before, now).files, { ...before.files, 'src/c.js': { print: 0, device: 0, chart: 1 } });
});

test('a baseline set against an earlier one (--since): a sum that is higher is raised, and so is a number that is higher and above what its file holds; what the command writes never is', () => {
  // (the review of Sun 13 Dec 2026, S2: a number raised by hand passed while no kind's sum went past the first count)
  const then = { files: { 'src/a.js': { print: 1, device: 3, chart: 0 }, 'src/b.js': { print: 0, device: 1, chart: 0 }, 'src/old.js': { print: 0, device: 2, chart: 0 } } };
  const texts = { 'src/a.js': "print === 'jets'; isPhone; isPhone", 'src/b.js': 'isPhone; isTablet', 'src/new.js': 'x(isPhone); y(isPhone);', 'src/plan-frame.js': 'isPhone' };
  const c = census(texts), none = { sums: [], files: [] };
  // what the command writes: the same, tightened, dealt (a file newly named at its count, one named no more), and
  // tightened again after the tree lost places
  assert.deepEqual(raisedSince(then, then, c), none);
  assert.deepEqual(raisedSince(tighten(then, c), then, c), none);
  const dealt = deal(then, c);
  assert.deepEqual(dealt.rose, []);
  assert.deepEqual(Object.keys(dealt.baseline.files), ['src/a.js', 'src/b.js', 'src/new.js']);
  assert.deepEqual(raisedSince(dealt.baseline, then, c), none);
  const fewer = census({ ...texts, 'src/b.js': 'isPhone' });
  assert.deepEqual(raisedSince(tighten(dealt.baseline, fewer), then, fewer), none);
  // a hand: a number raised above what its file holds (b.js holds 2: 3 is room no deal gave), with a sum that is not higher
  const hand = { files: { ...then.files, 'src/b.js': { print: 0, device: 3, chart: 0 }, 'src/old.js': { print: 0, device: 0, chart: 0 } } };
  assert.deepEqual(raisedSince(hand, then, c), { sums: [], files: [{ file: 'src/b.js', kind: 'device', allowed: 3, then: 1, named: true, holds: 2 }] });
  // a file newly named by a hand, above what it holds, and a sum that is higher
  const named = { files: { ...then.files, 'src/new.js': { print: 0, device: 3, chart: 0 } } };
  assert.deepEqual(raisedSince(named, then, c), { sums: [{ kind: 'device', allowed: 9, then: 6 }], files: [{ file: 'src/new.js', kind: 'device', allowed: 3, then: 0, named: false, holds: 2 }] });
  // a sum that is higher, though each number stands at what its file holds (a place added, and the line raised to it)
  const added = census({ ...texts, 'src/b.js': 'isPhone; isTablet; isIOS; isAndroid' });
  assert.deepEqual(raisedSince({ files: { ...then.files, 'src/b.js': { print: 0, device: 4, chart: 0 } } }, then, added), { sums: [{ kind: 'device', allowed: 9, then: 6 }], files: [] });
  // the plan's file holds nothing for the count: a number written for it is above what it holds
  assert.deepEqual(raisedSince({ files: { ...then.files, 'src/old.js': { print: 0, device: 1, chart: 0 }, 'src/plan-frame.js': { print: 0, device: 1, chart: 0 } } }, then, c).files.map((x) => [x.file, x.holds]), [['src/plan-frame.js', 0]]);
  // an earlier baseline that is none names nothing: every number of today is above it, and the sums too
  assert.deepEqual(raisedSince(then, null, census({})).sums.map((x) => x.kind), ['print', 'device']);
  // in words
  assert.deepEqual(sinceWords({ commit: 'HEAD', asked: false, why: 'there is no git' }), ['since HEAD: not asked: there is no git']);
  assert.deepEqual(sinceWords({ commit: 'origin/main', asked: true, at: 'abc1234', raised: none }), ['since origin/main (read at abc1234, the commit this tree and it both come from): no number of test/by-case-baseline.json was raised']);
  const said = sinceWords({ commit: 'HEAD', asked: true, at: 'HEAD', raised: raisedSince(named, then, c) });
  assert.match(said[0], /^RAISED since HEAD: test\/by-case-baseline\.json allows more than it did there\. .*git checkout HEAD -- test\/by-case-baseline\.json/);
  assert.deepEqual(said.slice(1), ['  - device: 9 in all its files, and 6 there', '  - src/new.js, device: 3, and the file not named there; the file holds 2']);
});

test('two branches that tightened apart are put together by the lower number of each, whichever side is read first', () => {
  const start = firstBaseline(census({ 'src/a.js': 'isPhone; isPhone; isPhone', 'src/b.js': "print === 'jets'; print === 'fluid'", 'src/c.js': "chart === 'uhp'" }), { at: '2026-12-13', build: 'abc1234' });
  const mine = { 'src/a.js': 'isPhone', 'src/b.js': "print === 'jets'; print === 'fluid'", 'src/c.js': "chart === 'uhp'" };      // one branch took two places out of a.js
  const theirs = { 'src/a.js': 'isPhone; isPhone; isPhone', 'src/b.js': "print === 'jets'", 'src/c.js': '' };                     // the other one out of b.js, and all of c.js
  const [a, b] = [tighten(start, census(mine)), tighten(start, census(theirs))];
  const both = lowerOf(a, b);
  assert.deepEqual(both.files, { 'src/a.js': { print: 0, device: 1, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 } });
  assert.deepEqual(lowerOf(b, a), both);
  assert.deepEqual([both.about, both.recorded], [start.about, start.recorded]);
  for (const side of [a, b]) for (const [file, row] of Object.entries(both.files)) for (const kind of KINDS) assert.ok(row[kind] <= side.files[file][kind], `${file} ${kind}`);
  // (where the lower number of every kind is none, the file is named no more)
  assert.deepEqual(lowerOf({ files: { 'src/a.js': { print: 0, device: 2, chart: 0 } } }, { files: { 'src/a.js': { print: 1, device: 0, chart: 0 } } }).files, {});
  // the merged tree holds what each took out, and nothing is over
  const merged = { 'src/a.js': mine['src/a.js'], 'src/b.js': theirs['src/b.js'], 'src/c.js': theirs['src/c.js'] };
  assert.deepEqual([compare(census(merged), both).over, compare(census(merged), both).slack], [[], 0]);
  // a place that one branch added where the other had taken places out is over then, though each branch alone was within its own baseline
  const added = compare(census({ ...merged, 'src/a.js': 'isPhone; isTablet' }), both);
  assert.deepEqual(added.over.map((o) => [o.file, o.kind, o.now, o.allowed]), [['src/a.js', 'device', 2, 1]]);
  assert.deepEqual(compare(census({ ...theirs, 'src/a.js': 'isPhone; isTablet' }), b).over, []);

  // the same out of a file that git left with both sides in it
  const [ta, tb] = [baselineText(a).split('\n'), baselineText(b).split('\n')];
  const head = ta.slice(0, 4), tail = ta.slice(-3);
  assert.deepEqual([tb.slice(0, 4), tb.slice(-3)], [head, tail]);
  const marked = (base) => [...head, '<<<<<<< HEAD', ...ta.slice(4, -3), ...(base ? ['||||||| 1a2b3c4', ...baselineText(start).split('\n').slice(4, -3)] : []), '=======', ...tb.slice(4, -3), '>>>>>>> lane', ...tail].join('\n');
  for (const base of [false, true]) {
    const two = sidesOf(marked(base));
    assert.deepEqual([two.ours, two.theirs], [baselineText(a), baselineText(b)]);
    assert.deepEqual(lowerOf(JSON.parse(two.ours), JSON.parse(two.theirs)), both);
    assert.deepEqual(sidesOf(marked(base).replace(/\n/g, '\r\n')).theirs.replace(/\r/g, ''), baselineText(b));
  }
  // no marks, or marks out of their order: not the two sides of a merge
  for (const text of [baselineText(a), '', '=======\n', '<<<<<<< HEAD\n{}\n', '<<<<<<< HEAD\n{}\n>>>>>>> lane\n', '{}\n=======\n{}\n>>>>>>> lane\n', '<<<<<<< HEAD\n<<<<<<< HEAD\n=======\n>>>>>>> lane\n']) assert.equal(sidesOf(text), null, JSON.stringify(text.slice(0, 40)));
});

test('the baseline as text: one file to a line in the order of their names, and a file that leaves moves no other line', () => {
  const b = firstBaseline(census({ ...SOME, 'src/a-file-with-quite-a-long-name-of-its-own.js': 'isPhone' }), { at: '2026-12-13', build: 'abc1234' });
  const text = baselineText(b), lines = text.split('\n');
  assert.deepEqual(JSON.parse(text), b);
  assert.deepEqual(lines.filter((l) => l.startsWith('  "src/')).map((l) => l.split('"')[1]), Object.keys(b.files).sort());
  assert.ok(lines.includes('  "src/a.js":                         { "print":   0, "device":   2, "chart":   1 },'), text);
  const less = { ...b, files: { ...b.files } };
  delete less.files['src/a-file-with-quite-a-long-name-of-its-own.js'];
  const kept = baselineText(less).split('\n');
  for (const l of kept) assert.ok(lines.includes(l), `a line changed: ${l}`);
  assert.equal(kept.length, lines.length - 1);
  assert.deepEqual(JSON.parse(baselineText({ files: {} })), { about: '', recorded: {}, files: {} });
  // in whatever order a hand or a merge left the files, they are written in the order of their names
  const mixed = baselineText({ files: { 'src/b.js': { print: 1, device: 0, chart: 0 }, 'src/a.js': { print: 0, device: 2, chart: 0 }, 'src/ab.js': { print: 0, device: 0, chart: 3 } } });
  assert.deepEqual(mixed.split('\n').filter((l) => l.startsWith('  "src/')).map((l) => l.split('"')[1]), ['src/a.js', 'src/ab.js', 'src/b.js']);
});

test('the new lines: what an earlier version of the file does not hold; a line that only moved is not new', () => {
  const then = placesOf('a(isPhone);\nb(isPhone);\nc(gpuClass);\n').device;
  const now = placesOf("// moved about\nb(isPhone);\nc(gpuClass);\n    a(isPhone);\nif (gpuClass === 'tablet_high') d();\nb(isPhone);\n").device;
  assert.deepEqual(byLine(newPlaces(now, then)), [
    { line: 5, n: 2, asks: ['gpuClass', 'tablet_high'], text: "if (gpuClass === 'tablet_high') d();" },
    { line: 6, n: 1, asks: ['isPhone'], text: 'b(isPhone);' },                    // of two lines alike, the later one
  ]);
  assert.deepEqual(newPlaces(now, now), []);
  assert.deepEqual(newPlaces(now, []).length, now.length);
  assert.deepEqual(newPlaces([], then), []);
  // a new line that asks what an old line asks is told by its words, wherever it stands: before the old one, or between
  const one = (text) => byLine(newPlaces(placesOf(text).device, then)).map((l) => [l.line, l.text]);
  assert.deepEqual(one('z(isPhone);\na(isPhone);\nb(isPhone);\nc(gpuClass);\n'), [[1, 'z(isPhone);']]);
  assert.deepEqual(one('a(isPhone);\nz(gpuClass);\nb(isPhone);\nc(gpuClass);\n'), [[2, 'z(gpuClass);']]);
  // a line that was changed is new, and the line it was is no longer there to answer for it
  assert.deepEqual(one('a(isPhone, 1);\nb(isPhone);\nc(gpuClass);\n'), [[1, 'a(isPhone, 1);']]);
  assert.deepEqual(why('src/a.js', placesOf("x;\nif (isPhone && chart === 'uhp' && isPhone) {}\n"), { allowed: { print: 0, device: 2, chart: 1 } }), [
    'src/a.js: 3 places on 1 line (print 0, device 2, chart 1); the baseline allows print 0, device 2, chart 1',
    "     2  device  isPhone ×2              if (isPhone && chart === 'uhp' && isPhone) {}",
    "     2  chart   uhp                     if (isPhone && chart === 'uhp' && isPhone) {}",
  ]);
  // what stands beside the count: the plan's files are no one's, a file the baseline does not name may hold none, and with no baseline read nothing is said
  assert.match(why('src/plan-frame.js', placesOf('isPhone'))[0], /^src\/plan-frame\.js: 1 place on 1 line \(print 0, device 1, chart 0\); the plan: counted against no one$/);
  assert.match(why('src/a.js', placesOf('isPhone'))[0], /; the baseline does not name it: it may hold none$/);
  assert.match(why('src/a.js', placesOf('isPhone'), { judged: false })[0], /^src\/a\.js: 1 place on 1 line \(print 0, device 1, chart 0\)$/);
  assert.deepEqual(why('src/a.js', placesOf('x')), ['src/a.js: 0 places on 0 lines (print 0, device 0, chart 0)']);
});

// -------------------------------------------------------------------------- that it refuses: a place is planted
const PLANT = { device: "if (gpuClass === 'tablet_high') {}", print: "if (print === 'jets') {}", chart: "if (chart === 'uhp') {}" };

test('a place added to any file of src/, of any kind, is refused and named by its line; the same in the plan is not', () => {
  // (the baseline here is today's own count of every file, so that one place more anywhere is one too many,
  //  whatever the repository's baseline still leaves to tighten)
  const texts = srcHere(), today = census(texts), exact = firstBaseline(today), even = compare(today, exact);
  assert.ok(texts.length > 0 && even.over.length === 0 && even.slack === 0);
  const planted = (text) => `${text}\n${PLANT.device}\n${PLANT.print}\n${PLANT.chart}\n`;
  /** The same three lines in a file of the plan: counted apart, and nothing is refused. */
  const inThePlan = (file, text) => {
    const v = compare({ read: today.read, files: { ...today.files, [file]: placesOf(planted(text)) } }, exact);
    assert.deepEqual([v.over, v.now.all - even.now.all, v.plan.all - even.plan.all], [[], 0, 4], file);
  };
  let refused = 0;
  for (const [file, text] of texts) {
    if (isPlan(file)) { inThePlan(file, text); continue; }
    const spoiled = planted(text), at = (kind) => spoiled.split('\n').lastIndexOf(PLANT[kind]) + 1;
    const c = { read: today.read, files: { ...today.files, [file]: placesOf(spoiled) } }, was = countsOf(today.files[file]);
    const v = compare(c, exact);
    assert.deepEqual(v.over.map(({ places, ...o }) => o), KINDS.map((kind) => ({ file, kind, now: was[kind] + (kind === 'device' ? 2 : 1), allowed: was[kind], named: was.all > 0 })), file);
    assert.deepEqual([v.now.all - even.now.all, v.plan.all - even.plan.all, v.excess], [4, 0, 4], file);
    for (const o of v.over) {
      const fresh = byLine(newPlaces(o.places, today.files[file][o.kind]));
      assert.deepEqual(fresh.map((l) => [l.line, l.n, l.text]), [[at(o.kind), o.kind === 'device' ? 2 : 1, PLANT[o.kind]]], `${file}, ${o.kind}`);
    }
    assert.match(report(v).join('\n'), new RegExp(`  - ${file.replace(/[.]/g, '\\.')}, device: ${was.device + 2} places, `));
    assert.deepEqual(tighten(exact, c), exact, `${file}: tightening raised a number`);
    refused += 1;
  }
  assert.equal(refused, texts.filter(([file]) => !isPlan(file)).length);
  // (and in a plan file that is not there yet, whichever of them the tree already has)
  for (const file of ['src/plan-frame.js', 'src/plan-of-this-test.js', 'src/device-profile.js']) inThePlan(file, (texts.find(([f]) => f === file) || [file, ''])[1]);
});

// ---------------------------------------------------------------------------------------------- the command
const TREE = {
  'src/a.js': 'const isPhone = innerWidth < 500;\nexport const dpr = isPhone ? 1 : 2;\n',                                            // device 2
  'src/b.js': "export const thick = (print) => (print === 'jets' ? 2 : 1);\nexport const flat = (chart) => chart !== 'uhp';\n",       // print 1, chart 1
  'src/clean.js': 'export const one = 1;\n',
  'src/plan-frame.js': "export const painter = (s) => (s.print === 'fluid' && s.gpuClass === 'mobile_low' ? 'reproj' : s.chart === 'klein' ? '2d' : 'domain-gl');\n",   // the plan: 4
  'src/device-profile.js': 'export const profile = (ua) => ({ isTablet: /iPad/.test(ua) });\n',                                      // the plan: 1
  'src/vendor/v.js': "export const v = isPhone && print === 'jets';\n",                                                              // not read
  // the geo worker's bundle, which the build writes itself: a plan's frozen table has reached it, device words and all. Not read
  'src/geo-worker-data.js': '// geo-worker-data.js — GENERATED by tools/build-geo-worker.mjs from src/geo-worker.js.\nexport const GEO_WORKER_SOURCE = "var K=Object.freeze({simRes:{reads:[\\"dev.isPhone\\",\\"dev.gpuClass\\"],odd:\\"the isPhone arm repeats the default on mobile_low\\"}});";\n',
  'src/odd.js/inner.js': 'isPhone\n',                                                                                                // a folder, whatever its name
  'src/notes.txt': 'isPhone\n',
  'src/.kept-by-an-editor.js': 'isPhone\n',
  'src/page.template.html': '<script>if (isPhone) {}</script>\n',
};
const SPOIL = "if (gpuClass === 'tablet_high') scale = 0.5;";

/** A small tree of its own in a folder that is no repository until `git init`, and the command run on it. */
function scratch(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'by-case-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // (git is asked nothing of the repository this test runs in, nor of the person's own settings)
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CEILING_DIRECTORIES: path.dirname(dir), GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
  for (const [f, s] of Object.entries(TREE)) put(f, s);
  const tool = (...a) => spawnSync(process.execPath, [TOOL, '--root', dir, ...a], { encoding: 'utf8', env });
  const json = (...a) => { const r = tool('--json', ...a); assert.ok(r.stdout, r.stderr); return { status: r.status, ...JSON.parse(r.stdout) }; };
  const git = (...a) => { const r = spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const baseline = () => fs.readFileSync(path.join(dir, 'test', 'by-case-baseline.json'), 'utf8');
  return { dir, env, put, tool, json, git, baseline, read: (f) => fs.readFileSync(path.join(dir, f), 'utf8'), rm: (f) => fs.rmSync(path.join(dir, f)) };
}

test('the command on a small tree: the first baseline, the table, a place added, a new file, and tightening', (t) => {
  const s = scratch(t);
  const init = s.tool('--init');
  assert.equal(init.status, 0, init.stderr);
  assert.match(init.stdout, /^test\/by-case-baseline\.json: 4 places in 2 files \(print 1, device 2, chart 1\)$/m);
  const first = s.baseline();
  // src/*.js only: not src/vendor, not a folder, not another kind of file, not what the build writes itself, and not the plan
  assert.deepEqual(JSON.parse(first).files, { 'src/a.js': { print: 0, device: 2, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 1 } });
  assert.equal(baselineText(JSON.parse(first)), first);
  const again = s.tool('--init');
  assert.ok(again.status === 2 && /never raised/.test(again.stderr) && s.baseline() === first, 'a second --init is refused and writes nothing');
  const plain = s.tool();
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /^src\/a\.js +\. +2 +\. +2$/m);
  assert.match(plain.stdout, /^the engines, 2 files of 5 +1 +2 +1 +4$/m);
  assert.match(plain.stdout, /^the baseline allows +1 +2 +1 +4$/m);
  assert.match(plain.stdout, /^src\/plan-frame\.js +1 +2 +1 +4$/m);
  assert.match(plain.stdout, /^the plan's share: 5 of 9 places \(56%\)$/m);
  assert.match(plain.stdout, /^not read: src\/vendor, and the files the build writes itself \(cards-data\.js, famous-data\.js, geo-worker-data\.js, play-cache-data\.js, surface-worker-data\.js\)$/m);
  assert.match(plain.stdout, /^by-case: 4 places in 2 files of src\/ ask which print, chart or device it is: as many as test\/by-case-baseline\.json allows$/m);

  // a place is added. This folder is no repository, so which line is new cannot be told: each is listed
  s.put('src/a.js', `${TREE['src/a.js']}${SPOIL}\n`);
  const over = s.tool();
  assert.equal(over.status, 1, over.stdout);
  assert.match(over.stdout, /^src\/a\.js +\. +4 +\. +4 +NEW: device \+2$/m);
  assert.match(over.stdout, /: 2 of them NEW$/m);
  assert.match(over.stdout, /^ {2}- src\/a\.js, device: 4 places, the baseline allows 2$/m);
  assert.match(over.stdout, /could not be told/);
  assert.ok(over.stdout.includes(`      line 3, 2 places (gpuClass, tablet_high): ${SPOIL}`) && over.stdout.includes('      line 1 (isPhone): const isPhone = innerWidth < 500;'), over.stdout);
  // the same where there is no git to ask at all
  const bare = spawnSync(process.execPath, [TOOL, '--root', s.dir], { encoding: 'utf8', env: { ...s.env, PATH: s.dir } });
  assert.ok(bare.status === 1 && bare.stdout === over.stdout, bare.stderr);
  // a file the baseline does not name may hold none: every line of it is new
  s.put('src/c.js', "// the disc\nexport const round = (chart) => chart === 'disc';\n");
  const two = s.json();
  assert.deepEqual([two.status, two.excess, two.over[1]], [1, 3, { file: 'src/c.js', kind: 'chart', now: 1, allowed: 0, named: false, lines: [{ line: 2, n: 1, asks: ['disc'], text: "export const round = (chart) => chart === 'disc';" }], told: 'all', since: null }]);
  assert.ok(two.report.includes('  - src/c.js, chart: 1 place, and the baseline does not name the file: it may hold none'), two.report.join('\n'));
  // tightening while a file is over raises nothing and names no file
  const held = s.tool('--tighten');
  assert.ok(held.status === 1 && s.baseline() === first && /nothing to tighten/.test(held.stdout), held.stdout);

  // the places taken out again, and one more: a pass, and it says how many can be tightened
  s.put('src/a.js', TREE['src/a.js']);
  s.rm('src/c.js');
  s.put('src/b.js', "export const thick = (print) => (print === 'jets' ? 2 : 1);\n");
  const fewer = s.tool();
  assert.equal(fewer.status, 0, fewer.stdout);
  assert.match(fewer.stdout, /: 1 fewer than test\/by-case-baseline\.json allows; the one who keeps that file takes them out of it \(node tools\/by-case\.mjs --tighten\), and a lane leaves it as it is$/m);
  assert.match(fewer.stdout, /^ {2}- src\/b\.js, chart: 0 places, the baseline allows 1$/m);
  assert.equal(s.baseline(), first, 'a run without --tighten writes nothing');
  const tight = s.tool('--tighten');
  assert.ok(tight.status === 0 && /1 place taken out in 1 file; it allows 3 now$/m.test(tight.stdout), tight.stdout);
  assert.deepEqual(JSON.parse(s.baseline()).files, { 'src/a.js': { print: 0, device: 2, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 } });
  // a file that is gone loses its line; the other's line is as it was, and so is the first count
  s.rm('src/b.js');
  assert.equal(s.tool('--tighten').status, 0);
  assert.deepEqual(JSON.parse(s.baseline()).files, { 'src/a.js': { print: 0, device: 2, chart: 0 } });
  const line = (text) => text.split('\n').find((l) => l.includes('"src/a.js"')).replace(/,$/, '');
  assert.equal(line(s.baseline()), line(first));
  assert.deepEqual(JSON.parse(s.baseline()).recorded, JSON.parse(first).recorded);
  // a baseline written by hand, with a file named twice and a line of none written as null, is written again and
  // raised nowhere; the file with no place loses its line and is not counted among the files a place was taken out of
  fs.writeFileSync(path.join(s.dir, 'test', 'by-case-baseline.json'), '{"about":"","recorded":{},"files":{"src/a.js":{"print":0,"device":9,"chart":0},\n"src/a.js":{"device":7},"src/none.js":null}}');
  const byHand = s.tool('--tighten');
  assert.ok(byHand.status === 0 && /: 5 places taken out in 1 file; it allows 2 now$/m.test(byHand.stdout), byHand.stdout + byHand.stderr);
  assert.deepEqual([JSON.parse(s.baseline()).files, JSON.parse(s.baseline()).about], [{ 'src/a.js': { print: 0, device: 2, chart: 0 } }, ABOUT]);
  assert.equal(baselineText(JSON.parse(s.baseline())), s.baseline());

  // --why: each counted line of a file, by any of its names (once, however often it is named), and it may be given again
  const w = s.tool('--why', 'src/a.js', '--why', 'a.js', '--why', path.join(s.dir, 'src', 'a.js'), '--why', 'plan-frame.js');
  const block = ['src/a.js: 2 places on 2 lines (print 0, device 2, chart 0); the baseline allows print 0, device 2, chart 0',
    '     1  device  isPhone                 const isPhone = innerWidth < 500;', '     2  device  isPhone                 export const dpr = isPhone ? 1 : 2;'];
  assert.equal(w.status, 0, w.stderr);
  assert.deepEqual(w.stdout.split('\n').slice(0, 4), [...block, 'src/plan-frame.js: 4 places on 1 line (print 1, device 2, chart 1); the plan: counted against no one']);
  assert.match(w.stdout, /\n\nby-case: 2 places in 1 file of src\/ ask which print, chart or device it is: as many as test\/by-case-baseline\.json allows\n$/);

  // wrong calls end with 2 and say why; a tree with nothing to count is one of them, and not a pass
  for (const [args, said] of [[['--bogus'], /unknown argument --bogus/], [['--why', 'nothing.js'], /not one of the 4 files/], [['--at', 'HEAD', '--tighten'], /--at only counts/], [['--baseline', path.join(s.dir, 'none.json')], /--init makes the first one/],
    // (a file the build writes itself is not read, and asking for it says why)
    [['--why', 'src/geo-worker-data.js'], /^src\/geo-worker-data\.js is written by the build .*the census does not read it/], [['--why', 'geo-worker-data.js'], /^src\/geo-worker-data\.js is written by the build/]]) {
    const r = s.tool(...args);
    assert.ok(r.status === 2 && said.test(r.stderr) && !r.stdout, `${args.join(' ')}: ${r.status} ${r.stderr}`);
  }
  fs.rmSync(path.join(s.dir, 'src'), { recursive: true });
  const none = s.tool();
  assert.ok(none.status === 2 && /nothing was counted/.test(none.stderr), `${none.status} ${none.stderr}`);
  assert.match(spawnSync(process.execPath, [TOOL, '--help'], { encoding: 'utf8' }).stdout, /--tighten +lower the baseline/);
});

test('the command in a repository: the new lines are told from git, with the commit that brought them; --at counts a commit', (t) => {
  if (spawnSync('git', ['--version']).status !== 0) { t.skip('no git on this machine'); return; }
  const s = scratch(t);
  s.git('init', '-q', '-b', 'main');
  assert.equal(s.tool('--init').status, 0);
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  const start = s.git('rev-parse', '--short', 'HEAD');
  // the same as JSON, for another tool
  const j = s.json();
  assert.deepEqual([j.status, j.tree, j.read, j.judged, j.baseline, j.files, j.plan], [0, 'the files here', 5, true, 'test/by-case-baseline.json', JSON.parse(s.baseline()).files,
    { 'src/device-profile.js': { print: 0, device: 1, chart: 0 }, 'src/plan-frame.js': { print: 1, device: 2, chart: 1 } }]);
  assert.deepEqual([j.total, j.planTotal, j.allowed, j.share, j.over, j.under, j.excess, j.slack], [{ print: 1, device: 2, chart: 1, all: 4 }, { print: 1, device: 3, chart: 1, all: 5 }, { print: 1, device: 2, chart: 1, all: 4 }, 5 / 9, [], [], 0, 0]);
  assert.deepEqual(j.rules, { print: RULES.print.source, device: RULES.device.source, chart: RULES.chart.source });

  // a place added and not committed: the one line that the committed file does not hold, though every line moved
  s.put('src/a.js', `// moved about\nexport const dpr = isPhone ? 1 : 2;\n${SPOIL}\nconst isPhone = innerWidth < 500;\n`);
  const fresh = [{ line: 3, n: 2, asks: ['gpuClass', 'tablet_high'], text: SPOIL }];
  const one = s.json('--why', 'all');
  assert.deepEqual([one.status, one.over], [1, [{ file: 'src/a.js', kind: 'device', now: 4, allowed: 2, named: true, lines: fresh, told: 'git', since: null, moved: 0, from: [] }]]);
  assert.deepEqual(one.report.slice(2), ['  - src/a.js, device: 4 places, the baseline allows 2', `      line 3, 2 places (gpuClass, tablet_high): ${SPOIL}`, '      by a change that is not committed yet']);
  // (--why all: every file that holds a place, the plan's too)
  assert.deepEqual(Object.keys(one.places), ['src/a.js', 'src/b.js', 'src/device-profile.js', 'src/plan-frame.js']);
  assert.deepEqual(one.places['src/a.js'].device.map((p) => [p.line, p.asks]), [[2, 'isPhone'], [3, 'gpuClass'], [3, 'tablet_high'], [4, 'isPhone']]);
  // --at counts the commit and not the files here: nothing is judged, nothing is written
  const then = s.json('--at', 'HEAD');
  assert.deepEqual([then.status, then.tree, then.read, then.judged, then.total, then.planTotal.all, then.over, then.allowed], [0, 'HEAD', 5, false, { print: 1, device: 2, chart: 1, all: 4 }, 5, [], null]);
  assert.match(then.report[0], /^by-case: 4 places in 2 files .*nothing is judged$/);

  // committed, together with a new file that holds places of two kinds, and then another commit to a.js: still that
  // line, every line of the new file, and for each of them the commit that brought it
  s.put('src/c.js', "export const round = (chart) => chart === 'disc';\nexport const small = () => isPhone;\n");
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'a commit that adds a case and a file');
  const by = { commit: s.git('rev-parse', '--short', 'HEAD'), subject: 'a commit that adds a case and a file' };
  s.put('src/a.js', `${s.read('src/a.js')}// a word after it\n`);
  s.git('commit', '-q', '-a', '-m', 'a commit after it');
  const two = s.json();
  assert.deepEqual([two.status, two.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.lines.map((l) => l.line), o.told, o.since])], [1, [
    ['src/a.js', 'device', 4, 2, [3], 'git', by],
    ['src/c.js', 'device', 1, 0, [2], 'git', by],
    ['src/c.js', 'chart', 1, 0, [1], 'git', by],
  ]]);
  assert.deepEqual(two.over[0].lines, fresh);
  assert.ok(two.report.includes(`      brought by \`${by.commit}\` a commit that adds a case and a file`), two.report.join('\n'));
  assert.deepEqual(s.json('--at', start).total, { print: 1, device: 2, chart: 1, all: 4 });
  assert.equal(s.tool('--at', 'no-such-commit').status, 2);
  assert.equal(s.git('status', '--porcelain'), '', 'the command left the tree as it was');
});

test('the command with --since: a number a hand raised is refused, before it is committed and after; what --tighten and --deal write is not; a branch is read where it left the commit named', (t) => {
  // (the review of Sun 13 Dec 2026, S2: a number raised by hand passed every check while no kind's sum went past the
  //  first count; --since sets the baseline against a commit's)
  const s = scratch(t);
  assert.equal(s.tool('--init').status, 0);
  // with no repository, nothing is asked, and the verdict is the ratchet's alone
  const blind = s.json('--since', 'HEAD');
  assert.deepEqual([blind.status, blind.since], [0, { commit: 'HEAD', asked: false, why: 'there is no git, or no commit of this tree, to ask' }]);
  assert.equal(blind.report[blind.report.length - 1], 'since HEAD: not asked: there is no git, or no commit of this tree, to ask');
  if (spawnSync('git', ['--version']).status !== 0) { t.diagnostic('no git on this machine'); return; }
  s.git('init', '-q', '-b', 'main');
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  const start = s.baseline(), none = { sums: [], files: [] };
  const clean = s.json('--since', 'HEAD');
  assert.deepEqual([clean.status, clean.since], [0, { commit: 'HEAD', asked: true, at: 'HEAD', raised: none }]);
  assert.match(s.tool('--since', 'HEAD').stdout, /^since HEAD: no number of test\/by-case-baseline\.json was raised$/m);
  // a hand raises a.js's device from 2 to 3: the ratchet alone has nothing to say, --since refuses it, not committed and committed
  const raise = () => s.put('test/by-case-baseline.json', baselineText({ ...JSON.parse(start), files: { ...JSON.parse(start).files, 'src/a.js': { print: 0, device: 3, chart: 0 } } }));
  raise();
  assert.equal(s.tool().status, 0, 'the ratchet alone passes a number raised by hand');
  const hand = s.json('--since', 'HEAD');
  assert.equal(hand.status, 1);
  assert.deepEqual(hand.since.raised, { sums: [{ kind: 'device', allowed: 3, then: 2 }], files: [{ file: 'src/a.js', kind: 'device', allowed: 3, then: 2, named: true, holds: 2 }] });
  assert.match(hand.report.find((l) => /^RAISED/.test(l)), /^RAISED since HEAD: test\/by-case-baseline\.json allows more than it did there\./);
  const text = s.tool('--since', 'HEAD');
  assert.equal(text.status, 1);
  assert.match(text.stdout, /^ {2}- src\/a\.js, device: 3, and 2 there; the file holds 2$/m);
  // --tighten in the same run lowers it to what the file holds: the run judges the baseline it wrote
  const lowered = s.json('--tighten', '--since', 'HEAD');
  assert.deepEqual([lowered.status, lowered.since.raised, s.baseline()], [0, none, start]);
  // the commonest hand (the lane's review, S3): a place added to a file and its line raised to the file's new count. No
  // number stands above what its file holds and no file is named; the kind's sum is higher than there, and that alone
  // refuses it
  s.put('src/a.js', `${TREE['src/a.js']}export const small = () => isPhone;\n`);
  s.put('test/by-case-baseline.json', baselineText({ ...JSON.parse(start), files: { ...JSON.parse(start).files, 'src/a.js': { print: 0, device: 3, chart: 0 } } }));
  assert.equal(s.tool().status, 0, 'the ratchet alone passes a place added with its line raised to the count');
  const added = s.json('--since', 'HEAD');
  assert.deepEqual([added.status, added.since.raised], [1, { sums: [{ kind: 'device', allowed: 3, then: 2 }], files: [] }]);
  const addedText = s.tool('--since', 'HEAD');
  assert.equal(addedText.status, 1);
  assert.match(addedText.stdout, /^RAISED since HEAD: test\/by-case-baseline\.json allows more than it did there\./m);
  assert.match(addedText.stdout, /^ {2}- device: 3 in all its files, and 2 there$/m);
  assert.doesNotMatch(addedText.stdout, /^ {2}- src\//m);
  s.put('src/a.js', TREE['src/a.js']);
  // and its twin: a number raised above what its file holds while the kind's sum stays, because another file lost a
  // place of that kind and was tightened in the same change: the file alone refuses it
  s.put('src/b.js', `${TREE['src/b.js'].split('\n')[1]}\n`);
  s.put('test/by-case-baseline.json', baselineText({ ...JSON.parse(start), files: { ...JSON.parse(start).files, 'src/a.js': { print: 1, device: 2, chart: 0 }, 'src/b.js': { print: 0, device: 0, chart: 1 } } }));
  assert.equal(s.tool().status, 0, 'the ratchet alone passes a number moved by hand to a file that did not gain the place');
  const shifted = s.json('--since', 'HEAD');
  assert.deepEqual([shifted.status, shifted.since.raised], [1, { sums: [], files: [{ file: 'src/a.js', kind: 'print', allowed: 1, then: 0, named: true, holds: 0 }] }]);
  s.put('src/b.js', TREE['src/b.js']);
  s.put('test/by-case-baseline.json', start);
  raise();
  s.git('commit', '-q', '-a', '-m', 'a hand raised a number');
  assert.equal(s.json('--since', 'HEAD').status, 0, 'committed, it is the last commit\'s own: the gate asks it of the commit the landing stands on');
  const gate = s.json('--since', 'HEAD~1');
  assert.deepEqual([gate.status, gate.since.at, gate.since.raised.files.map((x) => x.file)], [1, s.git('rev-parse', '--short=7', 'HEAD~1'), ['src/a.js']]);
  s.git('checkout', '-q', 'HEAD~1', '--', 'test/by-case-baseline.json'); s.git('commit', '-q', '-a', '-m', 'the hand taken back');
  // what the command writes is never raised: a file renamed and dealt (a file newly named at its count), then a place
  // taken out and tightened
  fs.renameSync(path.join(s.dir, 'src/a.js'), path.join(s.dir, 'src/a2.js'));
  assert.equal(s.tool('--deal').status, 0);
  const dealt = s.json('--since', 'HEAD');
  assert.deepEqual([dealt.status, dealt.since.raised], [0, none]);
  assert.deepEqual(Object.keys(JSON.parse(s.baseline()).files), ['src/a2.js', 'src/b.js']);
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'a.js is a2.js, dealt');
  const lane = s.git('rev-parse', 'HEAD');
  // a branch read where it left the commit named: main takes b.js's chart out and tightens; a lane made before that
  // still holds the higher line, and has raised nothing (set against main's own baseline its chart's sum would be higher)
  s.put('src/b.js', `${TREE['src/b.js'].split('\n')[0]}\n`);
  assert.equal(s.tool('--tighten').status, 0);
  s.git('commit', '-q', '-a', '-m', 'main: the chart taken out of b.js, tightened');
  s.git('checkout', '-q', '-b', 'lane', lane);
  const branch = s.json('--since', 'main');
  assert.deepEqual([branch.status, branch.since.at, branch.since.raised], [0, lane.slice(0, 7), none]);
  assert.deepEqual(raisedSince(JSON.parse(s.baseline()), JSON.parse(s.git('show', 'main:test/by-case-baseline.json')), census({ 'src/a2.js': s.read('src/a2.js'), 'src/b.js': s.read('src/b.js') })).sums, [{ kind: 'chart', allowed: 1, then: 0 }]);
  // what cannot be asked: a commit git does not know; with --at or --init
  for (const [args, said] of [[['--since', 'no-such-commit'], /git knows no commit "no-such-commit"/], [['--at', 'HEAD', '--since', 'HEAD'], /--at only counts/], [['--init', '--since', 'HEAD'], /--init makes the first baseline/], [['--since'], /--since needs a value/]]) {
    const r = s.tool(...args);
    assert.ok(r.status === 2 && said.test(r.stderr), `${args.join(' ')}: ${r.status} ${r.stderr}`);
  }
  // a baseline that no commit holds (a trial's, --baseline) has no earlier version to read: not asked
  const trial = path.join(s.dir, 'trial.json');
  fs.writeFileSync(trial, s.baseline());
  const outside = s.json('--baseline', trial, '--since', 'HEAD');
  assert.deepEqual([outside.status, outside.since.asked], [0, false]);
  assert.equal(s.git('status', '--porcelain', '--', 'src', 'test'), '', 'the command left the tree as it was');
});

test('the command where places only moved: a file renamed and a file split are told from a place added, with git and without', (t) => {
  const s = scratch(t), head = 'by-case: 4 places in 2 files of src/ ask which print, chart or device it is: ';
  const moveFile = (from, to) => fs.renameSync(path.join(s.dir, from), path.join(s.dir, to));
  assert.equal(s.tool('--init').status, 0);
  // no repository here yet: a.js is renamed. Its two places count as new, and the words say that moved places are not
  moveFile('src/a.js', 'src/a2.js');
  const blind = s.json();
  assert.deepEqual([blind.status, blind.excess, blind.slack, blind.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.named, o.told, o.moved])], [1, 2, 2, [['src/a2.js', 'device', 2, 0, false, 'all', undefined]]]);
  assert.equal(blind.report[0], `${head}2 of them NEW; 2 fewer than allowed in other lines`);
  assert.match(blind.report[2], /^OR MOVED\? \(device: 2 places over in src\/a2\.js, and 2 fewer than allowed in src\/a\.js\) Places that only moved between files/);
  // a deal adds nothing, and here nothing shows that the two moved: it is refused, and written only on the keeper's word (--all)
  const asInit = s.baseline(), unseen = s.json('--deal');
  assert.deepEqual([unseen.status, s.baseline()], [1, asInit]);
  assert.equal(unseen.dealt, 'test/by-case-baseline.json: NOT dealt again. Of the 2 places that stand over, 2 were not found on a line that left another file: by that they are new, and a deal adds nothing. Take them out. Where git could not be asked, a lane says in its report which places moved, and from where, and --deal --all deals on the word of the one who runs it that every one of them moved.');
  const onWord = s.json('--deal', '--all');
  assert.equal(onWord.status, 0);
  assert.equal(onWord.dealt, 'test/by-case-baseline.json: dealt again: today\'s count for each of 2 files; newly named: src/a2.js; named no more: src/a.js; it allows 4 now, and allowed 4. Of the 2 places that stood over, 0 stood on lines that left another file and 2 did not: they were dealt on the word of the one who ran this that they moved.');
  moveFile('src/a2.js', 'src/a.js');
  assert.equal(s.tool('--deal', '--all').status, 0);
  assert.equal(s.baseline(), asInit, 'moved back and dealt again: the baseline is as it was');
  if (spawnSync('git', ['--version']).status !== 0) { t.diagnostic('no git on this machine: the moves were not told from git'); return; }

  s.git('init', '-q', '-b', 'main');
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  // the same rename, not committed: both lines left src/a.js, so nothing is new. It is refused all the same, until the baseline is dealt again
  moveFile('src/a.js', 'src/a2.js');
  const r1 = s.json();
  assert.deepEqual([r1.status, r1.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.told, o.since, o.moved, o.from])], [1, [['src/a2.js', 'device', 2, 0, 'git', null, 2, ['src/a.js']]]]);
  assert.equal(r1.report[0], `${head}2 moved into a file that may not hold them; 2 fewer than allowed in other lines`);
  assert.match(r1.report[1], /^MOVED \(2 places\): the lines they stand on left another file/);
  assert.ok(r1.report.includes('      all 2 stand on lines that left src/a.js: moved, not new') && !r1.report.some((l) => /^NEW|^OR MOVED/.test(l)), r1.report.join('\n'));
  // committed, and a commit after it: the same, with the commit that brought them
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'a.js is a2.js now');
  const by = { commit: s.git('rev-parse', '--short', 'HEAD'), subject: 'a.js is a2.js now' };
  s.put('src/clean.js', 'export const one = 1; // a word\n'); s.git('commit', '-q', '-a', '-m', 'a commit after it');
  const r2 = s.json();
  assert.deepEqual([r2.status, r2.over.map((o) => [o.file, o.since, o.moved, o.from])], [1, [['src/a2.js', by, 2, ['src/a.js']]]]);
  assert.equal(r2.report[0], r1.report[0]);
  // tightening now would take away the room the places left: it lowers nothing of the kind, and says so
  const before = JSON.parse(s.baseline());
  const held = s.tool('--tighten');
  assert.ok(held.status === 1 && /^test\/by-case-baseline\.json: nothing to tighten; nothing of device was lowered while a file is over in it$/m.test(held.stdout), held.stdout);
  assert.deepEqual(JSON.parse(s.baseline()), before);
  // what the keeper does: --deal. The file the places came to is named and the one they left is named no more; no sum changed
  const d1 = s.tool('--deal');
  assert.equal(d1.status, 0, d1.stdout + d1.stderr);
  assert.match(d1.stdout, /^before the deal:\n {2}by-case: 4 places in 2 files .*: 2 moved into a file that may not hold them; 2 fewer than allowed in other lines\n {2}MOVED \(2 places\)/m);
  assert.match(d1.stdout, /^after it:\nby-case: 4 places in 2 files of src\/ ask which print, chart or device it is: as many as test\/by-case-baseline\.json allows$/m);
  assert.match(d1.stdout, /^test\/by-case-baseline\.json: dealt again: today's count for each of 2 files; newly named: src\/a2\.js; named no more: src\/a\.js; it allows 4 now, and allowed 4\. Of the 2 places that stood over, 2 stood on lines that left another file\.$/m);
  assert.deepEqual(JSON.parse(s.baseline()), { ...before, files: { 'src/a2.js': before.files['src/a.js'], 'src/b.js': before.files['src/b.js'] } });
  assert.equal(baselineText(JSON.parse(s.baseline())), s.baseline());
  const dealtOnce = s.baseline(), again = s.json('--deal');
  assert.deepEqual([again.status, again.dealt, again.before, s.baseline()], [0, 'test/by-case-baseline.json: nothing to deal: every file\'s line is its count of today', undefined, dealtOnce]);
  s.git('commit', '-q', '-a', '-m', 'the baseline dealt again');

  // a file split in two and, in the same change, a case added to another file: b.js keeps its print and its chart goes
  // to b2.js. The chart's line moved; the two places of the added line are new
  const [first, second] = TREE['src/b.js'].split('\n');
  s.put('src/b.js', `${first}\n`); s.put('src/b2.js', `// the half that asks the chart\n  ${second}\n`);
  s.put('src/a2.js', `${s.read('src/a2.js')}${SPOIL}\n`);
  const r3 = s.json();
  assert.deepEqual([r3.status, r3.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.moved, o.from])], [1, [['src/a2.js', 'device', 4, 2, 0, []], ['src/b2.js', 'chart', 1, 0, 1, ['src/b.js']]]]);
  assert.equal(r3.report[0], 'by-case: 6 places in 3 files of src/ ask which print, chart or device it is: 2 of them NEW and 1 moved into a file that may not hold them; 1 fewer than allowed in other lines');
  assert.deepEqual(r3.report.slice(1, 3).map((l) => l.split(':')[0]), ['NEW (2 places)', 'MOVED (1 place)']);
  assert.ok(r3.report.includes('      it stands on a line that left src/b.js: moved, not new') && !r3.report.some((l) => /^OR MOVED|git shows none/.test(l)), r3.report.join('\n'));
  // a deal adds nothing: with the added line in the tree it is refused, and nothing is written
  const no = s.json('--deal');
  assert.deepEqual([no.status, no.excess, no.before, s.baseline()], [1, 3, undefined, dealtOnce]);
  assert.equal(no.dealt, 'test/by-case-baseline.json: NOT dealt again. A deal gives every file today\'s count and adds nothing, and the tree holds more than the baseline allows in all its files: device 4, allowed 2. What was added is taken out first; places that only moved leave each kind\'s sum as it was.');
  // the same split with its line reworded on the way: git cannot tell that it moved, so it reads as new, and its file's
  // line says when a line that moved reads so
  s.put('src/a2.js', s.read('src/a2.js').replace(`${SPOIL}\n`, ''));
  s.put('src/b2.js', "export const flat = (c) => c.chart !== 'uhp';\n");
  const r4 = s.json();
  assert.deepEqual([r4.status, r4.over.map((o) => [o.file, o.kind, o.moved, o.from])], [1, [['src/b2.js', 'chart', 0, []]]]);
  assert.match(r4.report[0], /: 1 of them NEW; 1 fewer than allowed in other lines$/);
  assert.ok(!r4.report.some((l) => /^OR MOVED/.test(l)), r4.report.join('\n'));
  assert.ok(r4.report.includes(`      git shows none of these lines leaving a file that now holds fewer than it may: by that it is new. ${CAUSES}`), r4.report.join('\n'));
  // by that it is new, so a plain deal is refused (git was asked: the ways it does not see a move are named, and not
  // "git could not be asked"); the keeper, who knows that it moved, says so, and it is written: no sum rises
  const d0 = s.json('--deal');
  assert.deepEqual([d0.status, s.baseline()], [1, dealtOnce]);
  assert.equal(d0.dealt, 'test/by-case-baseline.json: NOT dealt again. Of the 1 place that stands over, 1 was not found on a line that left another file: by that it is new, and a deal adds nothing. Take it out. Where the move reworded the line, or took it out of its file in a commit before the one that brought it in (a move made in two commits, taken out first), a lane says in its report which places moved, and from where, and --deal --all deals on the word of the one who runs it that every one of them moved.');
  const d2 = s.json('--deal', '--all');
  assert.equal(d2.status, 0);
  assert.equal(d2.dealt, 'test/by-case-baseline.json: dealt again: today\'s count for each of 3 files; newly named: src/b2.js; it allows 4 now, and allowed 4. Of the 1 place that stood over, 0 stood on lines that left another file and 1 did not: it was dealt on the word of the one who ran this that it moved.');
  assert.match(d2.before[0], /: 1 of them NEW; 1 fewer than allowed in other lines$/);
  assert.deepEqual([d2.over, d2.under, d2.report], [[], [], ['by-case: 4 places in 3 files of src/ ask which print, chart or device it is: as many as test/by-case-baseline.json allows']]);
  assert.deepEqual(JSON.parse(s.baseline()).files, { 'src/a2.js': { print: 0, device: 2, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 }, 'src/b2.js': { print: 0, device: 0, chart: 1 } });
  // one thing at a time, and from the files of a tree
  for (const [args, said] of [[['--deal', '--tighten'], /one of them at a time/], [['--init', '--deal'], /one of them at a time/], [['--at', 'HEAD', '--deal'], /--at only counts/], [['--all'], /--all goes with --deal/], [['--tighten', '--all'], /--all goes with --deal/]]) {
    const r = s.tool(...args);
    assert.ok(r.status === 2 && said.test(r.stderr) && !r.stdout, `${args.join(' ')}: ${r.status} ${r.stderr}`);
  }
});

test('the guards of a deal, which adds nothing: --all does not deal a sum that would rise, a line copied has not moved, nor has one that left a file which holds no fewer, or the plan, and a line that left once answers once, whatever commits brought its copies; and what left after each commit answers for that commit\'s lines', (t) => {
  // (--deal is the one command that raises a file's line. Each of these three it must refuse; a later change to the
  //  tool that lets one through raises the count unseen, for the sums the test holds are the first count's, with room)
  if (spawnSync('git', ['--version']).status !== 0) { t.skip('no git on this machine'); return; }
  const s = scratch(t), dpr = 'export const dpr = isPhone ? 1 : 2;\n';
  s.put('src/d.js', 'x(isPhone);\ny(isPhone);\n');                                                   // device 2
  s.git('init', '-q', '-b', 'main');
  assert.equal(s.tool('--init').status, 0);
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  const was = s.baseline(), over = (j) => j.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.moved, o.from]);
  // (a) a place added and none taken out: the device's sum would rise, and on the keeper's word too nothing is dealt
  s.put('src/a.js', `${TREE['src/a.js']}${SPOIL}\n`);
  const a = s.json('--deal', '--all');
  assert.deepEqual([a.status, s.baseline()], [1, was], `--deal --all dealt a place that was added: ${a.dealt}`);
  assert.match(a.dealt, /^test\/by-case-baseline\.json: NOT dealt again\. .*: device 6, allowed 4\. /);
  // (b) a copy is no move: a.js takes one place out, so it holds fewer than allowed, and its other line is copied to
  //     c.js and stays in a.js. Only what a file no longer holds can have left it
  s.put('src/a.js', dpr); s.put('src/c.js', dpr);
  const b = s.json('--deal');
  assert.deepEqual([b.status, over(b), s.baseline()], [1, [['src/c.js', 'device', 1, 0, 0, []]], was], `a line copied, and still in the file it came from, was taken as moved: ${b.dealt}`);
  assert.match(b.dealt, /NOT dealt again\. Of the 1 place that stands over, 1 was not found on a line that left another file: by that it is new/);
  // (c) a.js's dpr line goes to c.js while a.js takes a new place in the same change, so a.js holds no fewer than it
  //     may: the place is new. The room that an earlier commit left in d.js is no room for it
  s.put('src/a.js', TREE['src/a.js']); s.rm('src/c.js');
  s.put('src/d.js', 'x(isPhone);\n'); s.git('commit', '-q', '-a', '-m', 'a place out of d.js');
  s.put('src/a.js', 'const isPhone = innerWidth < 500;\nconst big = isTablet;\n'); s.put('src/c.js', dpr);
  const c = s.json('--deal');
  assert.deepEqual([c.status, over(c), c.under.map((u) => [u.file, u.kind]), s.baseline()], [1, [['src/c.js', 'device', 1, 0, 0, []]], [['src/d.js', 'device']], was], `a line that left a file which holds no fewer was taken as moved: ${c.dealt}`);
  assert.match(c.dealt, /NOT dealt again\. Of the 1 place that stands over, 1 was not found on a line that left another file/);

  // A line that left once answers once, whatever commits brought its copies (a lane commits as it goes, and its
  // commits are taken one by one). On trees of their own, each from a start in which x.js holds L and M
  const L = 'const { isPhone } = ctx;', M = 'export const m = isPhone ? 1 : 2;';
  const from = (x) => { const r = scratch(t); r.put('src/x.js', x); r.git('init', '-q', '-b', 'main'); assert.equal(r.tool('--init').status, 0); r.git('add', '-A'); r.git('commit', '-q', '-m', 'the start'); return r; };
  const commit = (r, m) => { r.git('add', '-A'); r.git('commit', '-q', '-m', m); };
  // (d) y.js takes a copy of L (K1), z.js another (K2), and x.js goes, L and M with it (K3): one copy moved and the
  //     other is new, so a plain deal is refused. The room M left is no room for a copy
  const d = from(`${L}\n${M}\n`), dWas = d.baseline();
  d.put('src/y.js', `${L}\nexport const yy = 1;\n`); commit(d, 'K1: y.js takes a copy of L');
  d.put('src/z.js', `${L}\nexport const zz = 2;\n`); commit(d, 'K2: z.js takes a copy of L');
  d.git('rm', '-q', 'src/x.js'); d.git('commit', '-q', '-m', 'K3: x.js goes');
  const dj = d.json('--deal');
  assert.deepEqual([dj.status, dj.over.map((o) => o.moved).sort(), d.baseline()], [1, [0, 1], dWas], `a line that left once answered for copies taken in two commits: ${dj.dealt}`);
  assert.match(dj.dealt, /NOT dealt again\. Of the 2 places that stand over, 1 was not found on a line that left another file/);
  // (e) the same in one change, not committed: the same verdict
  const e = from(`${L}\n${M}\n`), eWas = e.baseline();
  e.put('src/y.js', `${L}\nexport const yy = 1;\n`); e.put('src/z.js', `${L}\nexport const zz = 2;\n`); e.rm('src/x.js');
  const ej = e.json('--deal');
  assert.deepEqual([ej.status, ej.over.map((o) => [o.file, o.moved]), e.baseline()], [1, [['src/y.js', 1], ['src/z.js', 0]], eWas], `a line that left once answered twice in one change: ${ej.dealt}`);
  // (f) but x.js held L twice and gave one copy to y.js (K1) and the other to z.js (K2): both moved, and a plain deal
  //     deals them. The file whose copy came last asks first, so y.js, asked after it, still finds the copy it took
  const f = from(`${L}\n${L}\n${M}\n`);
  f.put('src/x.js', `${L}\n${M}\n`); f.put('src/y.js', `${L}\n`); commit(f, 'K1: one copy of L moves to y.js');
  f.put('src/x.js', `${M}\n`); f.put('src/z.js', `${L}\n`); commit(f, 'K2: the other moves to z.js');
  const fj = f.json('--deal'), row = (device) => ({ print: 0, device, chart: 0 });
  assert.equal(fj.status, 0, `a file that gave the two copies of a line to two files, in two commits, did not deal: ${fj.dealt}`);
  assert.match(fj.dealt, /it allows 7 now, and allowed 7\. Of the 2 places that stood over, 2 stood on lines that left another file\.$/);
  assert.deepEqual(JSON.parse(f.baseline()).files, { 'src/a.js': row(2), 'src/b.js': { print: 1, device: 0, chart: 1 }, 'src/x.js': row(1), 'src/y.js': row(1), 'src/z.js': row(1) });
  //     The same in one change, with a line that asks two kinds: each copy moved, in each kind (a pool is one commit's
  //     and one kind's, and what answers is taken out of it once)
  const two = "const far = isPhone && chart === 'uhp';", f1 = from(`${two}\n${two}\n${M}\n`);
  f1.put('src/x.js', `${M}\n`); f1.put('src/y.js', `${two}\n`); f1.put('src/z.js', `${two}\n`);
  const f1j = f1.json('--deal');
  assert.equal(f1j.status, 0, `a line held twice and given to two files in one change did not deal: ${f1j.dealt}`);
  assert.match(f1j.dealt, /it allows 9 now, and allowed 9\. Of the 4 places that stood over, 4 stood on lines that left another file\.$/);
  // (g) a line that left the plan has not moved: the plan's files are counted against no one, and what they give up is
  //     no one's room. x.js takes M out, so the kind has room, and a line of device-profile.js goes into e.js: it is
  //     new, and a plain deal is refused, though the sum would allow it
  const g = from(`${L}\n${M}\n`);
  g.put('src/device-profile.js', 'export const small = isPhone;\nexport const big = isTablet;\n'); commit(g, 'the plan asks two things');
  const gWas = g.baseline();
  g.put('src/x.js', `${L}\n`); g.put('src/device-profile.js', 'export const small = isPhone;\n'); g.put('src/e.js', 'export const big = isTablet;\n');
  const gj = g.json('--deal');
  assert.deepEqual([gj.status, over(gj), gj.under.map((u) => [u.file, u.kind]), g.baseline()], [1, [['src/e.js', 'device', 1, 0, 0, []]], [['src/x.js', 'device']], gWas], `a line out of the plan was taken as moved: ${gj.dealt}`);
  assert.match(gj.dealt, /NOT dealt again\. Of the 1 place that stands over, 1 was not found on a line that left another file/);
  // (h) two files over in one kind whose lines came in different commits: a split made in two commits, each moving one
  //     line, M to q.js (K1) and then L to p.js (K2). What left after each file's commit answers for it, and only
  //     that: p.js's line came last and asks first, and what x.js lost since K1 is not all that q.js may find. Both
  //     moved, and a plain deal deals them
  const h = from(`${L}\n${M}\n`);
  h.put('src/x.js', `${L}\n`); h.put('src/q.js', `${M}\n`); commit(h, 'K1: M moves to q.js');
  h.rm('src/x.js'); h.put('src/p.js', `${L}\n`); commit(h, 'K2: L moves to p.js');
  const hj = h.json('--deal');
  assert.equal(hj.status, 0, `a split made in two commits, a line moved in each, did not deal: ${hj.dealt}`);
  assert.match(hj.dealt, /newly named: src\/p\.js, src\/q\.js; named no more: src\/x\.js; it allows 6 now, and allowed 6\. Of the 2 places that stood over, 2 stood on lines that left another file\.$/);
});

test('a move made in two commits, the line taken out first, is not found: the file\'s line and a refused deal name that way, and say what a lane does then', (t) => {
  if (spawnSync('git', ['--version']).status !== 0) { t.skip('no git on this machine'); return; }
  // (a lane commits as it goes: x.js gives up M in one commit, and y.js takes it, with L, in the next change. Only
  //  what left after the commit before y.js's lines can answer for them: L moved, and M reads as new)
  const s = scratch(t), L = 'const { isPhone } = ctx;', M = 'export const m = isPhone ? 1 : 2;';
  s.put('src/x.js', `${L}\n${M}\n`);
  s.git('init', '-q', '-b', 'main');
  assert.equal(s.tool('--init').status, 0);
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  const was = s.baseline();
  s.put('src/x.js', `${L}\n`); s.git('commit', '-q', '-a', '-m', 'WIP: M out of x.js');
  s.rm('src/x.js'); s.put('src/y.js', `${M}\n${L}\n`);
  const j = s.json();
  assert.deepEqual([j.status, j.over.map((o) => [o.file, o.kind, o.now, o.allowed, o.since, o.moved, o.from])], [1, [['src/y.js', 'device', 2, 0, null, 1, ['src/x.js']]]]);
  assert.match(j.report[0], /: 1 of them NEW and 1 moved into a file that may not hold them; 2 fewer than allowed in other lines$/);
  assert.deepEqual(j.report.slice(j.report.indexOf('  - src/y.js, device: 2 places, and the baseline does not name the file: it may hold none') + 3), ['      by a change that is not committed yet',
    '      1 of these 2 places stands on a line that left src/x.js: moved, not new',
    `      the other 1 place: git shows no line of it leaving a file that now holds fewer than it may: by that it is new. ${CAUSES}`,
    'fewer than allowed (2 places): a deal gives this room to the files the places went to; --tighten takes out what is left of it, and lowers nothing of a kind while a file is over in it', '  - src/x.js, device: the file is gone, the baseline allows 2']);
  // a plain deal is refused, and says that way; the keeper, told by the lane that M moved, deals it: no sum rises
  const no = s.json('--deal');
  assert.deepEqual([no.status, s.baseline()], [1, was]);
  assert.equal(no.dealt, 'test/by-case-baseline.json: NOT dealt again. Of the 2 places that stand over, 1 was not found on a line that left another file: by that it is new, and a deal adds nothing. Take it out. Where the move reworded the line, or took it out of its file in a commit before the one that brought it in (a move made in two commits, taken out first), a lane says in its report which places moved, and from where, and --deal --all deals on the word of the one who runs it that every one of them moved.');
  const yes = s.json('--deal', '--all');
  assert.equal(yes.status, 0);
  assert.equal(yes.dealt, 'test/by-case-baseline.json: dealt again: today\'s count for each of 3 files; newly named: src/y.js; named no more: src/x.js; it allows 6 now, and allowed 6. Of the 2 places that stood over, 1 stood on lines that left another file and 1 did not: it was dealt on the word of the one who ran this that it moved.');
});

test('the command after a merge of two branches that both tightened: nothing is judged by a baseline with both sides in it, and --tighten puts them together', (t) => {
  if (spawnSync('git', ['--version']).status !== 0) { t.skip('no git on this machine'); return; }
  const s = scratch(t);
  s.git('init', '-q', '-b', 'main');
  assert.equal(s.tool('--init').status, 0);
  s.git('add', '-A'); s.git('commit', '-q', '-m', 'the start');
  // one branch takes the chart's place out of b.js, the other one of the two places of a.js; each tightens its own line
  s.git('checkout', '-q', '-b', 'lane');
  s.put('src/b.js', "export const thick = (print) => (print === 'jets' ? 2 : 1);\n");
  assert.equal(s.tool('--tighten').status, 0);
  s.git('commit', '-q', '-a', '-m', 'the lane: b.js asks no chart');
  s.git('checkout', '-q', 'main');
  s.put('src/a.js', 'export const dpr = (small) => (small ? 1 : 2);\nexport const isPhone = innerWidth < 500;\n');
  assert.equal(s.tool('--tighten').status, 0);
  s.git('commit', '-q', '-a', '-m', 'main: a.js asks once');
  // the two lines stand next to each other, so git cannot merge the file
  const merge = spawnSync('git', ['-C', s.dir, 'merge', '-q', '--no-edit', 'lane'], { encoding: 'utf8', env: s.env });
  assert.ok(merge.status !== 0 && /^<<<<<<< /m.test(s.baseline()) && /^>>>>>>> lane$/m.test(s.baseline()), `the merge was expected to stop on the baseline: ${merge.status} ${merge.stdout}${merge.stderr}`);
  const marked = s.baseline();
  for (const args of [[], ['--json'], ['--why', 'a.js']]) {
    const r = s.tool(...args);
    assert.ok(r.status === 2 && !r.stdout && /holds the marks of a merge that did not go through\. node tools\/by-case\.mjs --tighten puts its two sides together/.test(r.stderr), `${args.join(' ')}: ${r.status} ${r.stderr}`);
  }
  assert.equal(s.baseline(), marked, 'a run without --tighten writes nothing');
  const tight = s.tool('--tighten');
  assert.ok(tight.status === 0 && /^test\/by-case-baseline\.json: the two sides of the merge put together, the lower number of each; nothing to tighten$/m.test(tight.stdout), tight.stdout + tight.stderr);
  assert.deepEqual(JSON.parse(s.baseline()).files, { 'src/a.js': { print: 0, device: 1, chart: 0 }, 'src/b.js': { print: 1, device: 0, chart: 0 } });
  assert.equal(baselineText(JSON.parse(s.baseline())), s.baseline());
  s.git('add', '-A'); s.git('commit', '-q', '--no-edit');
  const j = s.json();
  assert.deepEqual([j.status, j.total, j.allowed, j.over, j.under], [0, { print: 1, device: 1, chart: 0, all: 2 }, { print: 1, device: 1, chart: 0, all: 2 }, [], []]);
  // a file whose marks are out of their order is not put together: it does not read, and nothing is written
  fs.writeFileSync(path.join(s.dir, 'test', 'by-case-baseline.json'), marked.replace(/^=======$/m, '======= x'));
  const bad = s.tool('--tighten');
  assert.ok(bad.status === 2 && /does not read as JSON/.test(bad.stderr) && s.baseline() === marked.replace(/^=======$/m, '======= x'), `${bad.status} ${bad.stderr}`);
});

