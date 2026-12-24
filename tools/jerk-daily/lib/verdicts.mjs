// One visible judgement per note and named meter. No text, links, session
// keys, network details or device ids cross into the shareable table.
import { addDays } from './day.mjs';
import { loadGroup } from './load-context.mjs';
import { classifyReport, faceGhostCount, figureSample, joinNotes, matchesAction, matchesNamedView, withGhosts } from './notes.mjs';
import { readPlayBoundary } from './play-boundary.mjs';
import { gestureOf } from './return-reading.mjs';
import { HIDING_TAIL_MS } from './telemetry.mjs';

// readNotes keeps the first clip in a second unsuffixed and uses b through
// z for subsequent clips. Older numeric suffixes also identify distinct reports.
export const isNoteId = id => typeof id === 'string' && /^n-\d{4}-\d{6}(?:[b-z]|-\d+)?$/.test(id);

const METERS = {
  skips: { words: /\b(?:skip(?:s|ped|ping)?|jerk(?:s|y|iness)?|stutter\w*|jitter\w*)\b/i,
    tags: ['skips', 'jerk', 'stutter', 'jitter'] },
  ghosts: { words: /\b(?:ghost\w*|after-?images?|double images?)\b/i, tags: ['ghosting'] },
  pops: { words: /\bpop(?:s|ping|ped)?\b/i, tags: ['pops'] },
  blur: { words: /\b(?:blur(?:s|red|ry|ring|riness)?|fuzz(?:y|iness)|soft|pixelat\w*|sharp|crisp)\b/i,
    tags: ['blurry', 'pixelated'] },
};
const press = /\b(?:I (?:see|saw|notice|can see|have)|I'm (?:seeing|getting|having)|there (?:is|are)|it (?:is|looks)|it's)\b/i;
const clean = /\b(?:no|without|nothing resembling|not (?:seeing|getting)|(?:do not|don't|can't|cannot|didn't|couldn't) (?:see|notice)) (?:any |much |visible |the |a |more |noticeable )*$/i;
const meterOnly = /\b(?:says?|saying|show(?:s|ing)?|reads?|reports?|reporting|detects?|counts?|counting|recorded|register(?:ed|ing))\b[^.!?]{0,62}$/i;
const missed = /\b(?:undercount\w*|(?:counter|meter|telemetry) (?:is |was )?(?:not|never|isn't|doesn't|didn't) (?:updat\w*|increment\w*|count\w*|show\w*))\b/i;
const agrees = /\b(?:also (?:reported|registered|shown|counted|recorded) in (?:the )?(?:telemetry|meter)|(?:counter|meter|telemetry) (?:also )?(?:agrees|shows it|caught it|counts it))\b/i;

const meterText = note => String(note.text || '').replace(/[’‘]/g, "'").replace(/,/g, ' ').replace(/\s+/g, ' ');
export const acknowledgedDelay = note => /\b(?:oh )?now (?:it's|it is|they're) (?:reflected|registered|counted|reported)\b/i.test(meterText(note));

// A reported counter is not itself evidence of a visible defect. "Smooth"
// alone says nothing about ghosts. It can contradict an explicit ghost count.
export function judgements(note) {
  const text = meterText(note);
  const c = classifyReport({ ...note, text });
  // A pop or jump of the controls is a layout reading, outside these picture meters.
  if (c.symptoms.some(k => ['asks-for-a-test', 'retracted', 'meter-ui', 'tc-tab-jump'].includes(k))) return [];
  const out = [];
  for (const [meter, { words, tags }] of Object.entries(METERS)) {
    if (c.countAsMeter === meter && ['jerk', 'visual'].includes(c.category)) {
      out.push({ meter, expected: true, explicit: false });
      continue;
    }
    if (c.overcount === meter && !c.meterMissedClaim) {
      out.push({ meter, expected: true, explicit: true, overcount: true });
      continue;
    }
    let saw = false, quiet = false, flagged = false, clear = false;
    for (const m of text.matchAll(new RegExp(words.source, 'gi'))) {
      const before = text.slice(0, m.index).split(/[.!?]|\b(?:but|though|yet|however|whereas|and (?=I\b|the (?:picture|cent(?:er|re)|screen|pattern)\b))\b/i).at(-1);
      const after = text.slice(m.index + m[0].length);
      const sharp = meter === 'blur' && /^(?:sharp|crisp)$/i.test(m[0]);
      if (sharp && /^ (?:jumps?|transitions?|corners?|edges?|steps?|turns?|temporal)\b/i.test(after)) continue;
      const rising = /^ (?:thing |counter |count |number )?(?:is |keeps? )?(?:going up|increment\w*|increas\w*)\b/i.test(after);
      if (rising || meterOnly.test(before) || /^ (?:registering|registered|counted)\b/i.test(after)) {
        if (sharp || /\b(?:zero|no|0) $/i.test(before)) clear = true;
        else flagged = true;
        if (rising && /\b(?:even though|although|but|yet|despite|while)\b/i.test(text) &&
            /\b(?:looks?|looking|feels?|it's|is) (?:super |really |very |quite |perfectly )*(?:smooth|nice|fine|good|clean)\b/i.test(text)) quiet = true;
        continue;
      }
      if (/^ (?:count|counter|indicator|meter|metric|detector|button)\b/i.test(after) ||
          /\b(?:should|could|would|can you|please|I want|why does|to avoid|prevent|reduce|whether|if|expect)\b/i.test(before) && !press.test(before)) continue;
      if (sharp && !/\bnot (?:very |quite )?$/i.test(before)) {
        if (/\b(?:looks?|is|it's|appears) (?:very |quite |really |perfectly )*$/i.test(before)) quiet = true;
      } else if (clean.test(before) || /^(?: is| are| was| were)? (?:gone|not visible|nowhere to be seen)\b/i.test(after)) quiet = true;
      else if (tags.some(tag => c.symptoms.includes(tag)) && ['jerk', 'visual'].includes(c.category)) saw = true;
    }
    if (flagged && c.symptoms.includes('meter-false-alarm')) quiet = true;
    if (meter === 'blur' && quiet && /\b(?:whereas|compared to|unlike)\b[^.!?]*\b(?:blurry|fuzzy|soft)\b/i.test(text)) continue;
    if (!saw && !quiet) continue;
    if (saw && quiet && meter !== 'blur') continue; // conflicting visible reports
    out.push({ meter, expected: saw, explicit: clear === flagged ? null : flagged });
  }
  // An unqualified statement about the meter cannot decide several
  // independent symptoms. Never mark the other counters wrong by analogy.
  if (out.length === 1 && out[0].expected && !c.symptoms.includes('simulation-speed')) {
    // The line can show a positive count and still miss most of a burst.
    // A delayed update explicitly acknowledged in the note stays partial.
    if (acknowledgedDelay(note)) return [];
    if (c.meterMissedClaim || missed.test(text)) out[0].explicit = false;
    else if (c.symptoms.includes('meter-agrees') || agrees.test(text)) out[0].explicit = true;
  }
  return out;
}

const count = x => Number.isSafeInteger(x) && x >= 0 ? x : null;
// A linked replay can be useful to inspect even when it cannot support
// a meter reading. Tell the daily reader which comparison ruled it out.
export function observationGap(n, e, c, named) {
  if (!e || !e.attended || e.sleep) return 'No attended visit';
  if (e.surfaceMixed || n.surfaceMixed) return 'Several surface drawings in one episode';
  if ((n.devKey !== e.devKey && !n.inferred) ||
      (n.devKey === 'ipad' && n.devModel && n.devModel !== e.devModel)) return 'Device mismatch';
  if (n.build !== e.build) return 'Build mismatch';
  if (n.browser && e.browser && n.browser !== e.browser) return 'Browser mismatch';
  if (n.afterReach || e.ts < n.ts - 30000 || e.ts - (e.dur || 0) > n.ts + 30000) return 'Outside the 30-second window';
  if (['sig', 'print', 'chart'].some(k => n.viewParts?.[k] && n.viewParts[k] !== e[k]) ||
      !matchesNamedView(e, named, c.deviceSure)) return 'View mismatch';
  if (c.actHint === 'play') {
    // A speed setting or Play running behind a turn isn't a Play gesture.
    if (!gestureOf({ text: n.text, hints: { act: c.actHint } }, e).matches(e)) return 'Gesture mismatch';
  } else if (c.actHint && !matchesAction(e, c)) return 'Gesture mismatch';
  return null;
}

// A continuous Play episode can have no start in this recording. In a
// mixed episode a positive tally needs a reliable split. Older complete
// traces supplied only atMs and before, newer measurements also carry total.
function playSkips(e, counted) {
  const raw = e.playBoundary;
  const mixed = e.acts?.some(a => a !== 'play');
  if (!raw && (!mixed || counted === 0)) return null;
  const total = count(e.skips);
  const split = readPlayBoundary({ total, ...raw }, e.dur, total);
  const before = split?.before ?? null;
  let eligible = null;
  if (before != null && counted != null && counted <= total) {
    if (before === total || counted === 0) eligible = 0;
    else if (before === 0) eligible = counted;
    // A hiding exclusion can straddle the start. Only subtract it when
    // the whole excluded window falls at or after the recorded start.
    else if (counted === total || (total - counted === e.tailSkips &&
        split.atMs <= e.dur - HIDING_TAIL_MS && counted >= before)) eligible = counted - before;
  }
  return { total, before, eligible };
}
function readings(n, e, c, named) {
  if (!(e?.frames > 0) || observationGap(n, e, c, named)) return null;
  return {
    frames: count(e.frames), skips: count(e.counted ?? e.skips), pops: count(e.pops),
    ghosts: e.ghostLostDetail || !(e.ghostSamples > 0 || e.legacyDelta) ? null : count(e.ghostFrames),
    blur: ['soft', 'blurry', 'sharp'].includes(e.fidGrade) ? e.fidGrade : null,
  };
}
const viewField = s => typeof s === 'string' && /^[a-z0-9.FO×∗∞*•|_-]{1,48}$/i.test(s) ? s : null;
export function dayVerdicts(date, notes, episodes, config) {
  // A legacy tally may have accumulated before the archive begins.
  // Only a difference between consecutive readings can identify a count.
  const index = new Map(), previous = new Map();
  for (const e of withGhosts(episodes).slice().sort((a, b) => a.ts - b.ts)) {
    const prior = e.sess && previous.get(e.sess);
    const tally = faceGhostCount(e);
    const legacyDelta = prior && prior.tally != null && tally != null && prior.tally <= tally &&
      prior.build === e.build && prior.devKey === e.devKey && tally - prior.tally <= e.frames &&
      e.ghostSamples == null && e.ghostFrames === tally - prior.tally;
    if (e.sess) previous.set(e.sess, { tally, build: e.build, devKey: e.devKey });
    index.set(e.id, legacyDelta ? { ...e, legacyDelta: true } : e);
  }
  const rows = new Map();
  for (const n of notes) {
    if (!isNoteId(n.id)) continue;
    const labels = judgements(n);
    if (!labels.length) continue;
    const e = index.get(n.episodeId);
    const c = classifyReport(n);
    const named = n.namedViewParts ?? c.viewParts;
    const measured = readings(n, e, c, named);
    // Only carry a measured peak from the same accepted episode. Never copy the
    // note's provisional match or the CPU reading from a later return visit.
    const cpuPeak = measured && loadGroup(e.loadContext) !== 'unknown' ? e.loadContext.cpuPeak : null;
    const parts = !measured && Object.values(named).some(Boolean) ? named : n.viewParts ?? {};
    const print = viewField(parts.print) || 'unknown';
    const view = [parts.sig, parts.print, parts.chart].map(viewField).filter(Boolean).join(' · ') || 'unknown';
    const device = config.devices.find(d => d.key === n.devKey)?.short ?? 'unknown';
    const build = measured && /^[0-9a-f]{7,40}$/.test(n.build) ? n.build : null;
    for (const { meter, expected, explicit, overcount } of labels) {
      const play = measured && meter === 'skips' && c.actHint === 'play' && playSkips(e, measured.skips);
      const value = play ? play.eligible : measured?.[meter];
      let read = value == null ? null : meter === 'blur' ? value !== 'sharp' : value > 0;
      let figure;
      if (meter === 'pops' && c.symptoms.includes('figure-loss')) {
        figure = measured && figureSample(e);
        // One retained alert is positive evidence. Absence requires a
        // comparison and enough detail to identify the saved pop kinds.
        read = figure?.alerts > 0 ? true : figure?.compared && !figure.incomplete ? false : null;
      }
      const observed = explicit ?? read;
      const basis = explicit != null ? 'explicit' : read == null ? 'unmeasured' : 'telemetry';
      const outcome = overcount ? 'overcount' : observed == null ? 'unknown' : expected ? observed ? 'hit' : 'miss' : observed ? 'false-alarm' : 'quiet';
      rows.set(n.id + '/' + meter, { id: n.id, date, device, view, print, build, meter, expected, observed,
        outcome, basis, episodeId: measured ? count(n.episodeId) : null, readings: measured,
        ...(figure && { figure }), ...(play && { playSkips: play }), ...(meter === 'pops' && e?.popRule && { popRule: e.popRule }),
        ...(cpuPeak && build && count(n.episodeId) > 0 ? { cpuPeak } : {}) });
    }
  }
  return [...rows.values()];
}

// Read both current and frozen rows. A clean *picture* need not have been
// observed under light load. Unknown load is a separate group throughout.
const linkedReading = row => row.readings && count(row.episodeId) > 0 && /^[0-9a-f]{7,40}$/.test(row.build);
export function cleanWithReading(row) {
  if (row.expected !== false || !linkedReading(row)) return false;
  if (row.meter === 'pops' && row.figure)
    return row.figure.alerts > 0 || (row.figure.compared === true && row.figure.incomplete === false);
  const value = row.meter === 'skips' && row.playSkips ? row.playSkips.eligible : row.readings[row.meter];
  return row.meter === 'blur' ? ['sharp', 'soft', 'blurry'].includes(value) : count(value) !== null;
}

export function verdictPressure(row) {
  if (!linkedReading(row)) return 'unknown';
  return loadGroup({ v: 1, cpuStatus: 'observed', cpuPeak: row.cpuPeak });
}

export function pressureCounts(rows) {
  const counts = { lower: 0, pressure: 0, unknown: 0 };
  for (const row of rows) counts[verdictPressure(row)]++;
  return counts;
}

const outcomeKeys = { hit: 'hits', miss: 'misses', overcount: 'overcounts', 'false-alarm': 'falseAlarms', quiet: 'correctQuiet', unknown: 'unknown' };
export function verdictSummary(from, to, daily) {
  const rows = [], groups = new Map(), missingDays = [], missingTelemetryDays = [];
  let days = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = daily.get(d);
    if (!day) { missingDays.push(d); continue; }
    days++;
    if (!day.telemetry) missingTelemetryDays.push(d);
    for (const row of day.rows) {
      rows.push(row);
      // The new count of pops is another meter than the old one, with hits and false alarms of its own.
      const key = [row.meter, row.print, row.popRule].filter(Boolean).join('/');
      if (!groups.has(key)) groups.set(key, { meter: row.meter, print: row.print, ...(row.popRule && { popRule: row.popRule }),
        hits: 0, misses: 0, overcounts: 0, falseAlarms: 0, correctQuiet: 0, unknown: 0 });
      groups.get(key)[outcomeKeys[row.outcome]]++;
    }
  }
  return { from, to, days, missingDays, missingTelemetryDays, count: rows.length,
    groups: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v), rows };
}

export function observations(date, raw, eps, config) {
  // Quiet observations usually have no replay in the complaint queue.
  // Use its selection rules here without changing that queue.
  const notes = joinNotes(raw, eps, config, { selectEvidence: n => judgements(n).length > 0 });
  return dayVerdicts(date, notes, eps, config);
}

// The published baseline freezes the historical readings. Append subsequent
// days from private summaries. Re-scoring today replaces it even within a day.
export function updateVerdicts({ date, baseline, previous, notes, episodes, config }) {
  const daily = new Map();
  let from = date;
  for (const saved of [baseline, previous]) {
    if (!saved || saved.from > date || !Array.isArray(saved.rows)) continue;
    if (saved.from < from) from = saved.from;
    for (let d = saved.from; d < date && d <= saved.to; d = addDays(d, 1)) {
      if (!saved.missingDays.includes(d)) daily.set(d, { rows: [], telemetry: !saved.missingTelemetryDays.includes(d) });
    }
    for (const row of saved.rows) {
      if (row.date >= saved.from && row.date <= saved.to && !saved.missingDays.includes(row.date)) {
        // Historical rows retained a provisional replay even after it
        // failed matching. Preserve the user's independent meter verdict.
        if (row.readings === null) {
          const { cpuPeak, ...unlinked } = row;
          daily.get(row.date)?.rows.push({ ...unlinked, episodeId: null, build: null });
        } else daily.get(row.date)?.rows.push(row);
      }
    }
  }
  if (notes) daily.set(date, { telemetry: episodes.length > 0, rows: observations(date, notes, episodes, config) });
  return verdictSummary(from, date, daily);
}
