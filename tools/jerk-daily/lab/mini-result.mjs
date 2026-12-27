// lab/mini-result.mjs — turns one night's run folder on the mini into one JSON result (schema jerk-daily/mini-lab/v2).
// mini-lab.sh runs it beside itself:
//   node mini-result.mjs --run <run folder> --out <file> --repo <the lab's clone> --work <the lab's folder> --date <night> --started <s>
//        [--load-max 8] [--load-wait-min 15] [--deadline-min 45] [--steps clocks,play4x,stepped,ratchet]
//   node mini-result.mjs --known-traces <id,id> --traces-file <traces.mjs>      (prints the ids that file knows)
//   node mini-result.mjs --plan-checks --run … --repo … --work … --seconds <s> --jobs <n>
//        (tonight's part of the browser checks: a line a batch, its limit in seconds and its sections' ids; <run>/sections.json has all of them)
// lib/lab/mini.mjs reads the result and makes the LabResult. The functions are exported for its tests.
//
// The run's files (each step writes its own; a file that is not there is a step that did not run):
//   clocks.out/.err/.code/.sec/.cap, clocks-posts.txt     tools/clocks-sweep.mjs, as it is
//   play4x.json/.out/.err/.code/.sec/.cap                 lab/play4x.mjs (its JSON is rewritten after every case)
//   stepped.json/.err/.code/.sec/.size, traces.txt, stepped-posts.txt    tools/perf/stepped-cost.mjs
//   meters.json/.out/.err/.code/.sec                      tools/meter-net.mjs --night: the page's own meters over a fifth of the net's views
//   ratchet.out/.err/.code/.sec/.cap, ratchet.skip        tools/ratchet.mjs --jobs 4, a batch of sections after the other, or why it did not start
//   sections.json, batches.txt                            all the sections of the checks that night, and the batches made of them
//   head.txt, cases.json, free-kb.txt, load-*.txt, notes.txt, problems.txt
// Main's health is read with the clone's own tools/lib/ratchet.mjs against its test/check-baseline.json, the way
// tools/ratchet.mjs reads it, and put together over the nights by its tools/lib/night-checks.mjs: <work>/health.json has what
// each section said at its last turn. A log of one whole run (a run folder from before 28 Dec 2026) is read as it was: ratchetOf.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCHEMA = 'jerk-daily/mini-lab/v2';
const num = (v) => { const n = Number(String(v ?? '').trim()); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const tail = (text, n = 6) => String(text ?? '').split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(-n).join('\n').slice(0, 1500) || null;
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const timedOutCode = (code) => code === 124 || code === 137;

// ------------------------------------------------------------------------------------------------ check.mjs's output
/**
 * tools/check.mjs prints "# <section>", then one line per check, `ok   <what>[  <more>]`, `FAIL <what>[  <more>]` or
 * `n/a  <what>…`, then `N of M checks passed[; K not judged …][ (Xs, J workers)]` (one process, as with --jobs 1 or
 * --filter on one section, prints no time). A check's name is its `what`: the text
 * before the first double space (its measurements follow that). Used where the clone's tools/lib/ratchet.mjs is not.
 */
export function parseCheckOutput(text) {
  let okLines = 0, failLines = 0, naLines = 0, summary = null, summaryCount = 0;
  const names = [];
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith('@@orbiflow-')) continue;
    const m = /^(\d+) of (\d+) checks passed(?:; (\d+) not judged.*?)?(?:\s*\(([\d.]+)s, (\d+) workers?\))?\s*$/.exec(line);
    if (m) { summaryCount++; summary = { passed: +m[1], total: +m[2], unjudged: m[3] ? +m[3] : 0, seconds: m[4] ? +m[4] : null, workers: m[5] ? +m[5] : null, line }; continue; }
    if (line.startsWith('ok  ')) okLines++;
    else if (line.startsWith('n/a  ')) naLines++;
    else if (line.startsWith('FAIL ')) { failLines++; const name = line.slice(5).split('  ')[0].trim(); if (name) names.push(name); }
  }
  const parsedTotal = okLines + failLines;
  const valid = Boolean(
    summary
    && summaryCount === 1
    && summary.total === parsedTotal
    && summary.passed === okLines
    && summary.total - summary.passed === failLines
    && (summary.unjudged === naLines || (summary.unjudged === 0 && naLines === 0)),
  );
  return {
    complete: Boolean(summary && valid),
    valid,
    passed: summary ? summary.passed : okLines,
    total: summary ? summary.total : parsedTotal,
    failing: summary ? summary.total - summary.passed : failLines,
    unjudged: summary ? summary.unjudged : naLines,
    failingNames: [...new Set(names)],
    seconds: summary?.seconds ?? null,
    workers: summary?.workers ?? null,
    summaryLine: summary?.line ?? null,
  };
}

// ------------------------------------------------------------------------------------------------ the ratchet
// tools/ratchet.mjs's own lines (its source: the re-run, the report's head, its lists, the line of a run not whole)
export const RERUN_RE = /^(\d+) new failures? in (\d+) sections?: run once more, alone$/;
const ONCE_RE = /^failed once and passed alone \((\d+)\)/;
const HEAD_RE = /^ratchet: (\d+) checks? in (\d+) sections?; (\d+) fail(?:, (\d+) of them NEW|, each named in .+)?$/;
const INVALID_HEAD_RE = /^ratchet: INVALID\b/;
const NOT_WHOLE_RE = /^\((\d+) of (\d+|\?) sections ran: the others are not judged\)$/;
const LIST_RE = /^(NEW failures|mended|gone) \((\d+)\):/;
const ITEM_RE = /^ {2}- \[(.*?)\] (.*)$/;
const VERDICT_MARKER = '@@orbiflow-verdict-v1 ';

/** The ratchet's output in its parts: the whole run's lines, the re-run's (new failures run once more, alone), and
 *  the report (from its "ratchet: …" line on), plus any embedded structured verdict JSON. */
export function splitRatchet(text) {
  const lines = String(text ?? '').split('\n').map((l) => l.replace(/\r$/, ''));
  let embeddedVerdict = null;
  let embeddedVerdictMalformed = false;
  for (const l of lines) {
    if (l.startsWith(VERDICT_MARKER)) {
      try { embeddedVerdict = JSON.parse(l.slice(VERDICT_MARKER.length)); }
      catch { embeddedVerdictMalformed = true; }
    }
  }
  const rep = lines.findIndex((l) => HEAD_RE.test(l) || INVALID_HEAD_RE.test(l));
  const end = rep >= 0 ? rep : lines.length;
  const at = lines.slice(0, end).findIndex((l) => RERUN_RE.test(l.trim()));
  return {
    first: lines.slice(0, at >= 0 ? at : end).filter((l) => !l.startsWith(VERDICT_MARKER)),
    again: at >= 0 ? lines.slice(at + 1, end).filter((l) => !ONCE_RE.test(l) && !ITEM_RE.test(l) && !l.startsWith(VERDICT_MARKER)) : [],
    rerun: at >= 0 ? lines[at].trim() : null,
    report: rep >= 0 ? lines.slice(rep).filter((l) => !l.startsWith(VERDICT_MARKER)) : [],
    embeddedVerdict,
    embeddedVerdictMalformed,
  };
}

/** The ratchet's report read back: its head's counts, its NEW, mended and gone lists (as it shortens them), the flaky
 *  checks left in, and whether the run was whole. */
export function readReport(lines) {
  const out = { head: null, invalidLine: null, fresh: [], mended: [], gone: [], quiet: 0, notWhole: null };
  let list = null;
  for (const line of lines ?? []) {
    if (INVALID_HEAD_RE.test(line)) { out.invalidLine = line; list = null; continue; }
    const h = HEAD_RE.exec(line);
    if (h) { out.head = { total: +h[1], sections: +h[2], failed: +h[3], fresh: h[4] ? +h[4] : 0, line }; list = null; continue; }
    const l = LIST_RE.exec(line);
    if (l) { list = l[1] === 'NEW failures' ? out.fresh : l[1] === 'mended' ? out.mended : out.gone; continue; }
    const it = ITEM_RE.exec(line);
    if (it && list) {
      const more = it[2].indexOf('  ');
      list.push({ section: it[1], what: (more < 0 ? it[2] : it[2].slice(0, more)).trim(), more: more < 0 ? '' : it[2].slice(more + 2).trim() });
      continue;
    }
    list = null;
    const q = /^(\d+) flaky checks? named in the baseline passed this time/.exec(line);
    if (q) { out.quiet = +q[1]; continue; }
    const w = NOT_WHOLE_RE.exec(line.trim());
    if (w) out.notWhole = { ran: +w[1], of: w[2] === '?' ? null : +w[2] };
  }
  return out;
}

const named = (c) => ({
  section: cut(c.section, 300),
  what: cut(c.what, 400),
  ...(c.more ? { more: cut(c.more, 200) } : {}),
  ...(c.fingerprint ? { fingerprint: c.fingerprint } : {}),
});

/**
 * Main's health from the ratchet's run, evaluated through the unified verdict engine in the clone's
 * tools/lib/ratchet.mjs (or the embedded structured verdict / report fallback when the clone's lib is absent).
 * -> {ratchet, checks}: `checks` keeps v2's fields for lib/score.mjs (failing, total, failingNames, …), null counts
 * when the run did not finish or was invalid.
 */
export function ratchetOf({ text, code = null, cap = null, seconds = null, skip = null, err = null, lib = null, baseline = null } = {}) {
  if (skip) return { ratchet: { ran: false, why: String(skip).trim() }, checks: { complete: false, failing: null, total: null, passed: null, failingNames: null, why: String(skip).trim() } };
  if (text == null && code == null) return { ratchet: null, checks: null };
  const parts = splitRatchet(text);
  const rep = readReport(parts.report);
  const timedOut = timedOutCode(code);
  const hasUnified = typeof lib?.evaluateRatchetTranscript === 'function';
  const canLib = hasUnified || (typeof lib?.parseRun === 'function' && typeof lib?.compare === 'function');
  const plain = parseCheckOutput(parts.first.join('\n'));
  const secondPlain = parts.rerun ? parseCheckOutput(parts.again.join('\n')) : null;
  const embedded = parts.embeddedVerdict;

  const ratchet = {
    ran: true, code, seconds, cap, timedOut, complete: false, valid: false, invalidReasons: [],
    via: canLib ? 'lib' : embedded ? 'verdict' : 'report', whole: null, sectionsRan: null, sectionsListed: null,
    total: null, failed: null, freshCount: null, fresh: [], known: null, mended: [], mendedCount: null,
    gone: [], goneCount: null, quiet: null, flakyOnce: [],
    rerun: parts.rerun, rerunCut: false, said: rep.head?.line ?? rep.invalidLine ?? null,
    baseline: null, build: null, why: null, notes: [],
  };
  if (baseline && Array.isArray(baseline.failing)) {
    ratchet.baseline = { count: baseline.failing.length, at: baseline.recorded?.at ?? null, build: baseline.recorded?.build ?? null };
  }

  let run = null;
  let unified = null;
  if (hasUnified && baseline && Array.isArray(baseline.failing)) {
    try {
      unified = lib.evaluateRatchetTranscript(text, baseline, {
        whole: !rep.notWhole,
        exitCode: code,
        sectionsListed: rep.notWhole?.of ?? null,
      });
      run = unified.parsedPass1;
    } catch (e) {
      ratchet.notes.push(`the clone's tools/lib/ratchet.mjs could not evaluate the run (${cut(e?.message ?? e, 120)})`);
    }
  } else if (canLib) {
    try { run = lib.parseRun(parts.first.join('\n')); }
    catch (e) { ratchet.notes.push(`the clone's tools/lib/ratchet.mjs could not read the run (${cut(e?.message ?? e, 120)})`); }
  }

  const pass1Valid = run ? (Boolean(run.said) && run.valid !== false) : plain.complete;
  const finishedByExit = (code === 0 || code === 1) && (Boolean(rep.head) || Boolean(embedded && embedded.valid === true));
  let finished = finishedByExit && pass1Valid && !parts.embeddedVerdictMalformed;

  if (unified) {
    ratchet.valid = Boolean(unified.valid);
    ratchet.invalidReasons = unified.invalidReasons || [];
    ratchet.build = unified.build || null;
    ratchet.rerunCut = Boolean(parts.rerun && (!unified.parsedPass2?.said || unified.parsedPass2?.valid === false));
    finished = Boolean(unified.valid) && (code === 0 || code === 1);
    ratchet.complete = finished;
    ratchet.whole = finished ? Boolean(unified.whole) : null;
    ratchet.sectionsRan = run ? run.sections.length : rep.notWhole?.ran ?? rep.head?.sections ?? null;
    ratchet.sectionsListed = unified.sectionsListed ?? rep.notWhole?.of ?? (finished && unified.whole ? ratchet.sectionsRan : null);
    ratchet.total = run ? run.total : unified.counts.total;
    ratchet.failed = run ? run.failed : unified.counts.failed;
    if (finished) {
      ratchet.fresh = unified.fresh.map(named).slice(0, 60);
      ratchet.freshCount = unified.fresh.length;
      ratchet.flakyOnce = unified.flaky.map(named).slice(0, 40);
      ratchet.known = unified.known.length;
      ratchet.mended = unified.mended.map(named).slice(0, 60);
      ratchet.mendedCount = unified.mended.length;
      ratchet.gone = unified.gone.map(named).slice(0, 60);
      ratchet.goneCount = unified.gone.length;
      ratchet.quiet = unified.quiet.length;
      if (rep.head && rep.head.fresh !== unified.fresh.length) {
        ratchet.notes.push(`the report header counted ${rep.head.fresh} new failures and the unified verdict counted ${unified.fresh.length}: the unified verdict stands`);
      }
    } else if (unified.partialFresh != null) {
      ratchet.partialFresh = unified.partialFresh;
    }
  } else {
    // Legacy lib (without evaluateRatchetTranscript) or standalone fallback
    if (parts.rerun && secondPlain && !secondPlain.complete) {
      finished = false;
      ratchet.rerunCut = true;
      ratchet.invalidReasons.push('retry pass did not finish or failed footer validation');
    }
    if (!plain.valid && plain.summaryLine) {
      finished = false;
      ratchet.invalidReasons.push('pass 1 footer does not match parsed check lines');
    }
    if (embedded && embedded.valid === false) {
      finished = false;
      ratchet.invalidReasons.push(...(embedded.invalidReasons || ['embedded verdict reported invalid']));
    }
    if (parts.embeddedVerdictMalformed) {
      finished = false;
      ratchet.invalidReasons.push('malformed embedded verdict JSON');
    }
    ratchet.complete = finished;
    ratchet.valid = finished;
    ratchet.whole = finished ? (embedded ? Boolean(embedded.whole) : !rep.notWhole) : null;
    ratchet.sectionsRan = run ? run.sections.length : embedded?.sectionsRan ?? rep.notWhole?.ran ?? rep.head?.sections ?? null;
    ratchet.sectionsListed = embedded?.sectionsListed ?? rep.notWhole?.of ?? (finished && !rep.notWhole ? ratchet.sectionsRan : null);
    ratchet.total = run ? run.total : embedded?.counts?.total ?? rep.head?.total ?? (pass1Valid ? plain.total : null);
    ratchet.failed = run ? run.failed : embedded?.counts?.failed ?? rep.head?.failed ?? (pass1Valid ? plain.failing : null);
    ratchet.build = embedded?.build ?? null;

    if (run && baseline && Array.isArray(baseline.failing)) {
      try {
        const v = lib.compare(run, baseline, { whole: finished ? !rep.notWhole : false });
        let fresh = v.fresh;
        if (parts.rerun) {
          const second = lib.parseRun(parts.again.join('\n'));
          const status = new Map(second.checks.map((c) => [c.key, c.status]));
          const once = fresh.filter((c) => status.get(c.key) === 'ok');
          ratchet.flakyOnce = once.map(named).slice(0, 40);
          fresh = fresh.filter((c) => !once.includes(c));
          ratchet.rerunCut = !second.said;
        }
        ratchet.fresh = fresh.map(named).slice(0, 60);
        ratchet.freshCount = fresh.length;
        ratchet.known = v.known.length;
        ratchet.mended = v.mended.map(named).slice(0, 60);
        ratchet.mendedCount = v.mended.length;
        ratchet.gone = v.gone.map(named).slice(0, 60);
        ratchet.goneCount = v.gone.length;
        ratchet.quiet = v.quiet.length;
      } catch (e) {
        ratchet.notes.push(`the run could not be set against the baseline here (${cut(e?.message ?? e, 120)})`);
      }
    }
    if (ratchet.freshCount == null && finished) {
      if (embedded && embedded.valid) {
        ratchet.via = 'verdict';
        ratchet.freshCount = embedded.counts?.fresh ?? (embedded.fresh?.length || 0);
        ratchet.fresh = (embedded.fresh || []).map(named).slice(0, 60);
        ratchet.flakyOnce = (embedded.flaky || []).map(named).slice(0, 40);
        ratchet.known = embedded.counts?.known ?? (embedded.known?.length || 0);
        ratchet.mended = (embedded.mended || []).map(named).slice(0, 60);
        ratchet.mendedCount = embedded.counts?.mended ?? (embedded.mended?.length || 0);
        ratchet.gone = (embedded.gone || []).map(named).slice(0, 60);
        ratchet.goneCount = embedded.counts?.gone ?? (embedded.gone?.length || 0);
        ratchet.quiet = embedded.counts?.quiet ?? (embedded.quiet?.length || 0);
      } else if (rep.head) {
        ratchet.via = 'report';
        ratchet.freshCount = rep.head.fresh;
        ratchet.fresh = rep.fresh.map(named).slice(0, 60);
        ratchet.mended = rep.mended.map(named).slice(0, 60);
        ratchet.mendedCount = rep.mended.length;
        ratchet.gone = rep.gone.map(named).slice(0, 60);
        ratchet.goneCount = rep.gone.length;
        ratchet.quiet = rep.quiet;
      }
    }
  }

  if (!finished) {
    const capMin = Math.round((cap ?? 0) / 60);
    const errLine = tail(err, 1) ? `: ${tail(err, 1)}` : '';
    const invalidDetail = ratchet.invalidReasons.length ? `: ${ratchet.invalidReasons.join('; ')}` : '';
    ratchet.why = timedOut && parts.rerun && pass1Valid
      ? `the whole run finished, but the ratchet's second run of its new failures, alone, ran past the ${capMin} min and was stopped: the new failures are not confirmed and nothing is judged`
      : timedOut ? `the whole run of the checks ran past its ${capMin} min and was stopped: nothing is judged${ratchet.sectionsRan ? ` (${ratchet.sectionsRan} sections had run)` : ''}`
        : code === 2 ? `the ratchet judged nothing (exit 2)${invalidDetail || errLine}`
          : ratchet.invalidReasons.length ? `the ratchet run was invalid${invalidDetail}`
            : `the ratchet gave no verdict (exit ${code ?? '?'})${errLine}`;
    // an unfinished or invalid run judges nothing: what it had found so far is kept as partialFresh only
    if (ratchet.freshCount != null && ratchet.partialFresh == null) ratchet.partialFresh = ratchet.freshCount;
    Object.assign(ratchet, { freshCount: null, fresh: [], flakyOnce: [], known: null, mended: [], mendedCount: null, gone: [], goneCount: null, quiet: null });
  }

  // v2's fields, from the whole run (not the re-run): lib/score.mjs's main health reads them
  const fails = run ? run.checks.filter((c) => c.status === 'FAIL') : null;
  const sections = {};
  for (const c of fails ?? []) sections[c.section] = (sections[c.section] ?? 0) + 1;
  const checks = pass1Valid
    ? {
      complete: true,
      failing: run ? run.failed : plain.failing,
      total: run ? run.total : plain.total,
      passed: run ? run.total - run.failed : plain.passed,
      unjudged: run ? run.checks.filter((c) => c.status === 'n/a').length : plain.unjudged,
      failingNames: [...new Set(run ? fails.map((c) => c.what) : plain.failingNames)],
      sections: run ? sections : null,
      unplaced: run ? 0 : null,
      seconds: plain.seconds,
      workers: plain.workers,
      summaryLine: plain.summaryLine,
      code, cap, timedOut: false,
      why: null,
    }
    : { complete: false, failing: null, total: null, passed: null, unjudged: null, failingNames: null, sections: null, unplaced: null, seconds, code, cap, timedOut,
      why: ratchet.why ?? 'the whole run of the checks printed no valid count', errTail: tail(err) };
  return { ratchet, checks };
}

// ------------------------------------------------------------------------------------------------ clocks-sweep
const CLOCKS_LAST_RE = /^(\d+) of (\d+) cases as they should be(?:; (\d+) FAILED)?/;

// Old logs rounded both readings to two decimal places. If the values
// coincide the recorded event still counts, but its margin is unknown.
function formatClockSample(sample) {
  return sample.replace(/ (\S+) over (\S+)/, (_, score, threshold) =>
    ' · score ' + score + ' · threshold ' + threshold + (score === threshold ? ' · margin unknown' : ''));
}

// A normal Play line reaches 600 characters before the failing assertion.
// Preserve the reasons first and summarize the measurements by action.
// The case name can end in "-play" even when only its drag failed.
function clockFailure(line) {
  const m = /^FAIL ([\w.#*-]{1,100}): (.*)$/.exec(line);
  if (!m) return 'FAIL unrecognized case · see the local lab log';
  const [, name, detail] = m;
  const prefix = `FAIL ${name}: `;
  const split = detail.indexOf(' — ');
  if (split < 0) {
    // An exception can include URLs, paths and arbitrary browser text.
    // Only keep the older short numeric format verbatim.
    if (/^(?:a )?(?:fast drag|slow drag|Play): \d+ (?:ghosts|pops)$/.test(detail)) return line;
    return prefix + 'case stopped · see the local lab log';
  }
  const measurements = detail.slice(0, split);
  const reasons = detail.slice(split + 3).split(/; (?=errors:)/, 1)[0];
  const failure = reasons.startsWith('errors:') ? '' : reasons;
  const summary = failure.split('; ').filter(Boolean).map(reason => {
    const ghosts = /^(\d+) ghosts counted( under Play| in the fast drag)?$/.exec(reason);
    if (ghosts) return (ghosts[2] === ' under Play' ? 'Play' : 'fast drag') + ` · ${ghosts[1]} ghosts counted`;
    if (/^\d+ copies came or went at once(?: under Play)?$/.test(reason) ||
        /^(?:the shutter was on|the scrolls were in the pane's picture) in \d+ of \d+ fast frames$/.test(reason) ||
        /^a frame of (?:the drag|Play) drew nothing$/.test(reason) ||
        /^the sharp picture did not come back(?: after Play)?$/.test(reason) ||
        /^(?:Play did not start|the Clocks are not up|nothing drawn of \d+ copies|the print is [\w-]+)$/.test(reason))
      return reason;
    const alert = /^(\d+) pops on the page's meter (in the slow drag|under Play) \((.*)\)$/.exec(reason);
    if (alert) {
      const samples = alert[3].split(', ').filter(s =>
        /^[\w-]+(?::[\w-]+)? [\d.e+-]+ over [\d.e+-]+(?: [\w-]+>[\w-]+)?$/.test(s));
      return `${alert[2] === 'under Play' ? 'Play' : 'slow drag'} · ${alert[1]} meter pop${alert[1] === '1' ? '' : 's'}` +
        (samples.length ? ' (' + cut(samples.map(formatClockSample).join(', '), 135) + ')' : '');
    }
    return 'other failure · see the local lab log';
  });
  if (/(?:^|; )errors:/.test(detail.slice(split + 3))) summary.push('browser error · see the local lab log');
  const context = [];
  const count = (n, what) => n + ' ' + what + (n === '1' ? '' : 's');
  const play = /; Play at ×([\d.]+): (\d+) of (\d+) frames through the shutter, (\d+) ghosts, (\d+) copies came or went and (\d+) pops on the meter/.exec(measurements);
  if (play) context.push(`Play ×${play[1]} · ${play[2]}/${play[3]} shutter frames · ${count(play[4], 'ghost')} · ${count(play[5], 'copy change')} · ${count(play[6], 'meter pop')}`);
  const fast = /; fast drag: (\d+) of (\d+) frames through the shutter .*?, (\d+) ghosts, (\d+) copies came or went and (\d+) pops on the meter/.exec(measurements);
  if (fast) context.push(`Fast drag · ${fast[1]}/${fast[2]} shutter frames · ${count(fast[3], 'ghost')} · ${count(fast[4], 'copy change')} · ${count(fast[5], 'meter pop')}`);
  const slow = /; slow drag: (\d+) copies and (\d+) pops/.exec(measurements);
  if (slow) context.push(`Slow drag · ${count(slow[1], 'copy change')} · ${count(slow[2], 'meter pop')}`);
  const issue = summary.join(' · ') || 'missing failure reason';
  return cut(prefix + [issue, ...context].join(' | '), 400);
}

/** tools/clocks-sweep.mjs's output: its lines, its last line ("N of M cases as they should be[; K FAILED]"), its FAIL
 *  lines. Its exit 1 is not the lab's error: its FAIL lines go on the page. `posts`: the page's telemetry posts its
 *  browser answered (play4x.mjs as its Playwright). */
export function clocksOf({ text, code = null, seconds = null, cap = null, posts = null } = {}) {
  if (text == null && code == null) return null;
  const lines = String(text ?? '').split('\n').map((l) => l.replace(/\r$/, ''));
  const ok = lines.filter((l) => l.startsWith('ok   ')).length;
  const failLines = lines.filter((l) => l.startsWith('FAIL '));
  const last = [...lines].reverse().find((l) => CLOCKS_LAST_RE.test(l.trim())) ?? null;
  const m = last ? CLOCKS_LAST_RE.exec(last.trim()) : null;
  const timedOut = timedOutCode(code);
  const out = {
    ran: true, code, seconds, cap, timedOut,
    line: m ? m[0] : null,
    cases: m ? +m[2] : ok + failLines.length,
    ok: m ? +m[1] : ok,
    failed: m ? (m[3] ? +m[3] : +m[2] - +m[1]) : failLines.length,
    fails: failLines.slice(0, 40).map(clockFailure),
    posts: num(posts),
    why: null,
  };
  if (!m) out.why = timedOut ? `clocks-sweep ran past its ${Math.round((cap ?? 0) / 60)} min and was stopped after ${ok + failLines.length} cases`
    : `clocks-sweep gave no last line (exit ${code ?? '?'})`;
  return out;
}

// ------------------------------------------------------------------------------------------------ Play at ×4
const CASE_FIELDS = ['id', 'source', 'cell', 'view', 'picked', 'why', 'notes', 'rank', 'from', 'kind', 'profile', 'profileAsked', 'size', 'engine', 'hash', 'rate', 'pathRate', 'pace', 'want', 'shows',
  'status', 'verdict', 'flags', 'frames', 'seconds', 'fps', 'ghostFrames', 'ghostText', 'meterGhostFrames', 'movingFrames', 'shutterCoveredPct', 'ghostStepPx', 'ghostMax',
  'ghostGrade', 'copies', 'blurredFrames', 'pops', 'scriptP50Ms', 'scriptP95Ms', 'gpuP50Ms', 'gpuP95Ms', 'msP50', 'msP95', 'perfFrames', 'playKind', 'telemetry',
  'errors', 'external', 'load1'];

/** lab/play4x.mjs's JSON (schema jerk-daily/play4x/v1), kept to its fields, with the step's exit and time. */
export function play4xOf({ json, err = null, code = null, seconds = null, cap = null } = {}) {
  if (json == null && code == null) return null;
  let j = null;
  if (json && typeof json === 'object') j = json;
  else { try { j = json ? JSON.parse(String(json)) : null; } catch { j = null; } }
  const timedOut = timedOutCode(code);
  const cases = (Array.isArray(j?.cases) ? j.cases : []).filter((c) => c && typeof c === 'object').map((c) => {
    const o = {};
    for (const k of CASE_FIELDS) if (c[k] !== undefined) o[k] = c[k];
    return o;
  });
  const out = {
    ran: true, code, seconds, cap, timedOut,
    schema: j?.schema ?? null, build: j?.build ?? null, buildTs: j?.buildTs ?? null, chrome: j?.chrome ?? null, headless: j ? j.headless !== false : true,
    frames: j?.frames ?? null, profile: j?.profile ?? null, night: j?.night ?? null, notFound: j?.notFound ?? null,
    counts: j?.counts ?? null, errors: Array.isArray(j?.errors) ? j.errors.map(String).slice(0, 6) : [], cases, why: null,
  };
  if (!j) out.why = `play4x wrote no result (exit ${code ?? '?'})${tail(err, 1) ? `: ${tail(err, 1)}` : ''}`;
  else if (timedOut) out.why = `play4x ran past its ${Math.round((cap ?? 0) / 60)} min and was stopped after ${cases.length} cases`;
  return out;
}

// ------------------------------------------------------------------------------------------------ stepped-cost
const actOf = (t) => (t.tab === 'surface' ? 'surface' : (t.actions ?? []).map((a) => (a.kind === 'pointer' ? (a.mode === 'draw' ? 'paint' : 'drag') : a.kind))[0]);

/** stepped-cost.mjs --json (schema orbiflow-stepped-cost/v1) -> one row per trace: its median and slowest-5 % script and
 *  GPU time per frame over the repeats, its errors, and what it showed (from the first run). */
export function summarizeStepped(json, traces = []) {
  const byId = new Map((traces ?? []).map((t) => [t.id, t]));
  const runs = Array.isArray(json?.runs) ? json.runs : [];
  return (Array.isArray(json?.summaries) ? json.summaries : []).filter((s) => s && s.id).map((s) => {
    const mine = runs.filter((r) => r.id === s.id);
    const r0 = mine[0] ?? {};
    const t = byId.get(s.id) ?? {};
    const errors = [...new Set(mine.flatMap((r) => (Array.isArray(r.errors) ? r.errors : [])).map((e) => String(e?.message ?? e).slice(0, 200)))].slice(0, 8);
    return {
      id: s.id, group: s.group ?? t.group ?? null, label: s.label ?? t.label ?? null, priority: s.priority ?? t.priority ?? null,
      sig: r0.sig ?? t.sig ?? null, print: r0.print ?? t.print ?? null, chart: r0.chart ?? t.chart ?? null, tab: t.tab ?? null,
      act: actOf(t) ?? (r0.play ? 'play' : r0.moving ? 'drag' : 'ambient'),
      repeats: s.repeats ?? mine.length, frames: s.frames ?? null,
      scriptP50: round(s.scriptP50, 3), scriptP95: round(s.scriptP95, 3), scriptMax: round(s.scriptMax, 3),
      gpuP50: round(s.gpuP50, 3), gpuP95: round(s.gpuP95, 3), gpuMax: round(s.gpuMax, 3),
      gls: s.gls ?? null, errs: s.errs ?? errors.length, errors,
    };
  });
}

/** What the ruler was asked for and gives no number of: a row with no cost, whose error says why (the pane had no picture, or another one than the trace's). */
export function refusedSteps(json, traces = []) {
  const byId = new Map((traces ?? []).map((t) => [t.id, t]));
  return (Array.isArray(json?.refused) ? json.refused : []).filter((r) => r?.id).map((r) => {
    const t = byId.get(r.id) ?? {};
    return { id: r.id, group: t.group ?? null, label: r.label ?? t.label ?? null, priority: t.priority ?? null, sig: t.sig ?? null, print: t.print ?? null, chart: t.chart ?? null, tab: t.tab ?? null, act: actOf(t) ?? null,
      repeats: 0, frames: null, scriptP50: null, scriptP95: null, scriptMax: null, gpuP50: null, gpuP95: null, gpuMax: null, gls: null, errs: 1, errors: [`not timed: ${cut(r.why, 240)}`] };
  });
}

/** The trace ids a traces.mjs knows, of those asked for, in the asked order. */
export function knownTraces(ids, traces) {
  const have = new Set((traces ?? []).map((t) => t.id));
  return String(ids ?? '').split(',').map((s) => s.trim()).filter((id) => id && have.has(id)).filter((id, i, a) => a.indexOf(id) === i);
}

export async function loadTraces(file) {
  const m = await import(pathToFileURL(file).href);
  return [...(m.TRACES ?? []), ...(m.TELEMETRY_TRACES ?? [])];
}

// ------------------------------------------------------------------------------------------------ the page's own meters
/** tools/meter-net.mjs --out (schema orbiflow-meter-net/v1) -> how many views were gone through, and what the meters got wrong in them, each as a check that failed. */
export function metersOf({ json, code = null, seconds = null, err = null } = {}) {
  if (json == null && code == null) return null;
  const { rows = null, listed = null, build = null } = json ?? {}, wrong = [];
  for (const r of rows ?? []) {
    const say = (what) => wrong.push({ section: cut(`the page's meters in ${r.name}`, 300), what: cut(what, 400) });
    for (const f of r.found ?? []) if (!f.known) say(`${f.at}: ${f.what}`);
    if (r.note && !r.stands) say(r.note);
    if (r.errors?.length) say(`errors: ${r.errors.join(' | ')}`);
  }
  return { ran: true, code, seconds, build, listed, views: rows ? rows.length : null, unseen: (rows ?? []).filter((r) => r.unseen).map((r) => r.name), known: (rows ?? []).flatMap((r) => r.found ?? []).filter((f) => f.known).length, wrong,
    why: rows ? null : timedOutCode(code) ? 'the walk through the views ran past its time and gave no answer' : `meter-net gave no answer (exit ${code ?? '?'})${tail(err, 1) ? `: ${tail(err, 1)}` : ''}` };
}

// ------------------------------------------------------------------------------------------------ the page's build
// lib/live.mjs's BUILD_RE (and the time beside it): the stamp tools/build.mjs writes into docs/index.html.
const BUILD_RE = /__(?:[A-Z0-9]+_)*BUILD__\s*=\s*"([^"]{1,64})"/;
const BUILD_TS_RE = /__(?:[A-Z0-9]+_)*BUILD_TS__\s*=\s*"([^"]{1,64})"/;
export function stampOf(html) {
  const s = String(html ?? '');
  const b = BUILD_RE.exec(s), t = BUILD_TS_RE.exec(s);
  const build = b ? b[1].trim() : null, ts = t ? t[1].trim() : null;
  return { build: build || null, buildTs: ts && Number.isFinite(Date.parse(ts)) ? new Date(Date.parse(ts)).toISOString() : (ts || null) };
}
/** The page build a docs/index.html says it is (window.__ORBIFLOW_BUILD__="<sha>", or the old __FN_BUILD__). */
export const buildIdOfHtml = (html) => stampOf(html).build;

// ------------------------------------------------------------------------------------------------ the whole night
export const FILES = ['notes.txt', 'problems.txt', 'head.txt', 'cases.json', 'free-kb.txt', 'load-first.txt', 'load-waited.txt', 'load-before.txt', 'load-ratchet.txt', 'load-after.txt',
  'clocks.out', 'clocks.err', 'clocks.code', 'clocks.sec', 'clocks.cap', 'clocks-posts.txt',
  'play4x.json', 'play4x.err', 'play4x.code', 'play4x.sec', 'play4x.cap',
  'traces.txt', 'stepped.json', 'stepped.err', 'stepped.code', 'stepped.sec', 'stepped.size', 'stepped-posts.txt',
  'meters.json', 'meters.err', 'meters.code', 'meters.sec',
  'ratchet.out', 'ratchet.err', 'ratchet.code', 'ratchet.sec', 'ratchet.cap', 'ratchet.skip', 'sections.json', 'batches.txt'];

export function readRun(dir) {
  const files = {};
  for (const f of FILES) { try { files[f] = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { /* not written: the step did not run */ } }
  return files;
}

const postsIn = (text) => (text == null ? null : String(text).split('\n').filter((l) => l.trim()).length);

/**
 * The run's files -> the result. `meta`: {date, startedSec, endedMs, loadMax, loadWaitMin, deadlineMin, steps, stamp,
 * traces, lib, baseline, health}; `health`: what the clone's night-checks.mjs made of the night's batches. reached: the clone was ready and one step gave numbers (a measured Play case, clocks-sweep's
 * last line, a timed trace, or the whole run of the checks).
 */
export function assemble(files, meta = {}) {
  const lines = (f) => String(files[f] ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const notes = lines('notes.txt');
  const problems = lines('problems.txt');
  const [sha, ct] = (lines('head.txt')[0] ?? '').split(/\s+/);
  const waited = num(files['load-waited.txt']) ?? 0;
  const loadMax = num(meta.loadMax) ?? 8;
  // first: at the start; before / after: around the measured steps (the page's "load a → b"); ratchet: when the whole run
  // of the checks was to start (over the limit, it did not start); stillHigh: the measured steps started over the limit
  const load = {
    first: num(files['load-first.txt']), before: num(files['load-before.txt']), after: num(files['load-after.txt']), ratchet: num(files['load-ratchet.txt']),
    waitedMin: round(waited / 60, 1), max: loadMax, stillHigh: null,
  };
  if (waited > 0) notes.push(`the load average was ${load.first} at the start (over ${loadMax}): waited ${load.waitedMin} min`);
  if (load.before != null) load.stillHigh = load.before > loadMax;
  if (load.stillHigh) notes.push(`the load average was still ${load.before} when the measuring began (over ${loadMax}): the numbers may be slower than the page`);

  const clocks = clocksOf({ text: files['clocks.out'], err: files['clocks.err'], code: num(files['clocks.code']), seconds: num(files['clocks.sec']), cap: num(files['clocks.cap']), posts: postsIn(files['clocks-posts.txt']) });
  const play4x = play4xOf({ json: files['play4x.json'], err: files['play4x.err'], code: num(files['play4x.code']), seconds: num(files['play4x.sec']), cap: num(files['play4x.cap']) });

  let stepped = null;
  if (files['stepped.code'] !== undefined || files['stepped.json'] !== undefined) {
    let json = null;
    const text = String(files['stepped.json'] ?? '').trim();
    const line = text.split('\n').reverse().find((l) => l.trim().startsWith('{'));
    try { json = line ? JSON.parse(line) : null; } catch { json = null; }
    const code = num(files['stepped.code']);
    const [vp, dpr] = (lines('stepped.size')[0] ?? '').split(/\s+/);
    stepped = {
      ok: !!json?.ok, code, timedOut: timedOutCode(code), seconds: num(files['stepped.sec']),
      size: vp ? { viewport: vp, dpr: num(dpr), profile: meta.profile ?? null } : null,
      traces: lines('traces.txt')[0]?.split(',').filter(Boolean) ?? [],
      summaries: json ? [...summarizeStepped(json, meta.traces), ...refusedSteps(json, meta.traces)] : [],
      posts: postsIn(files['stepped-posts.txt']),
      err: json ? null : tail(files['stepped.err']),
    };
  }

  const ran = { code: num(files['ratchet.code']), cap: num(files['ratchet.cap']), seconds: num(files['ratchet.sec']) };
  const { ratchet, checks } = meta.health ? { ratchet: { ...meta.health.ratchet, ...ran, timedOut: timedOutCode(ran.code) }, checks: { ...meta.health.checks, ...ran, timedOut: timedOutCode(ran.code) } } : ratchetOf({
    text: files['ratchet.out'], ...ran, skip: files['ratchet.skip'] ?? null, err: files['ratchet.err'], lib: meta.lib ?? null, baseline: meta.baseline ?? null,
  });

  let meterJson = null;
  try { meterJson = files['meters.json'] ? JSON.parse(files['meters.json']) : null; } catch { meterJson = null; }
  const meters = metersOf({ json: meterJson, code: num(files['meters.code']), seconds: num(files['meters.sec']), err: files['meters.err'] });
  if (meters?.why) problems.push(`the page's own meters: ${meters.why}`);
  if (meters?.wrong.length) {
    problems.push(`the page's own meters were wrong in ${meters.wrong.length} places of ${meters.views} views: ${meters.wrong.slice(0, 6).map((w) => `${w.section.replace("the page's meters in ", '')} › ${w.what}`).join('; ')}`);
    // (his morning page has one list of what broke on main, and they stand in it with the new failures of the checks)
    if (ratchet?.freshCount != null) { ratchet.fresh = [...meters.wrong, ...ratchet.fresh]; ratchet.freshCount += meters.wrong.length; }
  }

  // telemetry: every post any step's browser answered (none should come: the copy is on 127.0.0.1, its endpoint '')
  const casePosts = (play4x?.cases ?? []).reduce((s, c) => s + (Number(c?.telemetry?.posts) || 0), 0);
  const telemetry = { posts: casePosts + (clocks?.posts ?? 0) + (stepped?.posts ?? 0), play4x: casePosts, clocks: clocks?.posts ?? null, stepped: stepped?.posts ?? null,
    endpointEmpty: (play4x?.cases ?? []).filter((c) => c?.telemetry?.endpoint === '').length, cases: (play4x?.cases ?? []).filter((c) => c?.telemetry).length };
  if (clocks?.posts > 0) problems.push(`clocks-sweep's page tried to send telemetry ${clocks.posts} times (answered inside the browser: nothing left it)`);
  if (stepped?.posts > 0) problems.push(`stepped-cost's page tried to send telemetry ${stepped.posts} times (answered inside the browser: nothing left it)`);

  const measured = (play4x?.counts?.measured ?? 0) > 0 || !!clocks?.line || (stepped?.summaries ?? []).some((s) => s.repeats > 0) || checks?.complete === true || ratchet?.complete === true;
  const freeKb = num(files['free-kb.txt']);
  const stamp = meta.stamp ?? { build: null, buildTs: null };
  let cases = null;
  try { cases = files['cases.json'] ? JSON.parse(files['cases.json']) : null; } catch { cases = null; }
  return {
    schema: SCHEMA,
    date: meta.date ?? null,
    night: meta.date ?? null,
    startedAt: meta.startedSec ? new Date(meta.startedSec * 1000).toISOString() : null,
    endedAt: new Date(meta.endedMs ?? Date.now()).toISOString(),
    durationSec: meta.startedSec ? Math.round((meta.endedMs ?? Date.now()) / 1000 - meta.startedSec) : null,
    reached: !!sha && measured,
    why: measured && sha ? null : problems[0] ?? (sha ? 'no step gave a number' : "the lab's clone could not be made ready"),
    head: sha ? { sha, commitTs: num(ct) != null ? num(ct) * 1000 : null } : null,
    build: { id: stamp.build ?? null, ts: stamp.buildTs ?? null, page: 'docs/index.html', ok: !!stamp.build },
    headless: true,
    freeMb: freeKb == null ? null : Math.round(freeKb / 1024),
    deadlineMin: num(meta.deadlineMin),
    steps: String(meta.steps ?? '').split(',').filter(Boolean),
    cellsAsked: Array.isArray(cases?.cases) ? cases.cases.length : null,
    load,
    clocks,
    play4x,
    stepped,
    meters,
    ratchet,
    checks,
    telemetry,
    notes,
    problems,
  };
}

/** Main's health where the night's batches could not be put together: nothing is judged, and why. */
function unput(e) {
  const why = `main's health could not be put together: ${cut(e?.message ?? e, 160)}`;
  return { ratchet: { ran: true, complete: false, valid: false, invalidReasons: [why], whole: null, freshCount: null, fresh: [], mended: [], gone: [], flakyOnce: [], notes: [], why }, checks: { complete: false, failing: null, total: null, passed: null, failingNames: null, why } };
}

// ------------------------------------------------------------------------------------------------ CLI
async function main(argv) {
  const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
  if (argv.includes('--known-traces')) {
    const file = arg('--traces-file');
    let traces = [];
    try { traces = await loadTraces(file); } catch (e) { console.error(`traces.mjs would not load: ${e?.message ?? e}`); }
    process.stdout.write(knownTraces(arg('--known-traces', ''), traces).join(','));
    return;
  }
  const run = arg('--run');
  const outFile = arg('--out');
  const repo = arg('--repo'), work = arg('--work');
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
  const readJson = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };
  const nights = () => import(pathToFileURL(path.join(repo, 'tools', 'lib', 'night-checks.mjs')).href);
  const kept = work ? path.join(work, 'health.json') : null;
  if (argv.includes('--plan-checks')) {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const list = execFileSync(process.execPath, [path.join(repo, 'tools', 'check.mjs'), '--list-json'], { cwd: repo, env, encoding: 'utf8', maxBuffer: 64 << 20 });
    fs.writeFileSync(path.join(run, 'sections.json'), list);
    const batches = (await nights()).planChecks({ sections: JSON.parse(list), was: readJson(kept), seconds: num(arg('--seconds')), jobs: num(arg('--jobs')) ?? 4 });
    process.stdout.write(batches.map((b) => `${[b.limit, ...b.ids].join(' ')}\n`).join(''));
    return;
  }
  if (!run || !outFile) throw new Error('mini-result.mjs needs --run and --out');
  let traces = [], lib = null, baseline = null, health = null;
  if (repo) {
    try { traces = await loadTraces(path.join(repo, 'tools', 'perf', 'traces.mjs')); } catch { /* ids only */ }
    try { lib = await import(pathToFileURL(path.join(repo, 'tools', 'lib', 'ratchet.mjs')).href); } catch { lib = null; }
    baseline = readJson(path.join(repo, 'test', 'check-baseline.json'));
    const sections = readJson(path.join(run, 'sections.json')), log = read(path.join(run, 'ratchet.out'));
    if (sections && log !== null && lib && baseline) {
      // (this file is copied from the Intel's clone and that one is main's: where the two do not go together the night has its other numbers all the same)
      try {
        const N = await nights();
        health = N.healthOf({ batches: N.batchesOf(log), sections, was: readJson(kept), lib, baseline, night: arg('--date'), sha: read(path.join(run, 'head.txt'))?.slice(0, 40) ?? null });
        if (kept) { fs.writeFileSync(`${kept}.tmp`, `${JSON.stringify(health.kept)}\n`); fs.renameSync(`${kept}.tmp`, kept); }
      } catch (e) { health = unput(e); }
    }
  }
  const result = assemble(readRun(run), {
    date: arg('--date'), startedSec: num(arg('--started')), endedMs: Date.now(), loadMax: num(arg('--load-max')), loadWaitMin: num(arg('--load-wait-min')),
    deadlineMin: num(arg('--deadline-min')), steps: arg('--steps', ''), profile: arg('--profile', null),
    stamp: stampOf(repo ? read(path.join(repo, 'docs', 'index.html')) : ''), traces, lib, baseline, health,
  });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(`${outFile}.tmp`, `${JSON.stringify(result)}\n`);
  fs.renameSync(`${outFile}.tmp`, outFile);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e?.stack ?? e); process.exit(1); });
}
