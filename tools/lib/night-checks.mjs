// night-checks.mjs — main's browser checks over several nights: which of them the mini's lab runs tonight, and main's health put together from what each section said when it last had its turn.
//
// The lab had one run of all of them, judged at its end alone, and 25 minutes for it. Over 400 sections take an hour and more: on each of the thirteen nights from 15 to 27 Dec 2026 the run was stopped before its
// end and nothing was judged, so nobody was told what broke main, or when (QUEUE.md, 2). Now a night takes the sections whose turn is the longest ago, as many as its minutes are for, in batches that are judged one by
// one: a night that is cut short loses a batch and not itself. Some 400 sections are through in about three nights.
//
// What is kept from night to night (health.json in the lab's folder): for each section the night of its last turn, main's commit then, how long it took, how many checks it has and which failed. One that had no turn
// tonight keeps its word: what failed in it still fails, and is not mended because nobody looked.
//
// A section that never ends takes its batch with it. So what was lost with a batch comes first the next night and in smaller ones, of eight, of two and then alone; and what does not end alone is a failure like any other.
//
// Used by tools/jerk-daily/lab/mini-lab.sh (by way of mini-result.mjs --plan-checks) and mini-result.mjs. Pure functions; tried in test/night-checks.test.js.

/** A section that was never timed takes so long, s; a batch goes on for so long at the least; and so much of the time is for the sections: the rest goes to the build, the browsers' starts and the new failures, which run once more alone. */
const UNTIMED = 30, BATCH = 240, FOR_SECTIONS = 0.8;

/**
 * Tonight's batches, [{ limit, ids }], the slowest sections first: those that take about as long as one another are together, for a batch lasts as long as its longest. `limit`: the seconds after which one is stopped.
 *   sections   [{ id, name, solo }], as tools/check.mjs --list-json has them;   was   what is kept (health.json);   seconds, jobs   how long there is, and how many run at a time (one that is `solo` runs alone)
 */
export function planChecks({ sections, was = null, seconds, jobs = 4 }) {
  const kept = was?.sections ?? {}, all = sections.map((s, i) => ({ id: s.id, night: kept[s.id]?.night ?? '', lost: kept[s.id]?.lost ?? 0, at: i, takes: (kept[s.id]?.ms ? kept[s.id].ms / 1000 : UNTIMED) * (s.solo ? jobs : 1) }));
  // (those that never had a turn come first, every third of them: a night has some of each part of the page)
  all.sort((a, b) => (a.night < b.night ? -1 : a.night > b.night ? 1 : a.night ? a.at - b.at : (a.at % 3) - (b.at % 3) || a.at - b.at));
  let room = FOR_SECTIONS * seconds * jobs;
  const mine = all.filter((s) => { if (s.takes > room) return false; room -= s.takes; return true; });
  const batches = [];
  let ids = [], sum = 0, longest = 0, lost = 0;
  const close = () => { if (ids.length) batches.push({ limit: Math.round(2 * Math.max(longest, sum / jobs) + BATCH), ids }); ids = []; sum = longest = 0; };
  for (const s of mine.sort((a, b) => b.lost - a.lost || b.takes - a.takes)) {
    if (s.lost !== lost) close();
    lost = s.lost; ids.push(s.id); sum += s.takes; longest = Math.max(longest, s.takes);
    if (sum / jobs >= Math.max(BATCH, longest) || (lost && ids.length >= 32 >> (2 * lost))) close();
  }
  close();
  return batches;
}

/** The batches of a night's log, { text, code }: each ends with a line of the lab's, `@@batch <its exit code>`; one that has none was cut with the night (`night`). */
export function batchesOf(text) {
  const parts = String(text ?? '').split(/^@@batch (\d+)$/m), out = [];
  for (let i = 0; i < parts.length; i += 2) if (parts[i].trim()) out.push({ text: parts[i], ...(parts[i + 1] === undefined ? { code: 124, night: true } : { code: Number(parts[i + 1]) }) });
  return out;
}

const cut = (s, n) => (String(s ?? '').length > n ? `${String(s).slice(0, n - 1)}…` : String(s ?? ''));
const brief = (c) => ({ section: cut(c.section, 300), what: cut(c.what, 400), ...(c.more ? { more: cut(c.more, 200) } : {}), ...(c.fingerprint ? { fingerprint: c.fingerprint } : {}), key: c.key });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Main's health after a night.
 *   batches    batchesOf the night's log;   sections   the checks as main has them now;   was   what was kept;   lib, baseline   main's own tools/lib/ratchet.mjs and test/check-baseline.json
 *   night, sha   tonight's key and main's commit
 * → { kept, ratchet, checks }: what is kept for the next night, and the two parts of the lab's result (tools/jerk-daily/CONTRACT.md). `ratchet` is the night's own part, `whole: false`, and `fresh` has every new failure
 * that stands: tonight's, and with its night one that a section had when it was last looked at; and with each the night and the commit at which it was seen to hold. `checks` is all of main: null counts until each section has had a turn, and `why` says so and what is new meanwhile.
 */
export function healthOf({ batches, sections, was = null, lib, baseline, night, sha = null }) {
  const listed = new Map(sections.map((s) => [s.id, s.name])), kept = {}, named = lib.baselineKeys(baseline), astray = [], reasons = [], sum = { total: 0, failed: 0, known: 0, quiet: 0 }, mended = [], gone = [], flaky = [];
  // (a section that has left the checks goes with its failures, and what the list has taken up since is new no more. A record of another form than these is none: that section has its turn again)
  for (const [id, s] of Object.entries(was?.sections ?? {})) if (listed.has(id) && Array.isArray(s?.fresh) && Array.isArray(s.failing)) kept[id] = { ...s, fresh: s.fresh.filter((f) => !named.has(f.key)) };
  let ran = 0, build = null;
  for (const b of batches) {
    const v = lib.evaluateRatchetTranscript(b.text, baseline, { whole: false, exitCode: b.code }), run = v.parsedPass1;
    if (!v.valid) {
      const its = (run?.plan?.selectedSections ?? []).filter((s) => listed.has(s.id)), late = b.code === 124 || b.code === 137, down = /exited abnormally/.test(v.invalidReasons.join(' '));
      reasons.push(b.night ? `the night ended in a batch of ${plural(its.length, 'section')}` : late ? `a batch of ${plural(its.length, 'section')} ran past its time` : `a batch was not judged: ${cut(v.invalidReasons[0], 200)}`);
      if (b.night || !(late || down)) continue;
      const alone = its.length === 1 && kept[its[0].id]?.lost >= 2 && { what: late ? 'the section never ends, alone too' : 'the section takes its browser down, alone too' };
      for (const { id, name } of its) kept[id] = alone ? { night, sha, ms: null, total: 1, failing: [alone.what], fresh: [{ section: cut(name, 300), ...alone, key: lib.keyOf(name, alone.what) }], lost: 3 } : { night: '', total: 0, failing: [], fresh: [], ...kept[id], lost: (kept[id]?.lost ?? 0) + 1 };
      continue;
    }
    const once = new Set(v.flaky.map((c) => c.key)), fails = run.checks.filter((c) => c.status === 'FAIL' && !once.has(c.key));
    for (const r of run.sectionRecords) {
      const mine = (c) => c.section === r.section, last = kept[r.sectionId];
      // (when it was seen to hold: the commits since then are the ones to ask)
      const held = (f) => last?.fresh.find((o) => o.key === f.key)?.held ?? (last?.night && !last.failing.includes(f.what) ? { night: last.night, sha: last.sha } : null);
      kept[r.sectionId] = { night, sha, ms: r.ms, total: r.count, failing: fails.filter(mine).map((c) => cut(c.what, 400)), fresh: v.fresh.filter(mine).map(brief).map((f) => ({ ...f, held: held(f) })) };
      ran++;
    }
    astray.push(...v.fresh.filter((c) => !run.sectionRecords.some((r) => r.section === c.section)).map(brief));      // (an error that no section owns)
    for (const k of ['total', 'failed', 'known', 'quiet']) sum[k] += v.counts[k] ?? 0;
    mended.push(...v.mended.map(brief)); gone.push(...v.gone.map(brief)); flaky.push(...v.flaky.map(brief));
    build ??= v.build ?? null;
  }
  const words = (f, s) => `${f.what}${f.held ? ` (it held on the night of ${f.held.night}${f.held.sha ? `, at ${f.held.sha.slice(0, 7)}` : ''})` : ''}${s.night === night ? '' : ` (as of the night of ${s.night})`}`;
  const at = Object.entries(kept).filter(([, s]) => s.night), standing = at.flatMap(([id, s]) => s.fresh.map(({ held, ...f }) => ({ ...f, section: cut(listed.get(id), 300), what: words({ ...f, held }, s) })));
  const fresh = [...astray, ...standing].map(({ key, ...f }) => f), never = sections.length - at.length, judged = ran > 0;
  const ratchet = {
    ran: true, complete: judged, valid: judged, invalidReasons: reasons, via: 'lib', whole: judged && ran >= sections.length, sectionsRan: ran, sectionsListed: sections.length, ...sum,
    freshCount: judged ? fresh.length : null, fresh: judged ? fresh.slice(0, 60) : [], mended: mended.slice(0, 60), mendedCount: judged ? mended.length : null, gone: gone.slice(0, 60), goneCount: judged ? gone.length : null,
    flakyOnce: flaky.slice(0, 40), rerun: null, rerunCut: false, said: null, build, why: judged ? null : reasons[0] ?? 'no batch of the checks ran', notes: judged ? reasons : [],
    baseline: { count: baseline.failing.length, at: baseline.recorded?.at ?? null, build: baseline.recorded?.build ?? null },
  };
  const failing = at.flatMap(([, s]) => s.failing), total = at.reduce((n, [, s]) => n + s.total, 0), tonight = plural(ran, 'section');
  const checks = never || !judged ? {
    complete: false, failing: null, total: null, passed: null, unjudged: null, failingNames: null, sections: null, unplaced: null,
    why: !judged ? ratchet.why : `${tonight} of ${sections.length} ran tonight, and main is counted once each has had a turn: ${never} have not. ${fresh.length ? `New: ${fresh.slice(0, 5).map((f) => `${cut(f.section, 70)} › ${cut(f.what, 160)}`).join('; ')}${fresh.length > 5 ? `; and ${fresh.length - 5} more` : ''}` : 'Nothing new fails so far'}`,
  } : {
    complete: true, failing: failing.length, total, passed: total - failing.length, unjudged: null, failingNames: [...new Set(failing)], unplaced: 0, why: null,
    sections: Object.fromEntries(at.filter(([, s]) => s.failing.length).map(([id, s]) => [listed.get(id), s.failing.length])),
  };
  return { kept: { schema: 'orbiflow-night-health/v1', night, sections: kept }, ratchet, checks };
}
