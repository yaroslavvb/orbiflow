// lib/recheck.mjs: how commit messages cite his notes, which commit answers which note, and the queue of fixes waiting
// for his look (waiting, re-seen, reopened). Synthetic only: every note, message, commit and episode here is invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pacific, zonedMs } from '../lib/day.mjs';
import { spawnFromHistory } from '../lib/builds.mjs';
import {
  citationsOf, isAttended, KEEP_DAYS, linkFixes, noteEpisode, quoteOverlap, REASK_CATEGORIES, recheckQueue, sentencesOf,
  sharedTopic, TOPIC_MIN, topicWords, viewParts,
} from '../lib/recheck.mjs';
import { pageView } from '../lib/pages.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const loaded = JSON.parse(readFileSync(join(ROOT, 'config.json'), 'utf8'));
// Public config only, as the queue reads it: one page (run.mjs passes each page's pageView), the headline page, here in a
// folder of its own (PAGE_DIR) so that the fixes are read from that folder's commits (Orbiflow's page is its whole
// repository: repoDir null, and then every commit counts).
const PAGE_DIR = 'web/page';
const APP = { ...loaded.app.pages.orbiflow, repoDir: PAGE_DIR };
// pageView: the headline page alone, with the apps every page counts (app.countedApps), as run.mjs passes it.
const config = pageView({ ...loaded, repo: '/repo/test', app: { ...loaded.app, pages: { ...loaded.app.pages, orbiflow: APP } } }, 'orbiflow');
const TZ = config.day.tz;
const T = (date, hh, mm, ss = 0) => zonedMs(date, hh, mm, TZ) + ss * 1000;
const THU = '2026-12-10', FRI = '2026-12-11';
const H = (name) => createHash('sha1').update(name).digest('hex');
const short = (name) => H(name).slice(0, 7);

// citations as "date hm how" (with "→rangeTo", "~" for about, "@credit" when present)
const cites = (body, at = T(FRI, 14, 0)) => citationsOf(body, { commitTs: at, config }).map((c) =>
  `${c.date} ${c.hm ?? '-'}${c.rangeTo ? `→${c.rangeTo}` : ''}${c.approx ? '~' : ''} ${c.how}${c.credit ? ` @${c.credit}` : ''}`);

// ------------------------------------------------------------------------------------------------ citations
// orbiflow's commits say what they answer on an `Answers:` line (its AGENTS.md, "A commit says what it ran and what it
// answers"), often with the time before the word for the note; synthetic lines in the shapes those commits use.
test("an Answers: line with the time before the note's word, and a note it leaves unbuilt", () => {
  assert.deepEqual(cites('Fix the scroll\n\nChecks: 12 of 12\nAnswers: 11 Dec 2026 18:29 voice note and the scrolling request in REQUESTS.md.', T(FRI, 20, 0)), ['2026-12-11 18:29 note-clause']);
  assert.deepEqual(cites('Answers: 11 Dec 2026, 18:27 spoken note in REQUESTS.md.', T(FRI, 20, 0)), ['2026-12-11 18:27 note-clause']);
  assert.deepEqual(cites('Answers: the 18:19 spoken note in REQUESTS.md.', T(FRI, 20, 0)), ['2026-12-11 18:19 note-clause']);
  // a clause that says nothing was built for a note leaves that note open, and the other clause still cites its own
  assert.deepEqual(cites('Answers: his note of Fri 11 Dec 2026, 18:08 (REQUESTS.md); and of 18:09, for which nothing was built.', T(FRI, 20, 0)), ['2026-12-11 18:08 note-clause']);
  assert.deepEqual(cites('Built the fix for his note of 12:46; his note of 13:02 is left open.', T(FRI, 20, 0)), ['2026-12-11 12:46 note-clause']);
  // a time that only stands near the word is not one: "at 18:00 the note" is no citation of 18:00 by this rule
  assert.deepEqual(cites('Answers: QUEUE.md item 2.', T(FRI, 20, 0)), []);
});

test('a clause about his notes: dated, several times, a weekday, no date', () => {
  assert.deepEqual(cites('Page: X\n\nHis note of Tue 8 Dec 2026, 13:35 asked for it.'), ['2026-12-08 13:35 note-clause']);
  assert.deepEqual(cites('His notes of Wed 9 Dec 2026, 15:05 and 16:35 asked for it.'), ['2026-12-09 15:05 note-clause', '2026-12-09 16:35 note-clause']);
  assert.deepEqual(cites('His notes of Tue 8 Dec 2026 (14:29, 14:36, 14:53) asked for it.'), ['2026-12-08 14:29 note-clause', '2026-12-08 14:36 note-clause', '2026-12-08 14:53 note-clause']);
  // a weekday alone: the latest such day not after the commit
  assert.deepEqual(cites('His note of Thu 14:49 asked for it.'), ['2026-12-10 14:49 note-clause']);
  // no date: the commit's day, or the day before when that time is still to come
  assert.deepEqual(cites('His note of 17:18 asked for it.', T(FRI, 14, 0)), ['2026-12-10 17:18 note-clause']);
  assert.deepEqual(cites('His note of 17:18 asked for it.', T(FRI, 18, 0)), ['2026-12-11 17:18 note-clause']);
  assert.deepEqual(cites('His voice note of Dec 9, 08:05 asked for it.'), ['2026-12-09 08:05 note-clause']);
});

test('a list after such a clause: each item led by its time, over paragraphs with words between them', () => {
  const body = [
    'Page: the labels',
    'Four of his notes of Wed 9 Dec 2026.',
    '10:31, the laptop: "the brass labels collide"',
    'The labels are set apart now.',
    '16:59 and 17:00: "the lantern menu is clipped" twice.',
    '- 17:25, "the dot jumps"',
    '16:13 Pages served it.',
  ].join('\n\n');
  assert.deepEqual(cites(body), ['2026-12-09 10:31 list', '2026-12-09 16:59 list', '2026-12-09 17:00 list', '2026-12-09 17:25 list']);
  // with no clause about his notes first, a time that leads a sentence cites nothing
  assert.deepEqual(cites('Page: X\n\n10:31, the laptop: it was slow.'), []);
});

test('a time alone in brackets cites a note only in a message that cites notes', () => {
  const body = 'Page: arrows\n\nHis notes of Thu 10 Dec 2026 are answered below.\n\nThe slide of the arrows (16:22) is smooth.\n\n- Catalog (Fri 10:15, 10:18): the boards glide.';
  assert.deepEqual(cites(body), ['2026-12-10 16:22 paren', '2026-12-11 10:15 paren', '2026-12-11 10:18 paren']);
  assert.deepEqual(cites('Page: arrows\n\nThe slide of the arrows (16:22) is smooth.'), []);
});

test('a note id cites wherever it is', () => {
  const [c] = citationsOf('Page: X\n\nn-1211-104433 asked for it.', { commitTs: T(FRI, 14, 0), config });
  assert.equal(c.how, 'id');
  assert.equal(c.id, 'n-1211-104433');
  assert.deepEqual([c.date, c.hm], ['2026-12-11', '10:44']);
});

test('not citations: commit and deploy times, UTC, typed asks, words inside his quotes', () => {
  assert.deepEqual(cites('Page: X\n\nPushed 16:11; byte for byte at 16:13 (96dc265a, 12:44). Deployed at 18:02 UTC.'), []);
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 09:12 asked for it.\n\nPushed (96dc265a, 12:44) and checked at 21:02 UTC.'), ['2026-12-10 09:12 note-clause']);
  assert.deepEqual(cites('His ask of Thu 10 Dec 2026, 09:00 was typed.'), []);
  const [c, ...rest] = citationsOf('His note of Tue 8 Dec 2026, 13:35: "at 09:15 it froze"', { commitTs: T(FRI, 14, 0), config });
  assert.equal(rest.length, 0);
  assert.equal(c.hm, '13:35');
  assert.equal(c.quote, 'at 09:15 it froze');
});

test('a note the message leaves open is not cited', () => {
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 16:13 is left to the session that owns the catalog.'), []);
  assert.deepEqual(cites('His note of 07:03 is not built yet.'), []);
  assert.deepEqual(cites('Open, next: his note of 07:03.'), []);
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 16:13 was recorded as open.'), []);
  // "not tried" still ships a fix, and "while Unfold is open" is the page's own state
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 16:13: the drag glides, not tried on the iPad.'), ['2026-12-10 16:13 note-clause']);
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 16:13: the key works while Unfold is open.'), ['2026-12-10 16:13 note-clause']);
});

test('a note left open stays open when the message names its time again (the REQUESTS line)', () => {
  // left to another session in its clause, then listed again in the record line every such commit ends with
  assert.deepEqual(cites('Page: X\n\nHis notes of Thu 10 Dec 2026, 06:55 and 06:58 are left to the session that works on the frames.\n\nREQUESTS: the notes of Thu 10 Dec 2026, 06:55, 06:58 and 07:10 are marked.'),
    ['2026-12-10 07:10 note-clause']);
  // "not built" in a list item after the clause, the time named again later
  assert.deepEqual(cites('Page: X\n\nThree of his notes of Thu 10 Dec 2026.\n\n09:41: "the menu jumps", mended.\n\n09:57: not built, the menu needs a design first.\n\nREQUESTS: the entries of 09:41 and 09:57.'),
    ['2026-12-10 09:41 list']);
  // a note answered in full stays cited, and another day's note of the same minute is another note
  assert.deepEqual(cites('Page: X\n\nHis note of Wed 9 Dec 2026, 09:57 is not built.\n\nHis note of Thu 10 Dec 2026, 09:57 asked for it.'),
    ['2026-12-10 09:57 note-clause']);
  // a note id the message leaves open by its time goes too
  assert.deepEqual(cites('Page: X\n\nn-1210-095700 asked for it.\n\nHis note of Thu 10 Dec 2026, 09:57 is recorded as open.'), []);
});

test('credit to another commit, a range, a time repeated, and a date that belongs to another clause', () => {
  assert.deepEqual(cites('His note of Thu 10 Dec 2026, 14:49 was mended on main, df6d3b60.'), ['2026-12-10 14:49 note-clause @df6d3b60']);
  assert.deepEqual(cites('REQUESTS: the entry of 6 Dec 22:46 to 23:25 is done.'), ['2026-12-06 22:46→23:25 note-clause']);
  assert.deepEqual(cites('His note of Tue 8 Dec 2026, 21:30 asked for it.\n\nREQUESTS: his note of 21:30 is marked done.'), ['2026-12-08 21:30 note-clause']);
  assert.deepEqual(cites('The checks of Sat 5 Dec 17:19 still pass.\n\nREQUESTS: his note of 21:30.'), ['2026-12-10 21:30 note-clause']);
});

test('his words and a date but no time; about a time', () => {
  const [q] = citationsOf('His note of Thu 10 Dec 2026: "Try to make the copper needle glow at dusk"', { commitTs: T(FRI, 14, 0), config });
  assert.deepEqual([q.date, q.hm, q.how, q.quote], ['2026-12-10', null, 'quote', 'Try to make the copper needle glow at dusk']);
  assert.deepEqual(cites('His note of about 08:50 asked for it.'), ['2026-12-11 08:50~ note-clause']);
});

test('sentencesOf keeps quotes whole and splits after a quote followed by a time', () => {
  assert.deepEqual(sentencesOf('His note: "It stops. Then it jumps." Fixed. Next one.'), ['His note: "It stops. Then it jumps." Fixed.', 'Next one.']);
  assert.deepEqual(sentencesOf('- 10:31, "a" 10:45, "b"\n- 11:00, "c"'), ['- 10:31, "a"', '10:45, "b"', '- 11:00, "c"']);
});

// ------------------------------------------------------------------------------------------------ links
let nseq = 0;
const note = (date, hh, mm, ss = 0, o = {}) => {
  const ts = T(date, hh, mm, ss);
  return { id: o.id ?? `n-test-${++nseq}`, ts, pt: pacific(ts, config), text: o.text ?? 'an invented note', category: 'ui', ...o };
};
const commit = (name, ts, body) => ({ sha: H(name), ts, subject: body.split('\n')[0], body });
const linked = (links, n) => (links.get(n.id) ?? []).map((l) => l.sha);

test('linkFixes: the exact minute first, else a minute either side; never a note after its commit', () => {
  const a = note(FRI, 10, 20, 10), b = note(FRI, 10, 21, 40), late = note(FRI, 14, 5);
  const c1 = commit('c1', T(FRI, 12, 0), 'Page: X\n\nHis note of Fri 11 Dec 2026, 10:20 asked for it.');
  const c2 = commit('c2', T(FRI, 12, 30), 'Page: Y\n\nHis note of Fri 11 Dec 2026, 10:22 asked for it.');
  const c3 = commit('c3', T(FRI, 14, 0), 'Page: Z\n\nHis note of Fri 11 Dec 2026, 14:05 asked for it.');
  const links = linkFixes({ notes: [a, b, late], commits: [c1, c2, c3], config });
  assert.deepEqual(linked(links, a), [H('c1')]);
  assert.deepEqual(linked(links, b), [H('c2')]);
  assert.deepEqual(linked(links, late), []);
});

test('linkFixes: his quoted words choose between notes of one minute', () => {
  const a = note(FRI, 9, 0, 5, { text: 'the lantern banner hides the compass rose' });
  const b = note(FRI, 9, 0, 40, { text: 'the copper needle drifts left whenever I spin the dial' });
  const c = commit('q', T(FRI, 11, 0), 'Page: X\n\nHis note of Fri 11 Dec 2026, 09:00: "the copper needle drifts left when I spin"');
  const links = linkFixes({ notes: [a, b], commits: [c], config });
  assert.deepEqual(linked(links, a), []);
  assert.deepEqual(linked(links, b), [H('q')]);
  assert.ok(quoteOverlap('the copper needle drifts left when I spin', b.text) >= 0.75);
  assert.equal(quoteOverlap('too short', b.text), 0);
});

test('linkFixes: a time before 03:00 is also read on the next date (his day runs 03:00 to 03:00)', () => {
  const n = note(FRI, 1, 30);
  const c = commit('night', T(FRI, 10, 0), 'Page: X\n\nHis note of Thu 10 Dec 2026, 01:30 asked for it.');
  assert.deepEqual(linked(linkFixes({ notes: [n], commits: [c], config }), n), [H('night')]);
});

test('linkFixes: credit goes to the commit the message names, and only when that commit is in the window', () => {
  const n = note(FRI, 11, 0);
  const fix = commit('fix', T(FRI, 12, 0), 'Page: the fix');
  const later = commit('later', T(FRI, 13, 0), `Page: notes\n\nHis note of Fri 11 Dec 2026, 11:00 was mended on main, ${H('fix').slice(0, 8)}.`);
  assert.deepEqual(linked(linkFixes({ notes: [n], commits: [fix, later], config }), n), [H('fix')]);
  assert.deepEqual(linked(linkFixes({ notes: [n], commits: [later], config }), n), []);
});

test('linkFixes: a range cites its two ends only; "about" cites the one note near it, or none', () => {
  const ends = [note(THU, 22, 46), note(THU, 23, 0), note(THU, 23, 25)];
  const r = commit('range', T(FRI, 10, 0), 'Page: X\n\nREQUESTS: the entry of Thu 10 Dec 2026, 22:46 to 23:25 is done.');
  const lr = linkFixes({ notes: ends, commits: [r], config });
  assert.deepEqual(ends.map((n) => linked(lr, n).length), [1, 0, 1]);

  const one = note(FRI, 8, 53);
  const about = commit('about', T(FRI, 10, 0), 'Page: X\n\nHis note of about 08:50 asked for it.');
  assert.deepEqual(linked(linkFixes({ notes: [one], commits: [about], config }), one), [H('about')]);
  const two = [note(FRI, 8, 47), note(FRI, 8, 53)];
  const l2 = linkFixes({ notes: two, commits: [about], config });
  assert.deepEqual(two.map((n) => linked(l2, n).length), [0, 0]);
});

test('linkFixes: by id, by his words on the date, earliest commit first', () => {
  const byId = note(FRI, 10, 44, 33, { id: 'n-1211-104433' });
  const words = note(THU, 16, 0, 0, { text: 'Try to make the copper needle glow at dusk please' });
  const other = note(THU, 16, 30, 0, { text: 'the Clocks fill too slowly' });
  const c1 = commit('id1', T(FRI, 12, 0), 'Page: X\n\nn-1211-104433 asked for it.');
  const c0 = commit('id0', T(FRI, 11, 0), 'Page: W\n\nHis note n-1211-104433 again.');
  const cq = commit('words', T(FRI, 9, 0), 'Page: Y\n\nHis note of Thu 10 Dec 2026: "Try to make the copper needle glow at dusk"');
  const links = linkFixes({ notes: [byId, words, other], commits: [c1, c0, cq], config });
  assert.deepEqual(linked(links, byId), [H('id0'), H('id1')]);
  assert.equal(links.get(byId.id)[0].how, 'id');
  assert.deepEqual(linked(links, words), [H('words')]);
  assert.equal(links.get(words.id)[0].how, 'quote');
  assert.deepEqual(linked(links, other), []);
});

// ------------------------------------------------------------------------------------------------ views, attended
test('viewParts, noteEpisode and isAttended', () => {
  assert.deepEqual(viewParts('3333 · jets · disc'), { sig: '3333', print: 'jets', chart: 'disc' });
  assert.deepEqual(viewParts('∗632 · kagome'), { sig: '∗632', print: 'kagome', chart: null });
  assert.deepEqual(viewParts('o2'), { sig: 'o2', print: null, chart: null });
  assert.deepEqual(viewParts(null), { sig: null, print: null, chart: null });

  const eps = new Map([
    ['e1', { id: 'e1', ts: 100, view: '2222 · jets', build: 'b1' }],
    ['e2', { id: 'e2', ts: 90, view: '3333 · jets', build: 'b2' }],
    ['e3', { id: 'e3', ts: 99, view: '3333 · jets', build: 'b1' }],
  ]);
  assert.equal(noteEpisode({ ts: 100, view: '3333 · jets', build: 'b1', episodes: ['e1', 'e2', 'e3'] }, eps).id, 'e3');
  assert.equal(noteEpisode({ ts: 100, view: '3333 · jets', episodes: ['e1', 'e2'] }, eps).id, 'e2');
  assert.equal(noteEpisode({ ts: 100, view: 'x', episodes: ['nope'] }, eps), null);

  assert.equal(isAttended({ attended: false, act: 'drag' }), false);
  assert.equal(isAttended({ attended: true, act: 'ambient' }), true);
  assert.equal(isAttended({ act: 'drag', focused: true }), true);
  assert.equal(isAttended({ act: 'ambient', acts: ['ambient', 'wheel'], focused: null }), true);
  assert.equal(isAttended({ act: 'play', acts: [] }), false);
  assert.equal(isAttended({ act: 'drag', focused: false }), false);
  assert.equal(isAttended({ act: 'drag', focused: false, framed: true }), true);
  assert.equal(isAttended({ act: 'drag', sleep: true }), false);
});

test('topicWords and sharedTopic: his distinctive words, not the page\'s name, a view, a device, a number or common speech', () => {
  const a = topicWords('Feedback for Penchil Nielsen. I think the lantern tiles flicker beside the compass on my iPad, four star two');
  assert.deepEqual([...a].sort(), ['beside', 'compass', 'flicker', 'lantern', 'tile']);
  assert.deepEqual(sharedTopic(a, 'the lantern tiles still flicker after the update'), ['lantern', 'tile', 'flicker']);
  assert.deepEqual(sharedTopic(a, 'a violet halo circles the cursor'), []);
  assert.ok(TOPIC_MIN >= 2);
  assert.ok(REASK_CATEGORIES.has('feature') && !REASK_CATEGORIES.has('other'));
});

// ------------------------------------------------------------------------------------------------ the queue
// main: base0 - f1 - f2 - f3 - x4 - f5 - f6 - f4 (the head). b5 is f5 built on its session's branch before the rebase
// (same author time and subject, parent f3). x4 touches no page file.
const PAGE = [`${PAGE_DIR}/src/page.js`];
const S = (ms) => Math.floor(ms / 1000);
const hist = () => {
  const c = (name, ms, parents, body, o = {}) => ({ sha: H(name), ct: S(ms), parents: parents.map(H), subject: body.split('\n')[0], body, paths: PAGE, ...o });
  const b5body = 'Page: the scrolls print turns\n\nHis note of 16:30: "the scrolls do not turn"';
  return [
    c('base0', T(THU, 8, 0), [], 'Page: the start'),
    c('f1', T(THU, 11, 0), ['base0'], 'Page: the arrows glide under a drag\n\nHis note of Thu 10 Dec 2026, 10:20: "the arrows stutter when I drag them". They glide now.'),
    c('f2', T(THU, 12, 0), ['f1'], [
      'Page: the chain\'s labels and the Pixel\'s colours', 'Three of his notes of Thu 10 Dec 2026.',
      '10:45, the iPad: "the brass labels collide"', '10:50, a borrowed laptop: "the lantern menu is clipped"', '11:05, the Pixel: "the copper hues are muddy"',
    ].join('\n\n')),
    c('f3', T(THU, 13, 0), ['f2'], 'Page: the menu\'s last row\n\nThe note n-1210-105500 asked for the last row.'),
    c('x4', T(THU, 16, 40), ['f3'], 'Notes: another session', { paths: ['docs/notes.md'] }),
    c('b5', T(THU, 16, 50), ['f3'], b5body),
    c('f5', T(THU, 17, 0), ['x4'], b5body, { at: S(T(THU, 16, 50)) }),
    c('f6', T(THU, 17, 40), ['f5'], 'Page: the Kagome\'s colours\n\nHis note of Thu 10 Dec 2026, 17:20 (the Kagome\'s colours).'),
    c('f4', T(FRI, 19, 30), ['f6'], 'Page: the Jets at one scale\n\nHis note of Thu 15:00 asked for one scale.'),
  ];
};
let eseq = 0;
const ep = (devKey, ts, build, view, o = {}) => {
  const [sig, print] = view.split(' · ');
  return {
    id: o.id ?? `ep-${++eseq}`, ts, devKey, app: 'cut', host: 'yaroslavvb.github.io', build, sig, print: print ?? '', view,
    act: 'drag', acts: [], focused: true, hidden: false, sleep: false, framed: false, sess: `s-${devKey}`,
    url: `k=${encodeURIComponent(sig.replace(/∗/g, '*'))}${print ? `&print=${print}` : ''}`, frames: 600, skips: 0, ...o,
  };
};
const world = () => {
  const own = {
    A: ep('m5', T(THU, 10, 19), short('base0'), '3333 · jets', { id: 'epA', url: 'k=3333&print=jets&z=1.5' }),
    B: ep('ipad', T(THU, 10, 44), short('base0'), '2223 · chain', { id: 'epB', url: 'k=2223&print=chain&z=2' }),
    C: ep('pixel10', T(THU, 11, 4), short('base0'), '237 · jets', { id: 'epC' }),
    D: ep('pixel10', T(THU, 13, 59), short('f2'), '237 · jets', { id: 'epD' }),
    E: ep('m5', T(THU, 14, 59), short('f2'), '3333 · jets', { id: 'epE' }),
    J: ep('pixel10', T(THU, 16, 29), short('f3'), 'o2 · scrolls', { id: 'epJ' }),
    K: ep('m5', T(THU, 17, 19), short('f5'), '∗632 · kagome', { id: 'epK', url: 'k=*632&print=kagome' }),
  };
  const later = [
    ep('pixel10', T(THU, 11, 30), short('f1'), '2223 · jets'),                          // f1 live, first on the Pixel 10
    ep('m5', T(THU, 12, 0), short('f1'), '3333 · jets'),                                // A re-seen
    ep('ipad', T(THU, 13, 0), short('f2'), '2223 · chain', { act: 'ambient' }),         // B: seen, but nobody at it
    ep('pixel10', T(THU, 13, 30), short('f2'), '237 · jets'),                           // C seen, then reopened by D
    ep('pixel10', T(THU, 17, 10), short('b5'), 'o2 · scrolls'),                         // J re-seen on the build before its rebase
    ep('m5', T(THU, 18, 3) - 30000, short('f6'), '2222 · jets', { sess: 's-k' }),               // a hand action in session s-k ...
    ep('m5', T(THU, 18, 3), short('f6'), '*632 · kagome', { act: 'ambient', sess: 's-k' }), // ... keeps K's view attended
    ep('m5', T(THU, 18, 30), 'fb5c68f', '3333 · jets'),                                  // a build git does not know
    ep('m5', T(FRI, 19, 45), short('f4'), '3333 · jets', { host: 'local' }),             // a lab copy: never makes a fix live
  ];
  const n = (key, hh, mm, ss, o) => note(THU, hh, mm, ss, { id: `n-1210-${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}${String(ss).padStart(2, '0')}`, text: `invented note ${key}`, ...o });
  const notes = {
    A: n('A', 10, 20, 30, { devKey: 'm5', view: '3333 · jets', category: 'jerk', build: short('base0'), episodes: ['epA'], text: 'the arrows stutter when I drag them across the disc' }),
    B: n('B', 10, 45, 0, { devKey: 'ipad', view: '2223 · chain', category: 'visual', build: short('base0'), episodes: ['epB'] }),
    F: n('F', 10, 50, 0, { devKey: 'other', view: '3333 · jets', category: 'ui', episodes: [] }),
    G: n('G', 10, 55, 0, { devKey: 'm5', view: null, category: 'feature', episodes: [] }),
    C: n('C', 11, 5, 0, { devKey: 'pixel10', view: '237 · jets', category: 'visual', build: short('base0'), episodes: ['epC'], text: 'the colours of the jets look washed out on the phone' }),
    // the same device, view and category as A, after A's fix reached him, about another matter: not a reopen
    M: n('M', 12, 30, 0, { devKey: 'm5', view: '3333 · jets', category: 'jerk', build: short('f1'), episodes: [], text: 'the pinch zoom pops on the globe' }),
    D: n('D', 14, 0, 0, { devKey: 'pixel10', view: '237 · jets', category: 'visual', build: short('f2'), episodes: ['epD'], text: 'the jets colours are washed out again' }),
    E: n('E', 15, 0, 0, { devKey: 'm5', view: '3333 · jets', category: 'feature', build: short('f2'), episodes: ['epE'] }),
    I: n('I', 16, 0, 0, { devKey: 'm5', view: '3333 · jets', category: 'ui', episodes: [] }),
    J: n('J', 16, 30, 0, { devKey: 'pixel10', view: 'o2 · scrolls', category: 'ui', build: short('f3'), episodes: ['epJ'] }),
    K: n('K', 17, 20, 0, { devKey: 'm5', view: '∗632 · kagome', category: 'visual', build: short('f5'), episodes: ['epK'] }),
    old: note('2026-11-20', 12, 0, 0, { id: 'n-1120-120000', devKey: 'm5', view: '3333 · jets', category: 'ui' }),
  };
  return { notes, episodes: [...Object.values(own), ...later] };
};
const NOW = T(FRI, 20, 0);
const run = async ({ episodes, notes, now = NOW, fetch = true, calls = [] } = {}) => {
  const w = world();
  const spawnImpl = spawnFromHistory({ commits: hist(), main: H('f4'), calls });
  const items = await recheckQueue({ config, notes: notes ?? Object.values(w.notes), episodes: episodes ?? w.episodes, spawnImpl, now, fetch });
  return { items, w, calls };
};

test('recheckQueue: waiting, reopened and re-seen, in that order, each with its fix, its live time and its link', async () => {
  const calls = [];
  const { items, w } = await run({ calls });
  const N = w.notes;
  assert.deepEqual(items.map((i) => [i.noteId, i.status]), [
    [N.B.id, 'waiting'], [N.E.id, 'waiting'], [N.C.id, 'reopened'], [N.K.id, 're-seen'], [N.J.id, 're-seen'], [N.A.id, 're-seen'],
  ]);
  const by = Object.fromEntries(items.map((i) => [i.noteId, i]));
  const pageUrl = APP.pageUrl;

  const a = by[N.A.id];
  assert.equal(a.noteTs, N.A.ts);
  assert.equal(a.notePt, '2026-12-10 10:20');
  assert.equal(a.text, 'the arrows stutter when I drag them across the disc');
  assert.equal(a.category, 'jerk');
  assert.equal(a.devKey, 'm5');
  assert.deepEqual([a.view, a.sig, a.print], ['3333 · jets', '3333', 'jets']);
  assert.equal(a.fixCommit, H('f1').slice(0, 8));
  assert.equal(a.fixSha, H('f1'));
  assert.equal(a.fixTs, T(THU, 11, 0));
  assert.equal(a.fixSubject, 'Page: the arrows glide under a drag');
  assert.deepEqual(a.fixCommits, [{ commit: H('f1').slice(0, 8), ts: T(THU, 11, 0), subject: 'Page: the arrows glide under a drag', how: 'note-clause' }]);
  assert.deepEqual([a.liveTs, a.liveDev], [T(THU, 11, 30), 'pixel10']);
  assert.deepEqual([a.reSeenTs, a.reSeenBuild, a.reopenedBy], [T(THU, 12, 0), short('f1'), null]);
  assert.equal(a.link, `${pageUrl}#k=3333&print=jets&z=1.5`);
  assert.match(a.why, /^opened again on the M5 at 12-10 12:00 in 3333 · jets/);

  const b = by[N.B.id];
  assert.equal(b.status, 'waiting');
  assert.deepEqual([b.liveTs, b.liveDev, b.reSeenTs], [T(THU, 13, 0), 'ipad', null]);
  assert.equal(b.link, `${pageUrl}#k=2223&print=chain&z=2`);
  assert.equal(b.why, 'live since 12-10 13:00 (first on the iPad); no attended episode in 2223 · chain on the iPad on a build that holds it');

  const e = by[N.E.id];
  assert.deepEqual([e.status, e.liveTs, e.liveDev], ['waiting', null, null]);
  assert.equal(e.fixCommit, H('f4').slice(0, 8));
  assert.match(e.why, /not live yet/);

  const c = by[N.C.id];
  assert.equal(c.status, 'reopened');
  assert.deepEqual(c.reopenedBy, { noteId: N.D.id, ts: N.D.ts, pt: '2026-12-10 14:00', words: ['colour', 'wash'] });
  assert.equal(c.reSeenTs, T(THU, 13, 30), 'seen before he complained again');
  assert.match(c.why, /asks again about 237 · jets \(colour, wash\), after the fix reached him$/);

  const j = by[N.J.id];
  assert.equal(j.fixSha, H('f5'));
  assert.deepEqual([j.liveTs, j.liveDev, j.reSeenTs, j.reSeenBuild], [T(THU, 17, 10), 'pixel10', T(THU, 17, 10), short('b5')]);

  const k = by[N.K.id];
  assert.equal(k.sig, '∗632');
  assert.equal(k.reSeenTs, T(THU, 18, 3), 'attended by the hand action 30 seconds before, in its page session');
  assert.equal(k.link, `${pageUrl}#k=*632&print=kagome`);

  // the notes that could not be placed, and the counts
  const st = items.stats;
  assert.deepEqual({ ...st, warnings: undefined, unplaceable: undefined }, {
    notes: 11, withFix: 8, items: 6, waiting: 2, 'not-live': 1, unseeable: 0, 're-seen': 3, reopened: 1, commits: 7, citing: 6,
    warnings: undefined, unplaceable: undefined,
  });
  assert.deepEqual(st.unplaceable, { notes: 2, noDevice: 1, noView: 1, ids: [N.F.id, N.G.id] });
  assert.deepEqual(st.warnings, []);
  assert.ok(!Object.keys(items).includes('stats'));
  assert.ok(items.every((i) => i.seeable === true), 'every view here is one an episode names');

  // git: one fetch, the commits, one cat-file for every build, one walk, main's head
  assert.deepEqual(calls.map((x) => x[0]), ['fetch', 'log', 'cat-file', 'log', 'rev-parse']);
  const logArgs = calls[1];
  assert.ok(logArgs.includes('origin/main') && logArgs.at(-1) === PAGE_DIR, logArgs.join(' '));
  assert.ok(logArgs.includes(`--since=@${S(NOW - KEEP_DAYS * 86_400_000)}`));
});

test('recheckQueue: the caller\'s own attended marks are used as they are', async () => {
  const { w } = await run();
  const { items } = await run({ episodes: w.episodes.map((e) => ({ ...e, attended: false })) });
  const status = Object.fromEntries(items.map((i) => [i.noteId, i.status]));
  assert.deepEqual(status, { [w.notes.A.id]: 'waiting', [w.notes.B.id]: 'waiting', [w.notes.E.id]: 'waiting', [w.notes.C.id]: 'reopened', [w.notes.J.id]: 'waiting', [w.notes.K.id]: 'waiting' });
  assert.equal(items.stats.waiting, 5);
  // and the caller's episodes are not changed when they had none
  const plain = world().episodes;
  await run({ episodes: plain });
  assert.ok(plain.every((e) => !('attended' in e)));
});

test('recheckQueue: notes older than 14 days are left out, and with none left git is not asked', async () => {
  const calls = [];
  const { items } = await run({ now: T('2026-12-26', 12, 0), calls });
  assert.deepEqual([...items], []);
  assert.equal(items.stats.notes, 0);
  assert.deepEqual(calls, []);
});

test('recheckQueue: no fix cites any note; fetch: false asks no fetch', async () => {
  const calls = [];
  const lone = [note(FRI, 9, 9, 9, { devKey: 'm5', view: '3333 · jets' })];
  const { items } = await run({ notes: lone, fetch: false, calls });
  assert.deepEqual([...items], []);
  assert.equal(items.stats.withFix, 0);
  assert.deepEqual(calls.map((x) => x[0]), ['log']);
});

test('recheckQueue: the link never carries the page\'s persisting settings', async () => {
  const w = world();
  const episodes = w.episodes.map((e) => (e.id === 'epB' ? { ...e, url: '#k=2223&device=ipad&print=chain&skiplog=off&z=2' } : e));
  const { items } = await run({ episodes, notes: [w.notes.B] });
  assert.equal(items[0].link, `${APP.pageUrl}#k=2223&print=chain&z=2`);
});

test('recheckQueue: a view known only from the note\'s words gives an address made from it', async () => {
  const { w } = await run();
  const notes = [{ ...w.notes.B, episodes: [] }];
  const { items } = await run({ notes });
  assert.equal(items.length, 1);
  assert.equal(items[0].link, `${APP.pageUrl}#k=2223&print=chain`);
});

test('recheckQueue: a live fix in a view no episode names cannot be re-seen, and says why', async () => {
  const w = world();
  // B's note, spoken in a view the telemetry never names (an older name of it), with no episode of its own
  const notes = [{ ...w.notes.B, view: '2223• · chain', episodes: [] }];
  const { items } = await run({ notes });
  assert.equal(items.length, 1);
  const [b] = items;
  assert.deepEqual([b.status, b.seeable, b.liveTs], ['waiting', false, T(THU, 13, 0)]);
  assert.match(b.why, /cannot be re-seen: no episode of the last 14 days, on any device, names the view 2223•/);
  assert.equal(items.stats.unseeable, 1);
  // the same note in a view the telemetry names can be
  const { items: named } = await run({ notes: [{ ...w.notes.B, episodes: [] }] });
  assert.deepEqual([named[0].status, named[0].seeable], ['waiting', true]);
  assert.equal(named.stats.unseeable, 0);
});
