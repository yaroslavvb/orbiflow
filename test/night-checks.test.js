// Main's browser checks over several nights (tools/lib/night-checks.mjs): which sections a night takes, and main's health put together from each one's last turn. On each of the thirteen nights from 15 to 27 Dec 2026 the
// lab's one run of all of them was stopped before its end, and nothing was judged. The class: a night with all its minutes, one with few, one that is cut in the middle of a batch, one whose batch could not be judged, a
// section that is slow, never ends, runs alone, is new, has left the checks or has not had its turn; a failure that is new, known, passes at its second try, stands from an earlier night, is mended, or has been taken up by the list.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as LIB from '../tools/lib/ratchet.mjs';
import { batchesOf, healthOf, planChecks } from '../tools/lib/night-checks.mjs';

const sectionsOf = (n) => Array.from({ length: n }, (_, i) => { const name = `section ${i + 1}`; return { id: LIB.sectionIdOf(name), name, weight: 10, solo: i % 50 === 7 }; });
/** How long section i takes, s: most some seconds, a few many minutes, as they were on the mini on 19 Dec 2026 (164 minutes for 314 of them). */
const TAKES = (i) => [518, 385, 228, 219, 156, 143][(i * 37) % 405] ?? 5 + ((i * 7919) % 52);

test('a night takes the sections whose turn is the longest ago, as many as its minutes are for, and all have had one in about three nights', () => {
  const sections = sectionsOf(405), turns = new Map();
  let was = null;
  for (let n = 1; n <= 8; n++) {
    const batches = planChecks({ sections, was, seconds: 1500, jobs: 4 }), ids = batches.flatMap((b) => b.ids), night = `2026-12-2${n}`;
    assert.equal(new Set(ids).size, ids.length);
    if (n === 1) assert.ok(ids.length >= 135, `a third of them before any was timed: ${ids.length}`);
    // what the batches take, four at a time, with one longest at the end of each
    const wall = batches.reduce((s, b) => { const t = b.ids.map((id) => TAKES(sections.findIndex((x) => x.id === id))); return s + Math.max(...t, t.reduce((a, c) => a + c, 0) / 4); }, 0);
    if (n > 1) assert.ok(wall < 1500, `night ${n}: ${Math.round(wall)} s of its 1500`);
    for (const b of batches) assert.ok(b.limit > 240 && b.limit < 1500, `a batch has a limit of its own: ${b.limit} s`);
    was = { sections: { ...was?.sections } };
    for (const id of ids) { was.sections[id] = { night, ms: 1000 * TAKES(sections.findIndex((s) => s.id === id)) }; turns.set(id, [...(turns.get(id) ?? []), n]); }
    if (n === 4) assert.equal(turns.size, 405, `after four nights every section has had a turn: ${turns.size}`);
  }
  for (const [id, t] of turns) for (let k = 1; k < t.length; k++) assert.ok(t[k] - t[k - 1] <= 4, `${id} waited from night ${t[k - 1]} to ${t[k]}`);
  // few minutes are a few sections and no night without any; a new one comes first
  assert.ok(planChecks({ sections, was, seconds: 300, jobs: 4 }).flatMap((b) => b.ids).length >= 5);
  const more = [...sections, { id: 'sec:new', name: 'a new one', solo: false }];
  assert.ok(planChecks({ sections: more, was, seconds: 300, jobs: 4 }).flatMap((b) => b.ids).includes('sec:new'));
});

/** A batch's log as tools/ratchet.mjs writes it: { <section>: { <check>: 'ok' | 'FAIL' | 'once' } }, `once`: it fails, and passes alone. */
function logged(of, { cut = false, spoilt = '' } = {}) {
  const pass = (names, second) => {
    const runId = second ? 'again' : 'first', selected = names.map((name) => ({ id: LIB.sectionIdOf(name), name })), lines = [LIB.PLAN_MARKER + JSON.stringify({ runId, selectedSections: selected })];
    let ok = 0, bad = 0;
    for (const name of names) {
      const checks = Object.entries(of[name]).map(([what, is]) => ({ section: name, what, more: '', status: is === 'FAIL' || (is === 'once' && !second) ? 'FAIL' : 'ok', key: LIB.keyOf(name, what) })), failed = checks.filter((c) => c.status === 'FAIL').length;
      lines.push(`# ${name}`, ...checks.map((c) => `${c.status === 'ok' ? 'ok  ' : 'FAIL'} ${c.what}`), LIB.SECTION_MARKER + JSON.stringify({ runId, sectionId: LIB.sectionIdOf(name), section: name, status: failed ? 'fail' : 'ok', ms: 9000, count: checks.length, checks, errors: [] }));
      ok += checks.length - failed; bad += failed;
    }
    lines.push('ok   no error was logged', `${ok + 1} of ${ok + bad + 1} checks passed (12.0s, 4 workers)`, LIB.RUN_MARKER + JSON.stringify({ runId, exitKind: spoilt ? 'invalid' : 'ok', invalidReasons: spoilt ? [spoilt] : [], totals: { total: ok + bad + 1, passed: ok + 1, failed: bad }, workers: { spawned: 0, completed: 0, crashed: 0, digests: [] }, globalErrors: [], allErrorFingerprints: [] }));
    return lines;
  };
  const names = Object.keys(of);
  if (cut) return [...pass(names, false).slice(0, 1), ''].join('\n');
  const again = names.filter((n) => Object.values(of[n]).some((is) => is !== 'ok' && is !== 'known'));
  return [...pass(names, false), ...(again.length ? ['', `${again.length} new failures in ${again.length} sections: run once more, alone`, ...pass(again, true)] : []), '', `ratchet: 1 check in ${names.length} sections; 0 fail`, ''].join('\n');
}
const night = (...batches) => batches.map(([text, code]) => `${text}\n@@batch ${code}\n`).join('');

test('main\'s health is each section\'s last word: a failure whose section had no turn still stands, with its night, and none is mended unseen', () => {
  const sections = sectionsOf(4), [a, b, c, d] = sections.map((s) => s.name), baseline = { recorded: { at: '2026-12-11', build: '0000000' }, failing: [{ section: a, what: 'an old one', since: '2026-12-11' }] };
  const turn = (date, text, was, more = {}) => healthOf({ batches: batchesOf(text), sections, was, lib: LIB, baseline, night: date, sha: 'feed' + date.slice(-2), ...more });

  const one = turn('2026-12-28', night([logged({ [a]: { 'it stands': 'ok', 'an old one': 'FAIL' }, [b]: { 'it slides': 'FAIL', 'it rests': 'once' } }), 1]), null);
  assert.equal(one.ratchet.complete, true, one.ratchet.why);
  assert.deepEqual([one.ratchet.whole, one.ratchet.sectionsRan, one.ratchet.sectionsListed, one.ratchet.known, one.ratchet.freshCount, one.ratchet.flakyOnce.length], [false, 2, 4, 1, 1, 1]);
  assert.deepEqual(one.ratchet.fresh, [{ section: b, what: 'it slides' }]);
  assert.equal(one.checks.failing, null, 'main has no count before each section has had a turn');
  assert.match(one.checks.why, /^2 sections of 4 ran tonight, and main is counted once each has had a turn: 2 have not\. New: section 2 › it slides$/);

  // the second night: the others. The failure of the first stands, though nobody looked
  const two = turn('2026-12-29', night([logged({ [c]: { 'it turns': 'ok' } }), 0], [logged({ [d]: { 'it opens': 'FAIL' } }), 1]), one.kept);
  assert.deepEqual(two.ratchet.fresh, [{ section: b, what: 'it slides (as of the night of 2026-12-28)' }, { section: d, what: 'it opens' }]);
  assert.deepEqual([two.checks.complete, two.checks.failing, two.checks.total, two.checks.why], [true, 3, 6, null]);
  assert.deepEqual(two.checks.failingNames, ['an old one', 'it slides', 'it opens']);
  assert.deepEqual(two.checks.sections, { [a]: 1, [b]: 1, [d]: 1 });

  // the third: one is mended, and the list has taken up the other; a section has left the checks
  const taken = { ...baseline, failing: [...baseline.failing, { section: d, what: 'it opens', since: '2026-12-30' }] };
  const three = turn('2026-12-30', night([logged({ [b]: { 'it slides': 'ok', 'it rests': 'ok' } }), 0]), two.kept, { baseline: taken, sections: sections.filter((s) => s.name !== c) });
  assert.deepEqual([three.ratchet.freshCount, three.checks.failing, three.checks.total], [0, 2, 5]);
  assert.deepEqual(Object.keys(three.kept.sections).sort(), sections.filter((s) => s.name !== c).map((s) => s.id).sort());

  // the fourth: what had held breaks, and it is said when and where it held; so it is the night after, and once it is looked at again
  const broke = 'it rests (it held on the night of 2026-12-30, at feed30)', rest = { baseline: taken, sections: sections.filter((s) => s.name !== c) };
  const four = turn('2026-12-31', night([logged({ [b]: { 'it slides': 'ok', 'it rests': 'FAIL' } }), 1]), three.kept, rest), five = turn('2027-01-01', night([logged({ [a]: { 'it stands': 'ok' } }), 0]), four.kept, rest);
  const six = turn('2027-01-02', night([logged({ [b]: { 'it slides': 'ok', 'it rests': 'FAIL' } }), 1]), five.kept, rest);
  assert.deepEqual([four, five, six].map((n) => n.ratchet.fresh), [[{ section: b, what: broke }], [{ section: b, what: `${broke} (as of the night of 2026-12-31)` }], [{ section: b, what: broke }]]);
});

test('a night that is cut, or whose batch cannot be judged, keeps what its other batches said, and says which was lost', () => {
  const sections = sectionsOf(3), [a, b, c] = sections.map((s) => s.name), baseline = { failing: [] }, of = (text, was = null) => healthOf({ batches: batchesOf(text), sections, was, lib: LIB, baseline, night: '2026-12-28' });
  const cut = of(night([logged({ [a]: { 'it stands': 'ok' } }), 0], [logged({ [b]: { 'it slides': 'ok' }, [c]: { 'it turns': 'ok' } }, { cut: true }), 124]));
  assert.deepEqual([cut.ratchet.complete, cut.ratchet.sectionsRan, cut.ratchet.freshCount], [true, 1, 0]);
  assert.deepEqual(cut.ratchet.notes, ['a batch of 2 sections ran past its time']);
  assert.deepEqual(sections.map((s) => [cut.kept.sections[s.id].night, cut.kept.sections[s.id].lost]), [['2026-12-28', undefined], ['', 1], ['', 1]], 'the sections of the lost batch have had no turn');
  assert.match(cut.checks.why, /^1 section of 3 ran tonight, .*: 2 have not/);
  const ended = of(`${logged({ [a]: { 'it stands': 'ok' } })}\n@@batch 0\n${logged({ [b]: { 'it slides': 'ok' } }, { cut: true })}`);
  assert.deepEqual([ended.ratchet.notes, Object.keys(ended.kept.sections)], [['the night ended in a batch of 1 section'], [sections[0].id]], 'and one that only the night cut short is not held against its sections');
  const spoilt = of(night([logged({ [a]: { 'it stands': 'ok' } }, { spoilt: 'worker worker-2 exited abnormally during "section 1"' }), 2]), { sections: { [sections[1].id]: { night: '2026-12-27', ms: 5000, total: 1, failing: [], fresh: [] } } });
  assert.deepEqual([spoilt.ratchet.complete, spoilt.ratchet.freshCount, spoilt.checks.failing], [false, null, null]);
  assert.match(spoilt.ratchet.why, /a batch was not judged: worker worker-2 exited abnormally during "section 1"/);
  assert.equal(spoilt.kept.sections[sections[1].id].night, '2026-12-27');
  assert.match(of('').ratchet.why, /no batch of the checks ran/);
});

test('a section that never ends takes no other with it for long: what was lost with it comes first and in fewer, and alone it is a failure with a name', () => {
  const sections = sectionsOf(60), stuck = sections[4], names = new Map(sections.map((s) => [s.id, s.name])), sizes = [];
  let r = null;
  const go = (n, isStuck) => {
    const batches = planChecks({ sections, was: r?.kept, seconds: 900, jobs: 4 });
    assert.ok(batches.every((b, i) => !i || !b.ids.includes(stuck.id) || !isStuck || batches.slice(0, i).every((c) => c.ids.length <= 32)));
    const of = (ids) => Object.fromEntries(ids.map((id) => [names.get(id), { 'it stands': 'ok' }])), hangs = (ids) => isStuck && ids.includes(stuck.id);
    sizes.push(batches.find((b) => b.ids.includes(stuck.id)).ids.length);
    r = healthOf({ batches: batchesOf(night(...batches.map(({ ids }) => (hangs(ids) ? [logged(of(ids), { cut: true }), 124] : [logged(of(ids)), 0])))), sections, was: r?.kept, lib: LIB, baseline: { failing: [] }, night: `2026-12-2${n}` });
  };
  for (let n = 1; n <= 4; n++) go(n, true);
  assert.ok(sizes[0] > 8 && sizes[1] === 8 && sizes[2] === 2 && sizes[3] === 1, `it is in batches of ${sizes}`);
  assert.equal(Object.values(r.kept.sections).filter((s) => s.night).length, 60, 'all the others have had their turn meanwhile');
  assert.deepEqual(r.ratchet.fresh, [{ section: stuck.name, what: 'the section never ends, alone too' }]);
  assert.deepEqual([r.checks.failing, r.checks.total], [1, 60]);
  go(5, false);
  assert.deepEqual([r.ratchet.freshCount, r.checks.failing, sizes.at(-1), r.kept.sections[stuck.id].lost], [0, 0, 1, undefined], 'and once it ends it is one of them again');
});
