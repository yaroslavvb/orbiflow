// lib/notes.mjs — his voice notes about the page: read the day's clips, keep the ones about the page, classify each by
// rules, and join it to the telemetry episodes he had open when he spoke (CONTRACT.md § lib/notes.mjs).
//
// The notes are the ground truth (the design of this tool, 11 Dec 2026): a complaint the instruments did not see is a
// blind spot of the instruments. So a note keeps his words, and `caught` says
// whether the telemetry of the device he was using shows what he complained about.
//
// "Shows" means more than a counter that ticked: skips come in 76–98 % of hand episodes on every device, and each of the
// page's visual detectors fires in a large share of ordinary windows (findings/perf-jerk.md §1, visual-quality.md §4). So
// a jerk note is judged by lib/baselines.mjs's caughtJerk against the device's usual rate for that kind of motion, and a
// visual note by whether a detector of the family his words name fired more than it usually does in a window of the same
// length on that device, or the top bar's grade read soft or blurry when he spoke (DESIGN-v2 §8). Only episodes he was
// there for count (telemetry's `attended`). When he says the meter missed it, his word stands: the note is a miss and a
// detector bug, whatever the telemetry around it holds.
//
// The rules were built from what he really says (the corpus of his notes about the page, 26 Nov – 11 Dec 2026, read on
// the Intel and never copied here): dictation garbles names ("Finchel Nielsen", "client disk" = Klein disc, "freeze
// groups" = frieze groups, "star" = ∗, "infinity" = ∞), and one note often mixes a complaint, a wish and a question.
import { describeAliasCrops } from './surface-alias.mjs';
import { describeCutBands, matchesCutSelection } from './cut-bands.mjs';
import { TC_TAB_LIMIT_PX, readTcTabs, describeTcTabs } from './tc-tabs.mjs';
import { describeSkipMeter, skipMeterReading } from './skip-meter.mjs';
import { dragEvidence } from './drag.mjs';
import { loadGroup } from './load-context.mjs';
import { slimPresentation } from './presentation.mjs';
import { spawnSync } from 'node:child_process';
import { addDays, dayBounds, expandHome, pacific, zonedMs } from './day.mjs';
import * as telemetry from './telemetry.mjs';
import { primaryPage } from './pages.mjs';
import { panHint, panCheck, matchesPan, strongestPanAlert } from './pan-drift.mjs';
import { releaseHint, releaseReading, matchesRelease } from './release-turn.mjs';
import { allowsObservation, allowsPane, allowsSignal, paneUncertainty, param, patternPane, sameMeasuredPane,
  sameSurface, surfaceGroup, surfaceOf, surfaceOnly, surfaceLabel } from './surface-view.mjs';
import { describeRim, rimHit, rimPrint, rimView } from './disc-rim.mjs';
import { dyeExtras, jetRates } from './jet-motion.mjs';
import { generatorReading } from './generator-marks.mjs';
import { FRINGE_PATCH_LIMIT, readFringe, describeFringe } from './fringe.mjs';
import { BAND_SPAN_LIMIT, readBands, describeBands } from './bands.mjs';
import { backgroundReading, groundReading } from './jets-background.mjs';
import { poleView, poleReading, unfoldView, unfoldReading, ringWrapView, ringWrapReading, uhpFoldView, uhpFoldReading } from './image-alerts.mjs';
import { describePlayStart, readCameraResponse, describeCameraResponse } from './camera-response.mjs';
import { replaceRequestedView } from './typed-reports.mjs';

// A sibling part that may not be written yet (lib/baselines.mjs, lib/builds.mjs): its module, or null while its file is
// not there. Any other failure, a missing import inside it included, is thrown.
async function optionalPart(name, ext = 'mjs') {
  const url = new URL(`./${name}.${ext}`, import.meta.url);
  try {
    return await import(url.href);
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && (err.url === url.href || String(err.message).startsWith(`Cannot find module '${decodeURIComponent(url.pathname)}'`))) return null;
    throw err;
  }
}
// lib/baselines.mjs: computeBaselines(slimEpisodes7d, config), motionOf(ep), caughtJerk(episodesInWindow, devKey,
// baselines). While it is not there, ruleCaughtJerk below applies the same rule (DESIGN-v2 §8).
const BASELINES = await optionalPart('baselines');
const BUILDS = await optionalPart('builds');
const SIGNATURE = await optionalPart('../../../src/signature', 'js');
// orbiflow's reader of his notes (tools/lib/notes-telemetry.mjs: summarize, formatNote, windowOf; pure, no network and
// no file): the block a fix-queue item carries is the one tools/notes-telemetry.mjs would print, made here from the
// local store's episodes, never from the worker (DESIGN-v3 §8, §10). Null outside orbiflow's tree.
const NOTES_TELEMETRY = await optionalPart('../../lib/notes-telemetry');

// ---------------------------------------------------------------------------------------------------------------------
// Reading

// A merged transcript writes the engines' disagreements as [a|b|c]: keep the first reading (∅ = that engine heard
// nothing: dropped), then fold spaces. As the making-of's collect.clean_note does (gyroscope reports/2026-12/
// 2026-12-06-making-of-fenchel-nielsen/collect.py); repeated until no group is left, so a nested group cleans too.
export function cleanNote(text) {
  if (typeof text !== 'string') return '';
  const first = (_, inner) => {
    const a = inner.split('|')[0].trim();
    return a === '∅' ? '' : a;
  };
  let s = text;
  for (let i = 0; i < 5; i++) {
    const next = s.replace(/\[([^\[\]]*\|[^\[\]]*)\]/g, first);
    if (next === s) break;
    s = next;
  }
  return s.replace(/∅/g, ' ').replace(/\s+/g, ' ').trim();
}

// recent_checkins writes `ts` as his wall clock without an offset ('2026-12-10T11:13:41'); an explicit offset or Z is
// honoured if it ever comes.
export function checkinMs(ts, config) {
  const s = String(ts ?? '').trim();
  if (/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s);
  const m = s.match(/^(\d{4}-\d\d-\d\d)[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d+))?)?$/);
  if (!m) return NaN;
  const frac = m[5] ? Math.round(Number(`0.${m[5]}`) * 1000) : 0;
  return zonedMs(m[1], +m[2], +m[3], config.day.tz) + Number(m[4] || 0) * 1000 + frac;
}

function defaultSpawn(cmd, args, opts) {
  return spawnSync(cmd, args, opts);
}

// spawnImpl(cmd, args, opts) may answer as child_process.spawnSync does ({status, stdout, stderr, error}), as a promise
// of that (a promisified execFile, which rejects on a non-zero exit), or as child_process.spawn does (a ChildProcess).
async function runChild(spawnImpl, cmd, args) {
  const opts = { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 180_000 };
  let r;
  try {
    r = await spawnImpl(cmd, args, opts);
  } catch (err) {
    const code = typeof err?.code === 'number' ? err.code : null;
    return { status: code, stdout: String(err?.stdout ?? ''), stderr: String(err?.stderr ?? ''), error: code === null ? err : undefined };
  }
  if (r && typeof r.on === 'function' && r.stdout && typeof r.stdout.on === 'function') {
    return new Promise((resolve) => {
      let out = '', errText = '';
      r.stdout.on('data', (c) => { out += c; });
      r.stderr?.on('data', (c) => { errText += c; });
      r.on('error', (e) => resolve({ status: null, stdout: out, stderr: errText, error: e }));
      r.on('close', (code) => resolve({ status: code, stdout: out, stderr: errText }));
    });
  }
  return {
    status: r?.status ?? (typeof r?.code === 'number' ? r.code : 0),
    stdout: String(r?.stdout ?? ''), stderr: String(r?.stderr ?? ''), error: r?.error,
  };
}

function noteId(ms, config, taken) {
  const p = pacific(ms, config); // 'YYYY-MM-DD HH:MM'
  const sec = String(((Math.floor(ms / 1000) % 60) + 60) % 60).padStart(2, '0');
  let id = `n-${p.slice(5, 7)}${p.slice(8, 10)}-${p.slice(11, 13)}${p.slice(14, 16)}${sec}`;
  for (let k = 0; taken.has(id); k++) id = id.replace(/[b-z]?$/, 'bcdefghijklmnopqrstuvwxyz'[k]);
  taken.add(id);
  return id;
}

// The day's clips: `recent_checkins --date D` reads a calendar day (midnight to midnight), and his day runs 03:00 to
// 03:00, so it reads the date and the next one and keeps the clips inside dayBounds. Each note is {id, ts, pt, text}
// (CONTRACT.md) plus `raw` (the text before cleaning: a name may hide in a second engine's reading) and `clip` (the
// recording's stem, to find the audio). The date's own read failing throws (an empty list would read as "he said
// nothing"); the next date's failing is a warning. The result carries non-enumerable `warnings` and `headers` (the
// tool's `_note` lines) for the run log.
export async function readNotes({ date, config, spawnImpl = defaultSpawn, throughMs = Infinity } = {}) {
  if (!/^\d{4}-\d\d-\d\d$/.test(String(date))) throw new Error(`readNotes: date must be YYYY-MM-DD, got ${date}`);
  const cmd = expandHome(config.notes.recentCheckins);
  const { fromMs, toMs } = dayBounds(date, config);
  const rows = new Map();
  const warnings = [];
  const headers = [];
  // A live refresh need not ask for tomorrow's clips before midnight.
  const lastDate = Number.isFinite(throughMs) ? pacific(throughMs, config).slice(0, 10) : null;
  for (const d of [date, addDays(date, 1)]) {
    if (lastDate && d > lastDate) break;
    const args = ['--date', d, '--json', '--max-bytes', '0'];
    const res = await runChild(spawnImpl, cmd, args);
    if (res.error || res.status !== 0) {
      const why = `${cmd} ${args.join(' ')}: ${res.error ? res.error.message : `exit ${res.status}`}` +
        (res.stderr.trim() ? ` (${res.stderr.trim().slice(0, 200)})` : '');
      if (d === date) throw new Error(`notes not read: ${why}`);
      warnings.push(why);
      continue;
    }
    for (const line of res.stdout.split(/\r?\n/)) {
      const s = line.trim();
      if (!s.startsWith('{')) continue;
      let r;
      try { r = JSON.parse(s); } catch { continue; }
      if (typeof r._note === 'string') { headers.push(r._note); continue; }
      if (!r.ts) continue;
      const ts = checkinMs(r.ts, config);
      if (!Number.isFinite(ts) || ts < fromMs || ts >= toMs || ts > throughMs) continue;
      const raw = typeof r.text === 'string' ? r.text : '';
      const text = cleanNote(raw);
      if (!text) continue;
      const clip = r.stem || r.clip || String(r.ts);
      rows.set(clip, { ts, raw, text, clip });
    }
  }
  const taken = new Set();
  const notes = [...rows.values()].sort((a, b) => a.ts - b.ts).map((r) => ({
    id: noteId(r.ts, config, taken), ts: r.ts, pt: pacific(r.ts, config), text: r.text, raw: r.raw, clip: r.clip,
  }));
  Object.defineProperty(notes, 'warnings', { value: warnings, enumerable: false });
  Object.defineProperty(notes, 'headers', { value: headers, enumerable: false });
  return notes;
}

// For --fixtures and --dry-run: a spawnImpl that answers recent_checkins from {date: [rows]} (rows as the tool writes
// them, `_note` lines included); a date it does not hold answers with no clips.
export function spawnFromFixture(checkinsByDate = {}) {
  return (cmd, args) => {
    const i = args.indexOf('--date');
    const d = i >= 0 ? args[i + 1] : '';
    const rows = checkinsByDate[d] || [];
    return { status: 0, stdout: rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''), stderr: '' };
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Which notes are about the page

// The making-of's rules (collect.py NOTE_NAME and NOTE_VOCAB), kept as they are so both tools pick the same notes, plus
// the successor app's name (OrbiFlow, extracted Fri 11 Dec 2026; dictated "orbi flow", "orbit flow", "Zorbi flow") and
// two more spellings of the surname heard in the notes ("Nielson", "Neilson").
export const NOTE_NAME = /f[ae]n[cs]h\w*|fancho|fenshiel|ruffinchen|nie?lsen|nilsen|essential nielsen|french all|nielson|neilson|orbi\s*-?\s*flow|orbit\s*-?\s*flow|\bor\s+be\s+flow\b|\brb\s*-?\s*flow\b|\borb\s*-?\s*flow\b/i;
// The page's name as he dictates it, word by word: both names, the old one for as long as a note may open "feedback for
// Fenchel–Nielsen". lib/recheck.mjs leaves these words out of a note's topic (and "orbifold", which opens a note as
// often as speech recognition writes OrbiFold for Orbiflow, so it says nothing of what two notes share).
export const NOTE_NAME_WORDS = Object.freeze(['fenchel', 'finchel', 'fenchil', 'fanchil', 'penchil', 'penchell', 'felchel',
  'henschel', 'fenschel', 'fenchill', 'nielsen', 'neilson', 'nilsen', 'nielson', 'orbiflow', 'orbifold', 'orbi', 'zorbi']);

// How his notes for the page open (orbiflow's AGENTS.md, "His notes and the telemetry", Sat 12 Dec 2026):
//   - "feedback" opens it (after filler words like "okay", "another", "here's some", or heard as "in the back for"),
//     unless another project of his is named right after it ("Feedback for gyroscope", "Feedback for spacesheep");
//   - or its first 16 words name Orbiflow (OrbiFlow, RB flow, Orb flow, Orbit flow, or be flow);
//   - or its first 6 words name a Nielsen (the surname that outlives garbling);
//   - or "request" or "feedback" stands in its first 16 words beside a name that could be the page's (orbifold, Nelson).
const HEAD_WORDS = 16;
const NAME_FIRST_WORDS = 6;
const OPEN_CUE = /\b(?:requests?|feedback|feed\s+back)\b/i;
const OPEN_SURE = /\b(?:z?orb[iy]?[\s-]*flow|orbit[\s-]*flow|or\s+be\s+flow|rb[\s-]*flow|orb[\s-]*flow)\b/i;
const OPEN_NIELSEN = /\b(?:n[ie]{1,2}l+s+[eo]n|nelson)\b/i;
const OPEN_NIELSEN_STRICT = /\bn(?:i|ie|ei)l+s+[eo]n\b/i;
const OPEN_FOLD = /\borb[iy]?[\s-]*fold\b/i;
const CAMEL_FOLD = /\bOrbiFold\b/; // case-sensitive: the app's name as the recogniser spells it, never the word
const FILLER = new Set(('okay ok alright all right oh so um uh yeah yes and also another one more some here\'s here is '
  + 'this is it\'s my your our ui user interface a an the in good right well hey hmm now then actually quick small little '
  + 'big bigger major minor new design visual performance').split(' '));
const CUE_OPENING = /^(?:feed[\s-]*(?:the\s+)?back|feedback|feeding\s+back|in\s+the\s+back(?=[\s,.:;-]+(?:for|to|on)\b))(?![a-z])[\s,.:;!-]*/i;
const OTHER_PROJECT = /^(?:(?:for|to|on|of|from|a|about)\s+)?(?:the\s+)?(?:gyroscope|gyro|grs|generoscope|spacesheep|space\s*sheep|spaceship|sheep\s*it|esperanto|ai\s*foundry|sym\s*hub)(?![a-z])/i;
// The reader's alternatives ([a|b|c], ∅ where one heard nothing), each reading in turn: the i-th alternative everywhere.
function readingsOf(text) {
  const s = String(text ?? '');
  const ALT = /\[([^[\]|]*(?:\|[^[\]|]*)+)\]/g;
  let most = 1;
  for (const m of s.matchAll(ALT)) most = Math.max(most, m[1].split('|').length);
  const out = [];
  for (let i = 0; i < most; i++) {
    const r = s.replace(ALT, (_, body) => { const p = body.split('|'); const x = p[Math.min(i, p.length - 1)]; return x.trim() === '∅' ? '' : x; })
      .replace(/\s+/g, ' ').trim();
    if (!out.includes(r)) out.push(r);
  }
  return out;
}
function openingCue(reading) {
  const words = String(reading || '').replace(/^(?:\[[^\]|]*\]\s*)+/, '').trim().split(/\s+/);
  for (let i = 0; i <= Math.min(4, words.length - 1); i++) {
    const rest = words.slice(i).join(' ');
    const m = CUE_OPENING.exec(rest);
    if (m) return rest.slice(m[0].length);
    const w = words[i].toLowerCase().replace(/[^a-z']/g, '');
    if (!FILLER.has(w)) return null;
  }
  return null;
}
export function forAnotherProject(text) {
  return readingsOf(text).some((r) => {
    const s = r.replace(/^(?:\[[^\]|]*\]\s*)+/, '');
    const after = openingCue(s);
    if (after !== null) return OTHER_PROJECT.test(after) && !OPEN_SURE.test(s) && !OPEN_NIELSEN_STRICT.test(s);
    const m = /^(?:[\s,.:;!-]*[a-z']+[\s,.:;!-]+){0,3}?(?:requests?|questions?)\b[\s,.:;!-]*/i.exec(s);
    return Boolean(m && OTHER_PROJECT.test(s.slice(m[0].length)) && !OPEN_SURE.test(s) && !OPEN_NIELSEN_STRICT.test(s));
  });
}
// Does the note open as one for the page? Matches tools/lib/notes-telemetry.mjs isForPage (Sat 12 Dec 2026 rule).
export function opensForPage(text) {
  return readingsOf(text).some((r) => {
    const s = r.replace(/^(?:\[[^\]|]*\]\s*)+/, '');
    const words = s.split(/\s+/);
    const head = words.slice(0, HEAD_WORDS).join(' ');
    if (OPEN_SURE.test(head)) return true;
    const after = openingCue(s);
    if (after !== null) return !OTHER_PROJECT.test(after) || OPEN_NIELSEN.test(head) || OPEN_FOLD.test(head);
    if (OPEN_NIELSEN_STRICT.test(words.slice(0, NAME_FIRST_WORDS).join(' '))) return true;
    return OPEN_CUE.test(head) && (OPEN_NIELSEN.test(head) || OPEN_FOLD.test(head));
  });
}
// The note names the page: anywhere by NOTE_NAME or as OrbiFold, or in its opening (opensForPage).
export function namesPage(text) {
  const t = String(text ?? '');
  return NOTE_NAME.test(t) || CAMEL_FOLD.test(t) || opensForPage(t);
}
export const NOTE_VOCAB = new RegExp(
  'orbifold|norbifold|two features|two handles|handles?\\b|pattern|scrolls?|jets?\\b|kagome|fluid|catalog|rosette|half.?plane|' +
  'poincar|klein|riemann|projective|peirce|pierce|quincuncial|conformal ring|globe|lambert|log[- ]?polar|stereographic|' +
  'cusp|cone point|mirror|hertz|\\bhz\\b|frames?\\b|jerk|blur|skip|icons?\\b|zoom|chain ?mail|voronoi|clocks?|weave|commas?\\b|' +
  'pebbles|ripples|pinwheel|surface view|unfold|zip it up|zipper|star ?\\d|visuali[sz]ation|ipad|pixel|' +
  'twist|slider|frieze|sphere|hyperbolic|euclidean|tiling|geodesic|swarm|refactor|telemetry|latency|ghost|sharp|glow|turbulen',
  'i');

// Backward correction/reference cues: when a page note says "scratch that / correction / that was ... feedback for Orbiflow"
// within BACK_LINK_MS of the preceding clip, that preceding clip belongs to the page even without its own opening or telemetry.
const BACK_REF_RE = /\b(?:scratch that|correction|actually|that was|i meant|meant to say|referring to|previous note|last note)\b/i;
export const BACK_LINK_MS = 180_000;

const MIN = 60_000;
const cache = new WeakMap();
function prep(config) {
  let c = cache.get(config);
  if (!c) {
    const notes = config.notes || {};
    c = {
      before: (notes.beforeMin ?? 6) * MIN,
      after: (notes.afterMin ?? 3) * MIN,
      // An episode's span is [start, ts]; the telemetry also sends hidden / idle / sleep episodes up to a day long
      // (Pixel 9 #15235 spanned 14.75 h, Pixel 10 #15278 47 min, iPad #14488 1.93 h), which would join unrelated notes
      // and hijack `nearest`, so a span is capped at maxSpanMin (null or 0: uncapped) and sleep-spanning sparse episodes
      // are clamped to their active drawing time near `ts`.
      maxSpan: notes.maxSpanMin === null || notes.maxSpanMin === 0 ? Infinity : (notes.maxSpanMin ?? 10) * MIN,
      keys: new Set((config.devices || []).map((d) => d.key)),
      byKey: new Map((config.devices || []).map((d) => [d.key, d])),
      // devices of his that config.devices does not score (Safari on the Mac, an old iPad): optional label regexes
      hisDev: (notes.hisDev || []).map((rx) => new RegExp(rx)),
    };
    cache.set(config, c);
  }
  return c;
}

function noteWindow(note, config) {
  const { before, after } = prep(config);
  return [note.ts - before, note.ts + after];
}

// Active span [start, ts] of an episode: prefers e.start (episodeStartTs) when reasonable, caps at maxSpan, and clamps
// sleep-spanning episodes (dur > 5 min with sparse frames, or idle-sleep) near ts so sleeping phones don't hijack notes.
export function episodeSpan(e, config) {
  const maxSpan = prep(config).maxSpan;
  const startTs = Number(e?.start ?? e?.episodeStartTs);
  const hasStart = Number.isFinite(startTs) && startTs > 0 && startTs <= e.ts;
  const durField = Math.max(0, Number(e?.dur ?? e?.durationMs) || 0);
  const rawDur = hasStart ? Math.max(durField, e.ts - startTs) : durField;
  if (!Number.isFinite(maxSpan)) return [e.ts - rawDur, e.ts];
  let eff = Math.min(rawDur, maxSpan);
  const f = framesOf(e);
  const activeMs = f > 0 ? Math.max(30_000, Math.round((f / 30) * 1000)) : 30_000;
  const isSleepSpan = e?.sleep || e?.reason === 'idle-sleep' || (rawDur > 5 * MIN && rawDur > Math.max(5 * MIN, activeMs * 4));
  if (isSleepSpan && rawDur > MIN) eff = Math.min(eff, Math.max(MIN, activeMs));
  return [e.ts - eff, e.ts];
}
const span = episodeSpan;

function overlaps(e, a, b, config) {
  if (!Number.isFinite(e?.ts)) return false;
  const [s, t] = span(e, config);
  return s <= b && t >= a;
}

// "His" episode: one of the scored devices (config.devices), or a label config.notes.hisDev names. Strangers use the
// page too (it is public); their episodes neither make a note a page note nor speak for his device.
function isHis(e, config) {
  const c = prep(config);
  return c.keys.has(e.devKey) || c.hisDev.some((rx) => rx.test(e.dev || ''));
}

// A note is about the page when it names the page (in any engine's reading), or uses its vocabulary while one of his
// devices had the page open (an episode overlapping [t - beforeMin, t + afterMin]).
export function isPageNote(note, episodes = [], config) {
  if (!note) return false;
  if (namesPage(note.text || '') || namesPage(note.raw || '')) return true;
  if (forAnotherProject(note.text || '') || forAnotherProject(note.raw || '')) return false;
  if (!NOTE_VOCAB.test(note.text || '')) return false;
  const [a, b] = noteWindow(note, config);
  return episodes.some((e) => isHis(e, config) && overlaps(e, a, b, config));
}

// A report may name the surface instead of saying "feedback". Only an
// explicit page cue in an adjacent clip can give that report context.
function pageOpener(n) {
  return n && !forAnotherProject(n.raw || n.text) && (opensForPage(n.raw) || opensForPage(n.text));
}

function namedSurface(text) {
  const sig = sigHint(text);
  if (!sig || sig.length < 2) return false;
  // A rating, a bare number or a zoom factor is not enough.
  const mirror = (sig.length >= 3 && sig.includes('∗')) || /^∗+$/.test(sig);
  const crosscap = /^[2-9]{2,}×$/.test(sig) && /\bX\b|×/.test(text);
  return mirror || crosscap || sig.includes('∞') || /\b(?:orbifold|symmetry)\b/i.test(text);
}

export function spokenReportCue(n, previous, next) {
  if (pageOpener(n)) return true;
  if (forAnotherProject(n.raw || n.text)) return false;
  const since = n.ts - previous?.ts, until = next?.ts - n.ts;
  const following = since > 0 && since <= (NOTES_TELEMETRY?.FOLLOW_SEC ?? 300) * 1000 &&
    pageOpener(previous) && namedSurface(n.text);
  const beforeCue = until > 0 && until <= BACK_LINK_MS && pageOpener(next);
  if (!following && !beforeCue) return false;
  const c = classify(n.text);
  if (!['jerk', 'visual'].includes(c.category)) return false;
  if (following) return true;
  // The next clip explicitly corrects a chart or repeats the same
  // signature as a named shape. Keep the original wording and time.
  if (BACK_REF_RE.test(next.text) && c.viewParts.chart && NOTES_TELEMETRY?.mentionsPage?.(n.text)) return true;
  const sig = c.viewParts.sig;
  return !!sig && sig.length >= 2 && sig === sigHint(next.text) &&
    /\b(?:shape|orbifold|surface|symmetry)\b/i.test(next.text);
}

// Selects every note about the page from a day's clips: direct isPageNote matches, named follow-ups and a preceding clip
// within BACK_LINK_MS that a page note corrects or refers back to ("Oh, scratch that. That was projective disk. this is
// feedback for Orbi Flow"), unless that earlier clip is addressed to another project.
export function selectPageNotes(notes = [], episodes = [], config) {
  const list = (notes || []).filter((n) => n && Number.isFinite(n.ts));
  const indexed = list.map((n, idx) => ({ n, idx })).sort((a, b) => a.n.ts - b.n.ts || a.idx - b.idx);
  const direct = indexed.map(({ n }) => isPageNote(n, episodes, config));
  // A follow-up cannot itself supply a cue for another clip.
  const keep = indexed.map(({ n }, i) => direct[i] || spokenReportCue(n, indexed[i - 1]?.n, indexed[i + 1]?.n));
  for (let i = 1; i < indexed.length; i++) {
    if (!direct[i]) continue;
    const text = `${indexed[i].n.text || ''} ${indexed[i].n.raw || ''}`;
    if (!BACK_REF_RE.test(text)) continue;
    for (let j = i - 1; j >= 0; j--) {
      const dt = indexed[i].n.ts - indexed[j].n.ts;
      if (dt < 0 || dt > BACK_LINK_MS) break;
      if (keep[j]) break;
      const prevText = indexed[j].n.text || '';
      const prevRaw = indexed[j].n.raw || '';
      if (forAnotherProject(prevText) || forAnotherProject(prevRaw)) continue;
      keep[j] = true;
      break;
    }
  }
  const kept = new Set(indexed.filter((_, i) => keep[i]).map(({ idx }) => idx));
  return list.filter((_, idx) => kept.has(idx));
}

// ---------------------------------------------------------------------------------------------------------------------
// Classifying

// A rule: category, symptom tag, weight, regex. A category's score is the sum of the weights of its tags found in the
// note (each tag once); the note's category is the highest score, ties going jerk > visual > math > ui > feature, so a
// note that says both "jerky" and "button" is a jerk note. Jerk and visual words preceded by a negation within three
// words ("no skips", "not one skip", "isn't blurry") do not count, unless the rule is itself negative.
const R = (cat, tag, w, re, opt = {}) => ({ cat, tag, w, re, ...opt });
// "Any permutation" can be the row that moves the controls. Look for
// a position complaint in the same sentence as the two tab names.
const TC_PAIR = /\b(?:time(?: tab)?\s*(?:\+|and|plus|to|&)\s*colou?r|colou?r(?: tab)?\s*(?:\+|and|plus|to|&)\s*time)\b/i;
const TC_SHIFT = /\b(?:tabs?|dialogs?|sheet|pop-?up|card)(?: (?:it|they|is|are|keeps?|still|actually|really))* (?:jump(?:s|ed|ing)?|shift(?:s|ed|ing)?|mov(?:es?|ed|ing) (?:up|down|vertically)|chang(?:es?|ing) height)\b(?! (?:to|left|right|horizontally|sideways)\b)/i;
const TC_ALIGN = /\btabs? (?:should )?(?:stay|remain) (?:at )?(?:the )?same (?:height|vertical position)\b/i;
function tabShiftAt(text) {
  if (!TC_PAIR.test(text)) return -1;
  for (const { 0: phrase, index } of text.matchAll(/[^.!?]+/g)) {
    if (!TC_PAIR.test(phrase)) continue;
    const movement = phrase.search(TC_SHIFT);
    if (movement >= 0 && !negated(phrase, movement)) return index + movement;
    const align = phrase.search(TC_ALIGN);
    if (align >= 0 && (/\b(?:i want|please|should|make sure|keep)\b/i.test(phrase) ||
        /^\s*switch between\b/i.test(phrase))) return index + align;
  }
  return -1;
}

// A problem with the solver must concern copies at different phases or
// colours. A request to display a discrepancy meter alone is a feature.
const TC_CONTEXT = /\btime(?:\s*(?:\+|and)\s*colou?r|[- ](?:delay|offset|shift)s?)\b|(?:\bplus\s+|\+\s*)?(?:\b1\s*\/\s*2|½|\b(?:one |a )?half)[- ](?:time|(?:a |the )?period)\b/i;
const SEAM_WORDS = /\bnoisy (?:edges?|lines?|pixels?|picture|image|rendering)\b|\b(?:render\w*|picture|image|pixels?|edges?)\b[^.]{0,60}?\bnoisy\b|\bdirt(?:y|iness)\b|\bstray\b|\bweird (?:stripes|circles|dots|lines)\b|\bbreaks? in (?:the )?(?:rendering|diagram|pattern)\b|\bobvious breaks?\b|\bseams?\b|\bblack holes?\b|\bsome dots\b/i;
const RULES = [
  R('visual', 'riemann-pole', 3, /\b(?:(?:black|dark|blank|empty|riemann|ribbon) holes?|hole (?:at|around|near|in) (?:the )?(?:pole|infinity|middle|cent(?:er|re))|(?:is not|isn't|does not|doesn't|won't|fails to) (?:render(?:ed|ing)?|paint(?:ed)?|go|reach|extend|repeat|fill) (?:all the way in|(?:all the way )?(?:up )?(?:to )?(?:the )?(?:pole|infinity))|(?:infinite|infinity)\b[^.!?]{0,60}?\bbut (?:the )?\w+ (?:does not|doesn't|won't))\b/gi),
  R('visual', 'unfold-seams', 3, /\b(?:seams? (?:are |is |were |was |look |looks |keep |keeps |sometimes |still |just |too |very )*(?:(?:not|aren't|isn't|weren't|wasn't) (?:always )?(?:visible|showing|drawn)|missing|hidden|invisible|faint|barely visible|hard to see|disappear\w*|vanish\w*|fad(?:e|es|ed|ing))|(?:can't|cannot|couldn't|can barely|can hardly) see (?:some of |all (?:of )?|any of )?(?:the )?seams?|(?:missing|faint|invisible|disappearing) seams?)\b/gi),
  R('visual', 'ring-wrap', 3, /\b(?:(?:doesn't|don't|does not|do not|won't|will not|no longer) (?:quite )?(?:match(?: up)?|line up|join up|close|align|repeat)|(?:ends?|sides?|edges?|colou?rs?|halves) (?:are |is )?(?:misaligned|mismatched|not (?:matching|lining up|aligned))|(?:visible |obvious )?seam (?:at|where|across|in|on|along) (?:the )?(?:join|wrap|bottom|six|6|(?:conformal )?ring))\b/gi),
  R('visual', 'uhp-repeat', 3, /\b(?:(?:doesn't|don't|does not|do not|won't|will not|no longer) (?:keep )?(?:repeat|tile)(?! the (?:bug|test|problem))|(?:stops?|stopped|isn't|aren't|not) (?:repeating|tiling)|(?:tiles?|copies|repeats?|tiling) (?:stop|stops|disappear|disappears|cut off|are cut off|are missing))\b/gi),
  R('visual', 'jets-fringe', 3, /\b(?:fringing|(?:bright|white) fringes?)\b/gi),
  R('visual', 'jets-background', 3, /\b(?:never|doesn't|don't|won't|does not|do not|will not) (?:quite |really |ever )?(?:turn|go|become|get) (?:exactly |fully |completely |truly |pure )*black\b|\b(?:background|ground) (?:isn't|is not|never is) (?:quite |really |exactly |fully |completely |truly |pure )*black\b|\b(?:low[- ]contrast|washed[- ]out|gr[ae]y) instead of (?:pure )?black\b/gi),
  // jerk: the motion is not smooth, what the skip counter is for
  R('jerk', 'skips', 3, /\bskip(?:s|ping|ped|py)?\b/gi),
  R('jerk', 'jerk', 3, /\bjerk(?:s|y|ier|iness|ed|ing)?\b/gi),
  R('jerk', 'stutter', 3, /\bstutter\w*/gi),
  R('jerk', 'jitter', 3, /\bjitter\w*/gi),
  R('jerk', 'choppy', 3, /\bchopp(?:y|iness)\b|\bjudder\w*/gi),
  R('jerk', 'choppy', 3, /\bclunk(?:y|ier|iness)\b/gi),
  R('visual', 'drift', 3, /\bdrift(?:s|ed|ing)?\b/gi),
  R('visual', 'release-turn', 3, /\b(?:chang(?:e[sd]?|ing) (?:its |the )?directions?|direction (?:is |keeps |has )?(?:chang(?:e[sd]?|ing)|flips?|revers\w*)|(?:wrong|opposite|different) direction|revers(?:es|ed|ing)|veers?(?: off)?|turns? (?:sideways|backwards?)|goes (?:sideways|backwards?))\b/gi),
  R('jerk', 'low-fps', 2, /\bframe ?rates?\b|\bframes? (?:per|a) second\b|\bfps\b|\bworst(?:[- ]case)? frames?\b|\b\d{1,3} ?frames\b/gi),
  R('jerk', 'sluggish', 3, /\bsluggish\w*|\blagg(?:y|ing)\b|\blags\b/gi),
  R('jerk', 'slow', 2, /\bslowness\b|\b(?:obviously|noticeably|clearly|visibly|extremely|quite|so|very|really|pretty|too|a bit|a little|kind of|felt|feels|feel|is|was|it's|looks|rendering) slow\b(?![\s-]*(?:down|motion)\b)/gi),
  R('jerk', 'pause', 2, /(?<!\b(?:button|key|space|spacebar|bar|tap|click|toggle|shortcut|control)\s+)\bpauses\b(?!\s+(?:the\s+)?(?:play|animation|playback|motion|flow|video|rotation|spinning)\b)|\bpause (?:a little|briefly|for a)\b|\bhangs\b|\bhanging\b/gi),
  R('jerk', 'hitch', 2, /\bhitch\w*|\bstall(?:s|ed|ing)?\b|\b(?:a|some|noticeable) delay\b/gi),
  R('jerk', 'not-smooth', 2, /\b(?:not|isn't|wasn't|aren't|never|doesn't|don't|didn't|does not|do not) (?:(?:look|feel|seem|looking|feeling)s? )?(?:very |really |quite |that |at all )?smooth\b/gi, { noNeg: true }),
  R('jerk', 'perf', 1, /\bperformance\b|\binefficien\w*|\bfast enough\b|\brendering speed\b/gi),
  // visual: what each frame looks like
  R('visual', 'generator-visibility', 3, /\bgenerator(?:s| (?:marks?|lines?|dots?)) (?:sometimes |keep |briefly |suddenly )?(?:turn(?:s|ed)? off|disappear(?:s|ed|ing)?|vanish(?:es|ed|ing)?|(?:are|go|went) missing)\b/gi),
  R('visual', 'blurry', 3, /(?<!motion[- ])\bblur(?:ry|riness|red|ring|s)?\b|\bsmear\w*|\bfuzz(?:y|ier|iness)\b/gi),
  R('visual', 'blurry', 3, /\bnot (?:very |really |quite |that |actually |completely )?(?:sharp|crisp)\b|\bshould be (?:completely |super |really )?sharp\b/gi, { noNeg: true }),
  R('visual', 'pixelated', 3, /\bpixelat\w*|\bpixel boundaries\b|\bspeckl\w*/gi),
  R('visual', 'faceting', 3, /\b(?:blocky|faceted|low[- ]poly)\b/gi),
  R('visual', 'low-quality', 2, /\blow[- ]?res(?:olution)?\b|\bresolution (?:is |seems )?(?:quite |very |too |a bit )?low\b|\b(?:low|medium)[- ]quality\b|\bquality (?:drops|dropped|went down)\b|\bpoor (?:quality|fidelity)\b|\b(?:fidelity|sharpness|quality) (?:is |seems |looks )?(?:quite |very |pretty |really )?(?:low|poor|bad)\b/gi),
  R('visual', 'ghosting', 3, /\bghost\w*|\bafter-?images?\b|\bmultiple copies\b|\bdouble images?\b/gi),
  R('visual', 'motion-blur', 2, /\bmotion[- ]blur\w*/gi, { noNeg: true }), // nearly always: it is missing
  R('visual', 'pops', 3, /\bpop(?:s|ping|ped)?\b(?!\s+(?:up|open)\b)/gi),
  R('visual', 'jumps', 1, /\bjump(?:s|ing|ed|y)?\b(?!\s+(?:to|between|back)\b)/gi),
  R('visual', 'quality-switch', 2, /\b(?:switch\w*|alternat\w*|chang\w*|transition\w*|jump\w*|goes|went|flip\w*)\s+(?:\w+\s+){0,2}(?:from|between)\s+(?:\w+\s+){0,2}(?:low|high|regular|reduced|blurry|sharp|fine|coarse)\b|\b(?:switch\w*|alternat\w*|transition\w*|jump\w*)\b[^.]{0,40}?\b(?:higher|lower|low|high|finer|coarser|reduced) (?:quality|resolution|scale|res\b|model)|\b(?:low|high) (?:quality|resolution) (?:to|and) (?:low|high)\b|\bsharp (?:jump|transition|change|discontinuit)\w*|\btransition\w*\b[^.]{0,60}?\b(?:is|was|looks|seems|feels) (?:a little |a bit |kind of |quite |very |too )?(?:clunky|rough|abrupt|bad|jarring|obvious|noticeable)\b/gi),
  R('visual', 'flicker', 3, /\bflicker\w*|\bshimmer\w*/gi),
  R('visual', 'clipped', 3, /\b(?:top|bottom|left|right|picture|image|rendering|canvas|pattern|view|disc|globe)(?: (?:part|half|edge|side|row|of the (?:picture|image|view|canvas|pattern)))? (?:is |was |gets? |got |looks? )?(?:cut off|clipped|cropped)\b|\b(?:picture|image|rendering|canvas|pattern|view|disc|globe|halves) (?:no longer |doesn't |does not |don't |is not |isn't )fit(?:s|ting)? (?:in|on|into) (?:the |my )?(?:window|screen|viewport)\b/gi),
  R('visual', 'figure-loss', 3, /\b(?:scrolls?|figures?|motifs?|pinwheels?|commas?|pebbles?|clocks?|copies)\b (?:are |is |keep |keeps |just |suddenly |appearing and )*(?:disappear\w*|vanish\w*|jump(?:s|ing|ed)?)\b/gi),
  R('visual', 'blank', 3, /\b(?:black|white|blank) (?:screen|swaths?|background)\b|\brendered (?:as )?(?:black|white)\b|\bjust black\b|\ball white\b|\b(?:everything|things|they|circles?|lines?|labels?|the \w+) (?:just )?(?:disappear(?:s|ed|ing)?|vanish\w*)\b(?! (?:when|once|after|if))|\bdisappear(?:s|ed|ing)? and (?:then )?reappear\w*|\bappearing (?:and )?disappearing\b/gi),
  R('visual', 'halo', 3, /\bhalos?\b/gi),
  R('visual', 'moire', 3, /\bmoir[eé]\w*/gi),
  R('visual', 'disc-rim-gap', 3, /\b(?:gaps?|strips?|bands?|stripes?)\b/gi),
  // "Should merge to make a smooth circle without jagged edges" describes
  // the requested result. "Looks smooth without jagged edges" is praise.
  R('visual', 'aliasing', 2, /\b(?:should|please|i want|needs? to)\b[^.!?]{0,58}\bsmooth (?:circle|rim|disc|disk) without (?:any )?(?:jagged|ragged) edges?\b/gi),
  R('visual', 'aliasing', 2, /\balias\w*|\bragged\b|\bjagged\w*|\bjaggies\b|\bangular\b|\bsharp angles\b|\bcrinkl\w*|\bstair-?step\w*|\bsee the angles\b/gi),
  // "noisy" is a fault of the picture only next to the picture's own words ("noisy edges", "the rendering … looks quite
  // noisy"); alone it is his word for a design that shows too much ("it's too noisy, just highlight the mirror", "the
  // tilings look a little noisy": requests, 11 Dec 2026), which the instruments are not there to catch
  R('visual', 'artifacts', 2, /\bart[ie]facts?\b|\bglitch\w*/gi),
  R('visual', 'artifacts', 2, new RegExp(SEAM_WORDS.source, 'gi')),
  R('visual', 'colour', 1, /\btoo (?:bright|dark|thick|thin)\b|\b(?:overly|uncomfortably|super) bright\b|\bbright white lines\b|\bintensity (?:drops|issue|jumps|changes)\b|\bcolou?rs? (?:are |is |look )?(?:wrong|off)\b|\bchanges? colou?r\w*|\bsame colou?r\b|\bsingle colou?r\b/gi),
  R('visual', 'edges', 1, /\b(?:on|at|in|around|along) the (?:corners?|edges?|rim|border|sides)\b|\b(?:top|bottom) (?:part|pixels|row)\b/gi),
  R('visual', 'looks-bad', 1, /\blooks? (?:kind of |a little |a bit |quite |really |very |super |pretty |actually )?(?:bad|ugly|weird|off|wrong|broken|funny|strange|odd|unpleasant|jarring)\b|\bugly\b|\bunpleasant\b|\bjarring\b|\bdistort\w*|\bsomething (?:funny|weird|wrong|strange|odd) (?:is )?(?:happening|going on)\b|\boverlapp\w*/gi),
  R('visual', 'broken', 2, /\b(?:rendering|render|visuali[sz]ation|simulation|picture|image) (?:is |looks |seems )?(?:completely |totally )?broken\b|\brendering (?:bug|issue|problem)\b|\bsomething (?:is )?(?:wrong|funny|weird) with (?:the )?render\w*/gi),
  R('visual', 'scale', 1, /\bscale (?:is |seems |looks )?(?:off|wrong)\b|\bspec?ks? (?:are |is )?(?:too |kind of )?large\b/gi),
  R('visual', 'tc-discrepancy', 3, /\b(?:something (?:is )?wrong with (?:the )?solver|solver (?:has (?:a |some )?bug|is (?:wrong|broken|buggy))|bug in (?:the )?(?:time[- ]delay )?solver|discrepanc(?:y|ies) in (?:the )?(?:solution|dye|solver))\b/gi),
  // math: the picture is mathematically wrong
  R('math', 'symmetry', 3, /\bwrong (?:group|symmetry|orbifold)\b|\bsubgroups?\b|\bcosets?\b|\bnon-?normal\b|\bpermut\w+|\bcolou?r(?:ing)? symmetr\w*|\bcolou?rings?\b|\bsymmetr\w* (?:is |are |looks? )?(?:wrong|incorrect|broken)\b|\bimplemented incorrectly\b/gi),
  R('math', 'domain', 2, /\bfundamental domains?\b/gi),
  R('math', 'surface', 2, /\b(?:3d|three[- ]dimensional) shape\b|\bthe shape (?:is|looks)\b|\bcaps\b|\bpillows?\b|\bsheath\b|\bhandles? (?:is|are|looks?) (?:weird|asymmetric\w*|wrong|ugly)\b|\basymmetric\w*|\bsuspiciously symmetric\b|\binfinity tip\b|\bsphere disappeared\b|\bsee the cones\b/gi),
  R('math', 'cone-point', 1, /\bcone points?\b|\bsingularit\w+/gi),
  R('math', 'symmetric', 1, /\bsymmetric(?:al|ally)?\b/gi), // "asymmetric" is the surface rule's
  R('math', 'mirror', 1, /\bmirrors\b|\bthe mirrors?\b|\bmirror lines?\b|\breflections?\b/gi), // not the verb ("mirror this")
  R('math', 'geometry', 2, /\bsupposed to be\b|\binfinite (?:euclidean )?plane\b|\border of the (?:point )?group\b|\bpoint group\b|\beuler\b|\bcurvature\b|\bangle sum\b|\bdouble-check the method\b|\bis (?:this|that|it) (?:really )?necessary\b|\binvalid\b|\bnot (?:a )?valid\b/gi),
  R('math', 'extent', 2, /\bceiling\b|\bhits? (?:the|a) (?:limit|ceiling|funnel)\b|\binfinite scroll\b|\bscroll(?:ing)? (?:up )?forever\b/gi),
  R('math', 'orientation', 1, /\bcanonical\b|\bnot (?:really )?cent(?:er|re)d\b|\bcent(?:er|re)ring\b|\borientation\b/gi),
  // ui: controls, gestures, words on the screen
  R('ui', 'button', 1, /\bbuttons?\b/gi),
  R('ui', 'icon', 2, /\bicons?\b/gi),
  R('ui', 'slider', 2, /\bsliders?\b|\bscrubber\b/gi),
  R('ui', 'menu', 1, /\bmenus?\b|\bdrop-?downs?\b|\bselectors?\b|\bswitcher\b|\btabs\b|\bdialog\b|\bpanel\b|\btop (?:bar|row)\b|\bbottom (?:bar|controls)\b|\bcontrols?\b/gi),
  R('ui', 'gesture', 2, /\btwo[- ]?fing\w*|\bwith (?:my |two |one )?fingers\b|\bpinch\w*|\bswip\w+|\bflick(?:s|ed|ing)?\b|\blong[- ]?press\w*|\bhover\w*|\bgestures?\b|\binertia\b|\bdouble[- ]click\w*|\bscroll direction\b|\b(?:counter-?)?clockwise\b/gi),
  R('ui', 'pointer', 2, /\bmouse\b|\btrack ?pad\b|\b(?:scroll|mouse) ?wheel\b/gi),
  R('ui', 'keyboard', 2, /\bkeyboard\b|\bshortcut\b|\bcommand ?\+|\barrow (?:keys?|buttons?)\b|\bspace ?(?:bar|button|key)\b/gi),
  R('ui', 'keyboard', 2, /\bpress (?:the )?[A-Z]\b(?![a-z])/g),
  R('ui', 'text', 1, /\blabels?\b|\bwording\b|\bwords\b|\btext\b|\bdescriptions?\b|\bparagraph\b|\bexplanation\b|\btooltips?\b|\b(?:could|should) (?:just )?be called\b|\bcall it\b/gi),
  R('ui', 'layout', 1, /\b(?:too|very|super|quite|kind of) (?:small|tiny|narrow|large|big|wide)\b|\b(?:bigger|larger|smaller|wider|narrower)\b|\b(?:doesn't|don't|does not|didn't) fit\b|\bfit (?:on|in|vertically|horizontally)\b|\bhard to (?:click|tap|see|find|hit|reach|read|select)\b|\bcan't find\b|\bhidden\b|\b(?:upper|lower|bottom|top) (?:left|right)\b|\blayout\b|\bpadding\b|\bgr[ae]yed out\b|\btranslucen\w*|\bopacity\b|\bvertical(?:ly)?\b|\bhorizontal(?:ly)?\b|\barranged\b/gi),
  R('ui', 'catalog', 1, /\bcatalog\w*|\bcards?\b/gi),
  R('ui', 'overlay', 1, /\bdashed lines?\b|\boverlay\b|\bindicators?\b|\bdistracting\b|\bturned (?:on|off)\b|\bturn (?:it|them) (?:on|off)\b/gi),
  R('ui', 'dead-control', 2, /\b(?:does|did) nothing\b|\bnothing happens\b|\b(?:doesn't|didn't|does not|did not) (?:do anything|respond|work)\b|\b(?:is |still )?not working\b|\bisn't working\b|\bcan't (?:zoom|drag|rotate|scroll|pan|move|click|select|get out|dismiss)\b/gi),
  R('ui', 'declutter', 1, /\bget rid of\b|\bremove\b|\bdon't need\b|\bunnecessary\b|\bnot needed\b|\bextraneous\b|\bredundant\b|\bdrop (?:it|the|that|this)\b|\btoo (?:much|many) (?:detail|text|words)\b/gi),
  R('ui', 'pen', 1, /\bpen(?:cil)?\b/gi),
  // feature: something to add or change (the catch-all for wishes)
  R('feature', 'request', 1, /\bI (?:really )?(?:want|wish|would like|'d like)\b|\bI should (?:have|be able|add|create|develop|incorporate|implement|make|figure|find)\b|\bshould (?:also |still |just |really |maybe |probably |only |not |definitely )?[a-z]+\b|\bshouldn't\b|\bwould be nice\b|\bcan you\b|\bmaybe (?:add|have|make|use|mirror|copy|show|give|put|try|move|there should)\b|\bmakes sense to\b/gi),
  R('feature', 'new', 1, /\badd(?:ing)?\s+(?:a|an|another|some|more|the|extra)\b|\bnew (?:print|pattern|view|metric|control|parameter|button|app|feature|kind)\b|\bimplement\w*|\bcreate\b|\bsupport for\b|\boptions?\b|\bparameters?\b/gi),
  R('feature', 'default', 1, /\bby default\b|\bdefault (?:view|should|setting|to)\b|\bshould be the default\b|\bthe default\b/gi),
  R('feature', 'replace', 1, /\breplace\b|\breuse\b|\binstead of\b|\brename\b/gi),
  // how the page behaves rather than how it looks: play that stops, animation speed, scale of drawing
  R('feature', 'behaviour', 1, /\bshould (?:still |just )?(?:continue|keep (?:playing|going|rotating|spinning)|not stop)\b|\bshouldn't stop\b|\b(?:play|animation|rotation)\b[^.]{0,30}?\bstop(?:s|ped)\b|\bstops after\b|\bnormali[sz]\w*|\bunexpected\b|\bchang(?:ed|es) directions?\b|\bdifferent direction\b/gi),
  R('feature', 'speed', 1, /\b(?:way |much |a bit |a little )?too (?:fast|slow(?:ly)?)\b|\b(?:\d+ ?%|twice as|two times|three times) (?:slower|faster|as slow|as fast)\b|\b(?:rotation|animation|play|turbulence|scrolling) speed\b|\bmoving (?:but )?(?:very|really|way too) slowly\b|\bextremely fast\b/gi),
];
// Tags that say when or about what, not what is wrong: kept as symptoms, weigh nothing.
const QUALIFIERS = [
  ['cold-start', /\bfirst (?:scroll|swipe|drag|time|frames?)\b|\bpre-?warm\w*|\bin the beginning\b|\bvery first\b|\bwhen I (?:just )?(?:started|opened)\b/i],
  ['abrupt', /\babrupt\w*/i],
  ['hz', /\b(?:60|sixty|120|one twenty) ?(?:hz|hertz)\b|\bhertz\b/i],
  ['regression', /\bgot broken\b|\bbroke\b|\bregression\b|\bused to (?:be|work)\b|\bdidn't used to\b|\bchange just got pushed\b/i],
];
const ORDER = ['jerk', 'visual', 'math', 'ui', 'feature'];

// Words about the meter itself (the top line of skips, pops, Hz and fps): asking to hide it or to give it padding are UI
// requests, not complaints about jerk.
const METER = /\b(?:top|status|telemetry|diagnostics?) (?:bar|line|indicator)\b|\bframes per second\b|\bthe (?:quality )?indicator\b|\bthe line (?:which|that) (?:shows|gives)\b|\bshow(?:s|ing)? (?:me )?(?:the )?(?:skips?|ghosts?|pops?|ghost count|skip count)(?: and (?:the )?(?:skips?|ghosts?|pops?))?\b/i;
const METER_UI = /\b(?:hide|hiding|padding|pad it|pre-?allocate|slide around|jumping around|shorten|shortcut|debug mode|debug view|toggle|parameter of the page|remove it|get rid of)\b/i;
// What he says about the meter: it missed what he saw / it reports what he does not see / it agrees.
// Missed: a negation before one of the meter's verbs (register, record, detect, reflect, count, report, catch, capture,
// pick up, show in the pops or the bar), but not an infinitive ("a slow swipe ought not to register as a tap" is about a
// gesture); or the meter saying all is well ("the bar reads sharp", "it says no skips") against what he sees, in that
// sentence or the one before ("Look at the rim, it is clearly soft. The bar reads sharp."), so that a screen that
// "shows zero skips all morning", with nothing seen against it, is no claim.
const MISSED = /(?:\b(?:not|never|no|nothing)\b|n't\b)(?!\s+to\b)[^.!?]{0,40}?\b(?:regist\w*|record(?:ed|ing|s)?\b|detect\w*|reflect\w*|counted\b|report(?:ed|ing|s)?\b|catch\w*|caught\b|captur\w*|picked up\b|pick(?:s|ing)? (?:it |this |that |them )?up\b|show(?:s|n|ing)? (?:up )?(?:in|on) (?:(?:the|its|my|this|that|[a-z]{1,3}) )?(?:pops?|skips?|ghosts?|telemetry|metrics?|bar|counter|meter|status|top|diagnostics?)\b)/i;
const METER_SAYS = /\b(?:says?|saying|shows?|showing|reads?|reading|reports?|reporting)\s+(?:as\s+)?(?:that\s+)?(?:it's\s+|it is\s+|things are\s+|everything is\s+|everything's\s+)?(?:sharp|high quality|no (?:skips|pops|ghosting|jerks)|zero (?:skips|pops)|0 (?:skips|pops))\b/i;
const SEES_OTHERWISE = /\b(?:but|however|though|although|yet|whereas|actually|obviously|clearly|definitely)\b|\bI (?:can |could )?(?:see|notice)\b|\bI'm (?:seeing|noticing)\b|\bI am (?:seeing|noticing)\b/i;
// A claim about the meter names what the meter shows or counts ("the button is not registering my taps" is no claim).
const METER_WORD = /\b(?:skip\w*|jerk\w*|stutter\w*|hitch\w*|judder\w*|jitter\w*|jank\w*|pops?|popping|ghost\w*|telemetry|meter|counter|count(?:s|ed|ing)?|metrics?|bar|indicator|diagnostics?|detectors?|instruments?|status|sharp|quality|blur\w*|pixelat\w*|fps|frame ?rate|hz)\b/i;
// ... or with the meter as the subject (DESIGN-v3 §7: "the ghosts didn't show it", "the ghost count didn't show it", which
// MISSED reads as no claim): the ghosts, the ghost count, the meter, the counter, the bar or the telemetry, then did not,
// didn't, does not, doesn't or never, then show, catch or count, then it, them or that.
const METER_SUBJECT_MISSED = /\bthe (?:ghosts?|ghost count|meter|counter|bar|telemetry)\s+(?:did not|didn't|does not|doesn't|never)\s+(?:show(?:ed|s)?|catch(?:es)?|caught|count(?:ed|s)?)\s+(?:it|them|that)\b/i;
// A counter stuck while the picture moves, or a request to count the jumps he is seeing now.
// "The build is not updating" and general proposals for new statistics say nothing about a miss.
const STUCK_COUNTER = /\b(?:(?:skip|pop|ghost)s?(?: (?:count|counter))?|meter|counter|telemetry) (?:is not |are not |was not |isn't |aren't |doesn't |does not |didn't |never )(?:being )?(?:updat\w*|increas\w*|chang\w*)\b/i;
const COUNT_THESE = /\b(?:telemetry|meter|counter) should (?:also )?count (?:this|that|these|those|them) (?:as|under|in) (?:(?:the|a) )?(skip|pop|ghost)s?\b/i;

// "Count these under pops" names a meter. It reports a miss only when
// the speaker also describes a visible event, not a proposed test.
function countRequest(t) {
  const request = COUNT_THESE.exec(t);
  if (!request) return;
  const event = /\b(?:jump|jerk|disappear|flicker|stutter)(?:s|ing|ed)?\b/i;
  for (const clause of t.split(/[.!?]|\b(?:but|however)\b/i)) {
    if (/\b(?:if|unless|future|hypothetical|suppose|imagine)\b/i.test(clause)) continue;
    const observation = clause.split(/\bright now\b/i).at(-1);
    const hit = event.exec(observation);
    if (!hit) continue;
    const before = observation.slice(0, hit.index), after = observation.slice(hit.index + hit[0].length);
    if (/\b(?:would|could|may|might|should|avoid|prevent|please|test|without|never|no|not)\b|n't\b/i.test(before)) continue;
    if (/^\s+(?:(?:are|is|have|has)\s+)?(?:gone|stopped|fixed|absent|disappeared|no longer|not visible)\b/i.test(after)) continue;
    return { index: request.index, meter: request[1].toLowerCase() + 's' };
  }
}
// The index of the first claim that the meter missed it, or -1.
function missedAt(t, count) {
  if (!METER_WORD.test(t)) return -1;
  const at = [];
  const stuck = STUCK_COUNTER.exec(t);
  if (stuck) at.push(stuck.index);
  if (count) at.push(count.index);
  const m = MISSED.exec(t);
  if (m) at.push(m.index);
  const direct = /\b(?:the |my )?(?:meter|telemetry|counter|detectors?|instruments?) (?:missed|misses|is missing) (?:it|that|those|them|these|the (?:jerks?|skips?|pops?|stutters?))\b/i.exec(t);
  if (direct) at.push(direct.index);
  const ms = METER_SUBJECT_MISSED.exec(t);
  if (ms) at.push(ms.index);
  // A named loss can be the direct object ("the meter isn't showing
  // these skips"). A hidden counter, field or chart is a UI issue.
  const missingEvents = /\b(?:meter|telemetry|counter|detector|bar)\s+(?:(?:(?:is|was) not|isn't|wasn't) (?:showing|counting|catching)|(?:did not|didn't|does not|doesn't|never) (?:show|count|catch))\s+(?:the|those|these) (?:jerks?|skips?|pops?|stutters?|jumps?|ghosting)\b(?!\s+(?:count\w*|field|bar|chart|label|button|history|column|graph|panel|number|rate|total|tab|indicator)\b)/i.exec(t);
  if (missingEvents) at.push(missingEvents.index);
  // A relative clause already has an object, e.g. "artifacts that
  // the meter didn't show". Don't infer a miss from a missing UI field.
  const relative = /\b(?:art[ie]facts?|glitches|glitch|skips?|jerks?|jumps?|pops?|stutters?|ghosting|flicker) (?:that |which )?(?:the )?(?:meter|telemetry|counter|detector) (?:did not|didn't|does not|doesn't|never) (?:show(?:ed|s)?|catch(?:es)?|caught|count(?:ed|s)?)\b/i.exec(t);
  if (relative) at.push(relative.index);
  const sentences = [...t.matchAll(/[^.!?]+(?:[.!?]+|$)/g)];
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i][0];
    const k = s.search(METER_SAYS);
    if (k >= 0 && (SEES_OTHERWISE.test(s) || (i > 0 && SEES_OTHERWISE.test(sentences[i - 1][0])))) { at.push(sentences[i].index + k); break; }
  }
  return at.length ? Math.min(...at) : -1;
}
// ... only some of the time ("some are counted and some are not", "half the time")
const MISSED_SOME = /\bsome (?:\w+ )?(?:are|is|get|were|was) (?:not |being )?(?:counted|registered|detected|recorded|reported)\b[^.!?]{0,40}\bsome\b|\bhalf (?:of )?the time\b|\bsometimes (?:it's |it is |it )?(?:saying|says|shows|showing|reports|reporting|reads)\b|\bnot always\b/i;
const FALSE_ALARM = /\b(?:regist\w*|count\w*|report\w*|show\w*|says?)\s+(?:a lot of\s+|lots of\s+|many\s+|so many\s+|some\s+)?(?:skips|pops)\b[^.!?]{0,60}?(?:\bnot\b|n't\b|\bnever\b)[^.!?]{0,25}?\b(?:see|seeing|notice|noticing)\b/i;
const AGREES = /\b(?:correctly|properly)\s+(?:regist|record|detect|count|report)\w*|\b(?:they're|they are|it's|it is|are|is|were|was)\s+(?:actually\s+|being\s+)?(?:registering|registered|recorded|detected|counted|reported)(?:\s+correctly)?\b(?!\s+(?:not|in the telemetry,? but))|\bsee them reflect\w*|\bthe pops registered\b/i;
// A comparison of rates requires a positive observation of the same
// symptom. "I only see skips when scrolling" is a condition, not a rate.
function overcountOf(text) {
  for (const clause of text.split(/[.!?]/)) {
    const high = /\b(?:counter|meter|telemetry) (?:is |was )?(?:see(?:s|ing)|report(?:s|ing)|show(?:s|ing)|register(?:s|ing)|count(?:s|ing)) (?:a lot of|lots of|(?:so |too )?many) (skip|pop|ghost)s\b/i.exec(clause);
    if (!high) continue;
    const contrast = clause.slice(high.index + high[0].length).trim();
    const low = /^(?:but|though|although|yet|whereas|while) (?:actually )?I(?:'m| am)? (?:only |just )?(?:see|saw|seeing|notice|noticing) (?:only |just )?(?:a |an |one )?(few |occasional )?(skip|pop|ghost)s?\b(.*)$/i.exec(contrast);
    if (!low || low[2].toLowerCase() !== high[1].toLowerCase()) continue;
    if (low[1] || /^ (?:every (?:few|couple of|several|\d+)|occasionally|once in a while)\b/i.test(low[3]))
      return high[1].toLowerCase() + 's';
  }
  return null;
}

// Praise of what he sees now ("it looks sharp", "keep that"); preferring an older build is a complaint, so neither
// "like" nor "better" is praise here, and praise followed by "but" does not count.
const PRAISE = /\b(?:looks?|looking|feels?|works?|working|is|it's) (?:really |quite |very |actually |pretty |so |super )?(?:great|nice|good|fine|sharp|smooth|perfect|beautiful)\b(?![^.!?]{0,30}\b(?:but|however|except)\b)|\bkeep (?:that|it|this)\b|\bthat was good\b/i;
// "it doesn't look smooth" is no praise, nor is the meter's "it says it's sharp"; "no skips, it looks smooth" still is
const PRAISE_NEG = /\b(?:doesn't|don't|didn't|does not|do not|did not|isn't|is not|wasn't|was not|not|never)\s+(?:\w+\s+)?$|\b(?:says?|saying|shows?|showing|reports?|reporting|reads?|reading|registers?|registering)\s+(?:that\s+|as\s+)?$/i;
const RETRACT = /\bnever ?mind\b|\bignore (?:that|the previous|my last)\b|\blooking at the old (?:version|build)\b|\bit was the old (?:version|build)\b/gi;
// A request for a test to be built names faults only as what to look for (his ask of 11 Dec 2026 for an overnight run on
// each of his devices, to look for ghosts and jerk, was a wish, not a fault he saw). TEST_FRAME: the note asks for a test,
// a nightly or a harness; TEST_SENT: a sentence that asks to test, check or look for something (what is named there
// is what to look for).
const TEST_FRAME = /\b(?:daily|nightly|overnight|every night|each night)\b[^.!?]{0,60}?\b(?:tests?|testing|checks?|thing|job|run|harness|benchmark|suite)\b|\b(?:tests?|testing|checks?)\b[^.!?]{0,40}?\b(?:daily|nightly|overnight|every night|each night|on all (?:\w+ )?devices|on every device)\b|\bI (?:need|want|would like|'d like) (?:a|an|some) (?:tests?|checks?|benchmark|harness|daily|nightly|automated)\b|\b(?:automated|automatic) (?:tests?|testing|checks?)\b|\btest (?:suite|harness)\b/i;
const TEST_SENT = /\b(?:test(?:s|ed|ing)?|check(?:s|ed|ing)?|look(?:s|ed|ing)? (?:at|for)|watch(?:es|ing)? for|make sure|making sure|eliminat\w*|detect\w*|measur\w*|catch(?:es|ing)?)\b/i;

const NEG_BEFORE = /\b(?:no|not|without|never|zero|isn't|aren't|wasn't|weren't|doesn't|don't|didn't|hardly|barely|nothing)\b(?:\s+\S+){0,3}\s*$/i;
function negated(text, index) {
  return NEG_BEFORE.test(text.slice(Math.max(0, index - 48), index));
}

// Dictation sprinkles commas ("it turns, all, gray"): rules read the text with commas folded into spaces.
const unComma = (s) => s.replace(/,/g, ' ').replace(/[ \t]+/g, ' ');

function shapeSubject(before) {
  // A signature may come between the shape and its description. Check
  // the entire name so "the handle on OX and the picture" cannot match.
  // Speech often restarts the subject, as in "the shape for OX, the handle".
  const nouns = before.split(/\b(?:handles?|shapes?|meshes|mesh|tubes?|caps?|cones?|surfaces?)\b/i);
  if (nouns.length < 2) return false;
  // Dictated asides can separate the noun from "it's looking kind of".
  // Consume only a device aside and a pronoun, never a new subject.
  const tail = nouns.at(-1)
    .replace(/^ on (?:my|the) (?:phone|ipad|tablet|laptop|pixel(?: (?:9|10))?)\b/i, '')
    .replace(/^(?: and)? (?:it(?:'s)?|they(?:'re)?)\b/i, '');
  const subject = /^(?: (?:on|for|of|in) (?:the )?([^.!?;]{1,48}?))?(?: (?:is|are|looks?|looking|seems?|quite|rather|too|very|really|a bit|kind of|sort of))* $/i.exec(tail);
  if (!subject) return false;
  const name = subject[1];
  return !name || (name.split(/[- ]/).every(s => NUMWORD[s.toLowerCase()] ||
    /^(?:[0-9OFX×∞∗*•]+|stars?|infinity|double|triple|quadruple)$/i.test(s)) && !!sigHint(name));
}

function scoreText(raw, linkedView) {
  const text = unComma(raw);
  const score = { jerk: 0, visual: 0, math: 0, ui: 0, feature: 0 };
  const tags = new Map(); // tag -> {cat, w, at}
  for (const rule of RULES) {
    if (rule.tag === 'jets-fringe' && (!/\bjets?\b/i.test(text) || firstOf(PRINT_RULES, text) !== 'jets')) continue;
    if (rule.tag === 'jets-background' && !/\b(?:jets?|fluid)\b/i.test(text)) continue;
    if (rule.tag === 'tc-discrepancy' && !TC_CONTEXT.test(text)) continue;
    rule.re.lastIndex = 0;
    let m, at = -1, tag = rule.tag;
    while ((m = rule.re.exec(text))) {
      if (m[0] === '') { rule.re.lastIndex++; continue; }
      if (tag === 'release-turn') {
        const around = text.slice(Math.max(0, m.index - 180), rule.re.lastIndex + 120);
        if (!/\b(?:let(?:ting)? go|lift(?:ing|ed)?|inertia\w*|coast\w*|releas(?:e|ing|ed)|momentum|wheel tail|stop(?:ping|ped)? scrolling)\b/i.test(around) ||
            /\b(?:play|playback|slider|key|button|3d|surface (?:view|pane))\b/i.test(around) ||
            /\b(?:please|want to|can I|should|shouldn't|do not|doesn't|not) $/i.test(text.slice(0, m.index)) ||
            linkedView?.chart === '3D' || param(linkedView?.hash, 'tab') === 'surface') continue;
      }
      if (tag === 'unfold-seams' && !/\bunfold\w*\b/i.test(text) && param(linkedView?.hash, 'unf') === null) continue;
      if (tag === 'riemann-pole') {
        // "Ribbon hole" on Jets was the spoken name for this projection.
        const ribbon = /^ribbon hole/i.test(m[0]) && /\bjets?\b/i.test(text);
        if ((linkedView?.chart ?? firstOf(CHART_RULES, text) ?? (ribbon ? 'riemann' : null)) !== 'riemann' ||
            param(linkedView?.hash, 'tab') === 'surface' ||
            /^ (?:is |has )?(?:now )?(?:gone|fixed|disappeared)\b/i.test(text.slice(rule.re.lastIndex))) continue;
      }
      if (tags.has('riemann-pole') && tag === 'artifacts' && /\bblack holes?\b/i.test(m[0])) continue;
      // Missing edges in Unfold are the opposite of unwanted seam ink.
      // Keep separate reports of stray ink or a blank screen.
      if (tags.has('unfold-seams') && (tag === 'artifacts' || tag === 'blank') && /\bseams?\b/i.test(m[0])) continue;
      if (tag === 'ring-wrap') {
        const view = linkedView ?? viewHintParts(text);
        if (view.chart !== 'ring' || (view.print && !['jets', 'fluid'].includes(view.print)) ||
            param(view.hash, 'tab') === 'surface' ||
            /\b(?:count(?:er)?|fps|meter|number|timing|button|label|animation|playback|movie|loop|menu|title|url) $/i.test(text.slice(0, m.index))) continue;
      }
      if (tag === 'uhp-repeat') {
        const view = linkedView ?? viewHintParts(text);
        if (view.chart !== 'uhp' || (view.print && !['jets', 'fluid'].includes(view.print)) ||
            param(view.hash, 'tab') === 'surface' || /\b(?:animation|playback|movie|loop) $/i.test(text.slice(0, m.index))) continue;
      }
      const neg = !rule.noNeg && (rule.cat === 'jerk' || rule.cat === 'visual') && negated(text, m.index);
      if (neg) continue;
      if (tag === 'jets-fringe' && /\b(?:avoid|prevent|reduce|test for|check for|look for) (?:any )?$/i.test(text.slice(0, m.index))) continue;
      if (tag === 'generator-visibility' &&
          /\b(?:can|could|should|please (?:make|have)|i want|i would like|i made|make|let) (?:the )?$/i.test(text.slice(0, m.index))) continue;
      // "Click to jump directly to that pace" describes the intended action.
      // Skip only that verb. The next clause can still report a real jump.
      if (tag === 'jumps' && /^jump$/i.test(m[0]) &&
          /\b(?:(?:click|tap|press|select|use)(?:\s+(?:on\s+)?(?:(?:a|the|that)\s+)?(?:tick(?: mark)?|button|arrow(?: key)?|key|slider|label))?\s+to|(?:I|we|you) (?:can|could|want to))\s+$/i.test(text.slice(Math.max(0, m.index - 80), m.index)) &&
          /^(?:\s+(?:directly|right|straight|immediately|quickly))?\s+(?:to|back|between|ahead|forward)\b/i.test(text.slice(m.index + 4))) continue;
      // Spatial colour choices ask for a palette rule. A single flash or
      // a change in brightness when motion stops cannot answer that request.
      if (tag === 'colour' && /^same colou?r$/i.test(m[0]) &&
          /\b(?:adjacent|neighbou?ring|next to each other|side by side)\b/i.test(text) &&
          /\b(?:i (?:want|wish)|could|should|please|if possible)\b/i.test(text)) continue;
      if (/^clunk/i.test(m[0]) || tag === 'drift' || tag === 'disc-rim-gap') {
        const phrase = text.slice(0, m.index).split(/[.!?]/).pop() + text.slice(m.index).split(/[.!?]/)[0];
        const motion = /\b(?:scroll(?:ing|ed)?|rotat\w*|spin\w*|turning|drag\w*|swip\w*|wheel|pan(?:ning)?|motion|flick\w*|zoom\w*|pinch\w*|play(?:ing)?|animat\w*)\b/i;
        // A cut band and the border of a menu are different regions.
        if (tag === 'disc-rim-gap') {
          if (firstOf(CHART_RULES, text) !== 'disc' || !/\b(?:rim|edge|boundary|perimeter|circumference)\b/i.test(phrase)
              || /\b(?:cut|highlight\w*|menu|window|screen edge|edge of (?:the )?screen)\b/i.test(phrase)) continue;
          if (!(motion.test(phrase) || /\b(?:moves?|moving|coast\w*)\b/i.test(phrase))
              || /\b(?:at rest|stationary|motionless|not moving|without mov\w*)\b/i.test(phrase)) tag = 'still-rim-gap';
        }
        // A clunky change of picture quality has its own detector. A clunky
        // menu, without a motion complaint, is not evidence of dropped frames.
        if (tag === 'choppy' && (!motion.test(phrase) || /\btransition\w*/i.test(phrase))) continue;
        if (tag === 'drift' && !motion.test(phrase) && !/\btrackpad\b/i.test(phrase) &&
            !/\b(?:image|disc|picture|pattern|view|surface|camera|globe|tiles?|cursor|finger)\b/i.test(phrase)) continue;
      }
      // The new probes see these particular regions, not every jagged
      // edge, aliased image, or motion of text elsewhere in the UI.
      if (tag === 'aliasing' && !tags.has('disc-rim-gap') && !tags.has('still-rim-gap') &&
          /\b(?:cut|bands?|highlight(?:ed|ing)?)\b/i.test(text) &&
          /\b(?:bands?|rings?|highlight(?:ed|ing)?|yellow)\b/i.test(text)) tag = 'cut-band';
      if (tag === 'moire' && /\b(?:spin\w*|rotat\w*|turning|bowl|3d surface)\b/i.test(text)) tag = 'surface-alias';
      if ((tag === 'jumps' || tag === 'pops') &&
          /\b(?:names? of (?:the )?features?|feature (?:names?|labels?)|(?:cut|feature) (?:menu|view)[^.]{0,80}\blabels?)\b/i.test(text)) tag = 'label-jump';
      if (tag === 'faceting') {
        // "The handle is blocky" is about its shape. "The picture is
        // blocky" still asks the pixelation detector, as before.
        const shape = shapeSubject(text.slice(0, m.index))
          || /^ (?:handles?|shapes?|meshes|mesh|tubes?|caps?|cones?|surfaces?)\b/i.test(text.slice(rule.re.lastIndex));
        if (!shape && !/^blocky$/i.test(m[0])) continue;
        if (!shape) tag = 'pixelated';
      }
      at = m.index;
      break;
    }
    if (at < 0) continue;
    const had = tags.get(tag);
    if (!had) tags.set(tag, { cat: rule.cat, w: rule.w, at });
    else { had.w = Math.max(had.w, rule.w); had.at = Math.min(had.at, at); }
  }
  if (tags.has('ring-wrap')) {
    // "The visualization is broken" refers to this join. An explicit
    // blank or blur still asks for a separate reading.
    tags.delete('broken');
    if (!SEAM_WORDS.test(text.replace(/\bseam (?:at|where|across|in|on|along)\b/gi, ''))) tags.delete('artifacts');
  }
  const tabs = tabShiftAt(text);
  if (tabs >= 0) tags.set('tc-tab-jump', { cat: 'visual', w: 3, at: tabs });
  // In a speed complaint, "mouse" describes the input. It should not combine
  // with "swipe" to turn a slowdown into a request for a new control.
  if (tags.has('pointer') && (tags.has('slow') || tags.has('sluggish'))) tags.get('pointer').w = 0;
  for (const t of tags.values()) score[t.cat] += t.w;
  return { score, tags };
}

function topCategory(score) {
  let best = 'other', top = 0;
  for (const cat of ORDER) if (score[cat] > top) { best = cat; top = score[cat]; }
  return best;
}

// ---- what he was looking at: an orbifold signature as dictated, a print, a chart

const NUMWORD = { two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9' };
const UNIT_AFTER = /^\s*(?:%|percent\b|frames?\b|fps\b|hz\b|hertz\b|seconds?\b|secs?\b|minutes?\b|hours?\b|days?\b|times\b|skips?\b|pops?\b|degrees?\b|px\b|pixels?\b|ms\b|x\b|k\b|th\b|nd\b|rd\b|st\b)/i;
const QUANTITY_BEFORE = /\b(?:like|about|around|maybe|least|only|over|under|than|down to|up to|to like)\s*$/i;
const NOT_SIG_BEFORE = /\b(?:pixel|macos|ios|safari|chrome|chromium|version|windows|android|iphone|m|week|december|november|october|number|step|steps|at least)\s*$/i;

// Signature tokens: digits are cone points, ∗ a mirror, ∞ a cusp, × a cross-cap, • a puncture, o a handle, f a funnel
// (the telemetry's own letters), c a colour group's mark. Returns the first run of two or more symbols, or a lone run of
// handles/funnels ("O", "OOF"), written as the page writes it but with ∗ for the mirror ("four star two" → 4∗2).
export function sigHint(text) {
  if (typeof text !== 'string' || !text) return null;
  const s = text.replace(/\bo+(?=×)/g, m => m.toUpperCase()).replace(/(\d)star\b/gi, '$1 star').replace(/[∗*]/g, ' star ').replace(/∞/g, ' infinity ').replace(/×/g, ' X ').replace(/•/g, ' dot ')
    .replace(/(?<=[0-9A-Za-z])-(?=[0-9A-Za-z])/g, ' ');
  const toks = [];
  const re = /[A-Za-z]+[0-9]*[A-Za-z]*|[0-9]+(?:\.[0-9]+)?[A-Za-z]?|[,;:.!?()]/g;
  let m;
  while ((m = re.exec(s))) toks.push({ t: m[0], i: m.index, end: m.index + m[0].length });
  const syms = toks.map(() => null);
  const isSymTok = (k) => syms[k] !== null && syms[k] !== undefined;
  for (let k = 0; k < toks.length; k++) {
    const { t, i, end } = toks[k];
    const low = t.toLowerCase();
    const before = s.slice(Math.max(0, i - 24), i);
    if (/^[0-9]+$/.test(t)) {
      if (t.length > 6 || UNIT_AFTER.test(s.slice(end, end + 12)) || NOT_SIG_BEFORE.test(before)) continue;
      syms[k] = { v: t.split(''), digits: true, n: t.length, quantity: QUANTITY_BEFORE.test(before) };
    } else if (/^[0-9]+\.[0-9]+$/.test(t)) {
      syms[k] = { v: t.replace('.', '').split(''), digits: true, decimal: true, n: t.length };
    } else if (/^[0-9]+[XFC]$/.test(t)) {
      syms[k] = { v: [...t.slice(0, -1).split(''), { X: '×', F: 'f', C: 'c' }[t.slice(-1)]] };
    } else if (/^O+X+$/.test(t)) {
      syms[k] = { v: t.split('').map(s => s === 'O' ? 'o' : '×'), letters: true };
    } else if (/^[OF]{1,8}$/.test(t)) {
      syms[k] = { v: t.toLowerCase().split(''), letters: true };
    } else if (/^O[0-9]$/.test(t)) {
      syms[k] = { v: ['o', t[1]] };
    } else if (t === 'X') {
      syms[k] = { v: ['×'] };
    } else if (NUMWORD[low]) {
      syms[k] = { v: [NUMWORD[low]], word: true };
    } else if (low === 'tutu') {
      syms[k] = { v: ['2', '2'], word: true };
    } else if (low === 'star' || low === 'stars') {
      syms[k] = { v: ['∗'], star: true };
    } else if (low === 'infinity' || low === 'infinities') {
      syms[k] = { v: ['∞'] };
    }
  }
  // words that are symbols only next to other symbols
  for (let k = 0; k < toks.length; k++) {
    if (isSymTok(k)) continue;
    const low = toks[k].t.toLowerCase();
    const prev = syms[k - 1], next = syms[k + 1];
    if (low === 'start' && next?.digits) syms[k] = { v: ['∗'], star: true };
    else if (low === 'infinite' && next && next.v[0] === '∞') syms[k] = { v: ['∞'] };
    else if (low === 'x' && prev?.star) syms[k] = { v: ['×'] };
    else if (low === 'dot' && prev) syms[k] = { v: ['•'] };
    else if (low === 'to' && prev && (prev.digits || prev.word) && next && (next.v[0] === '∞' || next.v[0] === '×')) syms[k] = { v: ['2'] };
    else if (low === 'too' && prev?.star) syms[k] = { v: ['2'] };
    else if (/^(?:double|triple|quadruple)$/.test(low) && next?.letters && next.v.length === 1) {
      next.v = Array({ double: 2, triple: 3, quadruple: 4 }[low]).fill(next.v[0]);
    }
  }
  // a decimal ("Star 2.3 Infinity") counts only next to a star or a cusp; "the dot symmetry" is •
  for (let k = 0; k < toks.length; k++) {
    if (syms[k]?.decimal && !(syms[k - 1]?.star || syms[k + 1]?.star || syms[k + 1]?.v[0] === '∞')) syms[k] = null;
    if (!isSymTok(k) && toks[k].t.toLowerCase() === 'dot' && /^(?:symmetry|animation|orbifold|group)$/i.test(toks[k + 1]?.t || '') &&
        /^the$/i.test(toks[k - 1]?.t || '')) syms[k] = { v: ['•'] };
  }
  // runs of symbols; a comma may sit inside a run ("two, three, infinity")
  for (let k = 0; k < toks.length; k++) {
    if (!isSymTok(k)) continue;
    const run = [];
    let j = k;
    while (j < toks.length) {
      if (isSymTok(j)) { run.push(syms[j]); j++; continue; }
      if (toks[j].t === ',' && isSymTok(j + 1)) { j++; continue; }
      break;
    }
    k = j;
    const v = run.flatMap((x) => x.v);
    const str = v.join('');
    if (/[01]/.test(str)) continue;                                    // a cone point has order 2 or more: 120, 16, 2026
    if (run.length === 1 && run[0].quantity && run[0].digits && run[0].n <= 2) continue; // "down to about 40"
    const lettersOnly = run.every((x) => x.letters);
    if (v.length < 2 && !lettersOnly) continue;                         // a lone "two" or "star"
    if (run.every((x) => x.digits) && run.length === 1 && run[0].n < 2) continue;
    if (/^∗+$/.test(str) && v.length < 2) continue;
    return str;
  }
  return null;
}

// A print name can sound like a gesture. Remove just the name when
// looking for the action so "drawing on the Draw layer" keeps its verb.
const DRAW_PRINT = /\bdraw (?:layer|print|pattern|view|mode|visuali[sz]ation)\b/i;
const RING_SPIN = /\bring (?:is|was|keeps) (?:still |automatically )?(?:spinning|turning|rotating)\b/i;
// Commas and Ripples name drops and waves in the menu. Older links use
// commas and ripples for distinct prints. A literal address keeps its ID.
const PRINT_CODE = /\bprint=(drops|commas|waves|ripples)\b/;
const PRINT_RULES = [
  ['draw', DRAW_PRINT],
  ['jets', /\bjets?\b|\bjet's\b|\bjuts\b/i],
  ['chain', /\bvoronoi\b|\bchain ?mail\b|\bchain\b/i],
  ['weave', /\bweaves?\b/i],
  ['kagome', /\bkagome\b/i],
  ['pebbles', /\bpebbles?\b/i],
  ['ripples', /\bstill ripples\b/i],
  ['waves', /\bripples\b/i],
  ['geodesics', /\bgeodesics?\b/i],
  ['clocks', /\bclocks?\b/i],
  ['commas', /\b(?:old|legacy|original) commas?\b/i],
  ['drops', /\bcommas?\b/i],
  ['scrolls', /\bscrolls (?:view|pattern|print|visuali[sz]ation)\b|\b(?:the|under|in|on|using|with|\d{2,}) scrolls\b/i],
  ['pinwheels', /\bpinwheels?\b/i],
  ['rings', /\brings (?:view|pattern|print)\b|\bthe rings\b/i],
  ['fluid', /\bfluid (?:view|print|visuali[sz]ation)\b/i],
];
// chart ids as the telemetry has them; '3D' is the surface view (the telemetry's mode 'surface')
const CHART_RULES = [
  ['klein', /\bklein\b(?![- ]bottle\b)|\bclient (?:disc|disk|view|visuali[sz]\w*|model)\b/i],
  ['uhp', /\bhalf[- ]?plane\b|\bhalf blade\b|\buhp\b/i],
  ['stereo', /\bstereographic\b/i],
  ['lambert', /\blambert\b|\bequal[- ]area dis[ck]\b/i],
  ['peirce', /\bpeirce\b|\bpierce\b|\bquincuncial\b/i],
  ['riemann', /\briemann\b/i],
  ['ring', /\bconformal ring\b|\bring (?:view|chart)\b/i],
  ['logpolar', /\blog[- ]?polar\b/i],
  ['proj', /\bprojective\b/i],
  ['globe', /\b3d globe\b|\bglobe\b/i],
  ['3D', /\bsurface (?:view|visuali[sz]\w*|browser)\b|\b3d (?:shape|view|surface)\b|\bthree[- ]dimensional\b/i],
  ['disc', /\bpoincar[eé]\b|\bpoint(?:-| )?(?:disc|disk|array|curry)\b|\bdis[ck]\b/i],
  ['plane', /\bflat (?:plane|space|strip|view)\b|\beuclidean plane\b/i],
];
function firstOf(rules, text) {
  let best = null, at = Infinity;
  for (const [id, re] of rules) {
    const m = re.exec(text);
    if (m && m.index < at) { best = id; at = m.index; }
  }
  return best;
}

export function viewHintParts(text) {
  const sig = sigHint(text);
  let chart = firstOf(CHART_RULES, text);
  // Only a frieze has the ring chart. A ring in another picture can
  // be a mark, and the plural "Rings" names a print.
  if (!chart && (/\bthe ring\b/i.test(text) || RING_SPIN.test(text)) &&
      (sig ? SIGNATURE?.friezeOf(sig) : /\bfrieze\b/i.test(text) || RING_SPIN.test(text))) chart = 'ring';
  // Projective disc has a different telemetry key on the sphere.
  const print = PRINT_CODE.exec(text)?.[1] ?? firstOf(PRINT_RULES, text);
  return { sig, print, chart: chart === 'proj' && sphericalTriple(sig) ? 'projdisc' : chart };
}

// "Torus" and "Klein bottle" can name the topology of an ordinary
// Pattern. Only use those names as drawings in an explicit Surface context.
function drawingHint(text, parts) {
  if (parts.chart && parts.chart !== '3D') return '';
  const explicit = parts.chart === '3D' || /\b(?:drawing|representation|3d|surface pane)\b/i.test(text);
  const names = [
    ['boy', /\bboy(?:'s|s)? surface\b/i], ['roman', /\broman surface\b/i],
    ['strange', /\bthe strange surface\b/i], ['eight', /\bfigure[- ]eight hole\b/i],
    ...(explicit ? [['bottle', /\bklein[- ]bottle\b/i], ['double', /\bdouble[- ]torus\b/i],
      ['cylinder', /\bcylinder\b/i], ['torus', /(?<!double[- ])\btorus\b/i],
      ['figure', /\b(?:original|default|normal) figure\b/i]] : []),
  ].filter(([, re]) => re.test(text));
  return names.length === 1 ? names[0][0] : '';
}

function joinView(p) {
  const s = [p.sig, p.print, p.chart].filter(Boolean).join(' · ');
  return s || null;
}

// ---- which device he named

const DEVICE_RULES = [
  ['ipad', /\bi-?pads?\b/i],
  ['pixel10', /\bpixel\s*(?:10|ten)\b/i],
  ['pixel9', /\bpixel\s*(?:9|nine)\b/i],
  ['m5', /\bm-?5\b|\blaptop\b|\bmacbook\b|\btrack ?pad\b|\bexternal display\b|\bdual displays?\b/i],
  ['mini', /\b(?:mac |m4 )?mini\b|\bdesktop\b/i],
];
const DEVICE_GENERIC = [
  [['pixel10', 'pixel9'], /\bphones?\b|\bandroid\b|\bpixel\b/i], // the Pixel 10 is his main phone
  [['m5', 'mini'], /\bcomputer\b|\bmac\b|\bmacos\b/i],
];
// Only attach a model to a named iPad. A Mac mini or another device in
// the sentence can also be an M4.
function namedTablet(text) {
  const mentions = new Set();
  for (const m of text.matchAll(/\b(?:m[ -]?([14])\s+i-?pad|i-?pad(?:\s+pro)?\s+\(?m[ -]?([14])(?!\s+mini))\b/gi)) {
    mentions.add('M' + (m[1] || m[2]));
  }
  return mentions.size === 1 ? [...mentions][0] : null;
}
export function deviceHintsOf(text) {
  const named = [];
  for (const [key, re] of DEVICE_RULES) {
    const m = re.exec(text);
    if (m) named.push([m.index, key]);
  }
  named.sort((a, b) => a[0] - b[0]);
  const keys = named.map((x) => x[1]);
  const sure = keys.length > 0;
  // "my phone" allows both Pixels, but "Pixel ten" is the Pixel 10 alone: a family he named a member of adds nothing
  for (const [cands, re] of DEVICE_GENERIC) {
    if (cands.some((k) => keys.includes(k)) || !re.test(text)) continue;
    keys.push(...cands);
  }
  return { keys, sure };
}

// ---- what he was doing (to pick the episode among several)

// Rotations can be features of the orbifold. Remove only the geometric
// phrase from the gesture search, keeping any separate motion he described.
const FOLD_ROTATION = /\b(?:\d+|n|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ ‐‑-]*fold[ ‐‑-]+rotations?\b/gi;
const ROTATION_FEATURE = /\b(?:rotations? of order|rotation cent(?:er|re)s?|rotational symmetr(?:y|ies))\b/gi;
const ACT_RULES = [
  ['zoom', /\bzoom\w*|\bpinch\w*/i],
  ['play', /\bplay(?:ing|s|ed)?\b|\banimation\b|\bturned on (?:the )?spinning\b/i],
  ['draw', /\bdraw\w*|\bpaint\w*/i],
  ['twist', /\btwist\w*|\bslider\b/i],
  ['rotate', /\brotat\w*|\bspin\w*|\bturn(?:ing|s)?\b/i],
  ['scroll', /\bscroll\w*|\bdrag\w*|\bswip\w*|\bpan(?:ning)?\b|\bflick(?:s|ed|ing)?\b/i],
  ['unfold', /\bunfold\w*|\bzip it up\b|\btiling\b/i],
];
const ACT_MATCH = { zoom: /zoom|wheel|pinch/, play: /play/, draw: /paint/, twist: /slide/, rotate: /\bturn\b|drag/, scroll: /drag|wheel/, unfold: /unfold|zip/, cut: /\bcut\b/,
  pointer: /\b(?:turn|drag|wheel)\b/, drag: /\bdrag\b/, wheel: /\bwheel\b/ };

// Motion inside the picture can be slow while the camera moves freely.
// "Scrolling on Jets is slow" alone is still about the gesture.
function slowSimulation(t) {
  if (/\b(?:jet|fluid|flow|dye|simulation)\w*(?: simulation| motion| flow)? (?:itself )?(?:moves?|flows?|runs?|advances?|is moving|are moving|is flowing|are flowing) (?:way |too |very |really |quite )*slow(?:ly)?\b/i.test(t)) return true;
  if (/\b(?:fluid |jet )?simulation (?:itself )?(?:is|looks|feels) (?:too |very |really |quite )*slow\b/i.test(t)) return true;
  return /\b(?:jets?|fluid|simulation|dye)\b/i.test(t) &&
    /\b(?:slow|slowness|slowly)\b/i.test(t) &&
    /\b(?:scrolling|panning|dragging|the camera) (?:itself )?(?:is|feels|moves) (?:very |quite )?(?:fast|quickly|smooth|fine)\b/i.test(t);
}

// In a comparison the first view may be the one he liked. Keep a shared
// print, but don't give one surface the other's projection.
function qualityView(text, tags) {
  const whole = viewHintParts(text);
  const fault = tags.get('blurry') ?? tags.get('pixelated') ?? tags.get('low-quality');
  if (!fault || !/\b(?:sharp|sharper|crisp|clear|fine|good|better)\b/i.test(text)) return { viewParts: whole };
  let start = 0, end = text.length;
  for (const m of text.matchAll(/\b(?:but|whereas|while|however|compared (?:to|with))\b|[.!?](?=\s|$)/gi)) {
    if (m.index > fault.at) { end = m.index; break; }
    start = m.index + m[0].length;
  }
  if (!start && end === text.length) return { viewParts: whole };
  const side = viewHintParts(text.slice(start, end));
  const other = viewHintParts(text.slice(0, start) + ' ' + text.slice(end));
  const comparison = ['sig', 'print', 'chart'].some(k => side[k] && other[k] && side[k] !== other[k]);
  return { comparison, viewParts: { sig: side.sig ?? whole.sig, print: side.print ?? whole.print,
    chart: side.sig && other.sig && other.sig !== side.sig ? side.chart : side.chart ?? whole.chart } };
}

// classify(text) -> {category, symptoms, deviceHint, viewHint} (CONTRACT.md), plus deviceHints (every device his words
// allow, the likeliest first: "my phone" allows both Pixels), deviceSure (he named one device), actHint (what he was
// doing: zoom, play, draw, twist, rotate, scroll, unfold), viewParts ({sig, print, chart} of viewHint) and
// meterMissedClaim (his words say the meter missed what he saw, all of it or some: symptom 'missed-by-meter' or
// 'meter-missed-some').
export function classify(text, linkedView) {
  const t = typeof text === 'string' ? unComma(text.replace(/[’‘]/g, "'")
    .replace(/\b(?:the )?skip\s*[—–-]\s*(?=(?:the )?(?:scrolling|panning|dragging)\b)/gi, '')) : '';
  const { score, tags } = scoreText(t, linkedView);
  let category = topCategory(score);
  const extra = [];
  const discrepancy = tags.has('tc-discrepancy');
  const fringe = tags.has('jets-fringe');
  const simulation = !fringe && !discrepancy && slowSimulation(t);
  if (simulation) {
    extra.push(['simulation-speed', t.search(/\b(?:slow|slowly|slowness)\b/i)]);
    // The general "too slowly" speed tag alone used to move a report
    // about the fluid into features, dropping the episode and its motion.
    if (category === 'other' || (category === 'feature' && tags.get('speed')?.w === score.feature)) category = 'jerk';
  }
  for (const [tag, re] of QUALIFIERS) if (re.test(t)) extra.push([tag, t.search(re)]);

  const falseAlarm = FALSE_ALARM.test(t);
  const overcount = !falseAlarm && overcountOf(t);
  if (overcount) extra.push(['meter-overcount', t.search(METER)]);
  const request = countRequest(t);
  const missedIndex = falseAlarm ? -1 : missedAt(t, request);
  const missed = missedIndex >= 0;
  // An accompanying request about defaults can otherwise win on points
  // and hide a report that the speed measurement is missing.
  if (simulation && missed) category = 'jerk';
  const agrees = !falseAlarm && !overcount && !missed && AGREES.test(t);
  if (falseAlarm) extra.push(['meter-false-alarm', t.search(FALSE_ALARM)]);
  if (missed) extra.push([MISSED_SOME.test(t) ? 'meter-missed-some' : 'missed-by-meter', missedIndex]);
  if (agrees) extra.push(['meter-agrees', t.search(AGREES)]);
  // the meter missed something ("the bar does not report it"), and what it missed decides the category
  if (missed && category === 'other') {
    if (/\bskip|\bjerk|\bstutter|\bjitter/i.test(t)) category = 'jerk';
    else if (/\bquality\b|\bsharp|\bpops?\b|\bblur|\bghost/i.test(t)) category = 'visual';
  }

  // the meter's own looks (hide it, pad it) is a UI request
  if (METER.test(t) && METER_UI.test(t) && !missed) {
    category = 'ui';
    extra.push(['meter-ui', t.search(METER)]);
  }
  // the meter counting skips he says he does not see: about the meter, not about jerk he saw
  if (falseAlarm && category === 'jerk' && !['stutter', 'jitter', 'choppy', 'sluggish', 'jerk'].some((k) => tags.has(k))) category = 'other';

  // A request to change the controls or display the error must keep the observed fault.
  const tabs = tags.has('tc-tab-jump');
  if (discrepancy || tabs || fringe || tags.has('release-turn') || tags.has('ring-wrap') || tags.has('unfold-seams') || tags.has('riemann-pole')) category = 'visual';
  // a retraction ("never mind, that was the old version") or praise with no complaint left
  const complaint = (sc) => Math.max(sc.jerk, sc.visual, sc.math, sc.ui);
  RETRACT.lastIndex = 0;
  let lastRetract = -1, rm;
  while ((rm = RETRACT.exec(t))) lastRetract = rm.index + rm[0].length;
  if (lastRetract >= 0) {
    extra.push(['retracted', lastRetract]);
    if (complaint(scoreText(t.slice(lastRetract)).score) < 2) category = 'other';
  }
  const praise = [...t.matchAll(new RegExp(PRAISE.source, 'gi'))]
    .find((m) => !PRAISE_NEG.test(t.slice(Math.max(0, m.index - 40), m.index)));
  if (praise) {
    extra.push(['praise', praise.index]);
    // praise with at most one weak word of complaint or wish left ("smooth at 60 Hz, nice")
    if (category !== 'other' && complaint(score) < 2 && score.feature < 2 && !missed) category = 'other';
  }
  // a request for a test to be built names faults as what to look for, not as what he saw: with the sentences that ask
  // to test, check or look for something taken out, nothing of a complaint may be left, and the note is a wish
  if ((category === 'jerk' || category === 'visual') && !missed && TEST_FRAME.test(t)) {
    const rest = [...t.matchAll(/[^.!?]+(?:[.!?]+|$)/g)].map((m) => m[0]).filter((s) => !TEST_SENT.test(s)).join(' ');
    if (complaint(scoreText(rest).score) < 2) {
      category = 'feature';
      extra.push(['asks-for-a-test', t.search(TEST_FRAME)]);
    }
  }

  const symptoms = [...[...tags.entries()].map(([tag, v]) => [tag, v.at]), ...extra]
    .sort((a, b) => a[1] - b[1]).map(([tag]) => tag).filter((x, i, a) => a.indexOf(x) === i);
  const dev = deviceHintsOf(t);
  const { viewParts, comparison } = qualityView(t, tags);
  if (tags.has('riemann-pole')) {
    // Clocks is frequently the working reference at the start of a
    // comparison. Prefer the named print on the failing side.
    const spoken = t.replace(/\bjetforce\b/gi, 'Jets');
    const side = spoken.match(/\b(?:but (?:under )?(?:the )?|holes? (?:for|on|under|in) (?:the )?)(\w+)/i);
    viewParts.print = firstOf(PRINT_RULES, side?.[1] ?? '') ?? firstOf(PRINT_RULES, spoken);
    viewParts.chart = 'riemann';
  }
  // A linked Jets view can name the exact scale. Ignore digits from
  // unrelated links and leave ordinary note parsing alone.
  const address = fringe && t.match(/#k=[^\s)\]]+/)?.[0]?.replace(/[.,]+$/, '');
  const fringeZoom = address && param(address, 'print') === 'jets' && Number(param(address, 'z'));
  const surfaceView = drawingHint(t, viewParts);
  const release = tags.has('release-turn') && releaseHint(t);
  const panSource = tabs || release ? null : panHint(t, tags.get('drift')?.at);
  const clip = tags.has('clipped') && clipHint(t, viewParts);
  const handles = tags.has('faceting') && /\b(one|two|three|four|five|six|seven|eight|nine|\d+)[- ]handle(?:s|d)?\b/i.exec(t);
  const handleCount = handles && Number(({ one: '1', ...NUMWORD })[handles[1].toLowerCase()] ?? handles[1]);
  let actionText = tags.has('generator-visibility') ? t.replace(/\bturn(?:s|ed)? off\b/gi, '') : t;
  actionText = actionText.replace(FOLD_ROTATION, ' ').replace(ROTATION_FEATURE, ' ');
  // A change of shade is not a camera rotation. Keep any real gesture
  // elsewhere in the report, including an actual turn.
  if (tags.has('jets-background')) actionText = actionText.replace(/\bturn (?=(?:exactly |fully |completely |truly |pure )*black\b)/gi, '');
  if (viewParts.print === 'draw') actionText = actionText.replace(new RegExp(DRAW_PRINT, 'gi'), '');
  if (viewParts.print === 'scrolls') actionText = actionText.replace(/\bscrolls\b/gi, '');
  // "The ring is spinning" describes the motion he sees. Prefer any
  // gesture he names, otherwise look for a recording of Play.
  const ringSpin = viewParts.chart === 'ring' && RING_SPIN.test(t) && !/\b(?:manually|by hand|with (?:my |a )?finger)\b/i.test(t);
  if (ringSpin) actionText = actionText.replace(RING_SPIN, '');
  let actHint = panSource ? 'scroll' : firstOf(ACT_RULES, actionText) ?? (symptoms.includes('cut-band') ? 'cut' : null);
  // In this report Unfold identifies the visible canvas. The gesture
  // that opened it can precede the affected picture by several visits.
  if (tags.has('unfold-seams') && actHint === 'unfold') actHint = null;
  const ringPlay = ringSpin && !actHint;
  if (ringPlay) actHint = 'play';
  // A named drag or wheel identifies the gesture even when the complaint
  // is about a pop. Plain scrolling and comparisons can include both.
  if (!panSource && (!actHint || actHint === 'scroll') &&
      (tags.has('pops') || tags.has('jumps') || tags.has('figure-loss') || tags.has('jets-background') || tags.has('disc-rim-gap'))) {
    const drag = /\bdrag(?:ging|ged|s)?\b/i.test(actionText);
    const wheel = /\bwheel\b/i.test(actionText);
    if (drag !== wheel) actHint = drag ? 'drag' : 'wheel';
  }
  // Moving the picture with a mouse does not tell us which gesture it was.
  // Require a recording of actual movement on the named view. An episode
  // carrying a drag flag alone cannot establish physical pointer type.
  if (category === 'jerk' && !panSource && tags.has('pointer') && (!actHint || actHint === 'scroll') &&
      /\b(?:mov(?:e|ing)|drag\w*|swip\w*|flick\w*|scroll\w*|wheel|pan(?:ning)?)\b/i.test(t)) {
    actHint = /\bdrag\w*/i.test(t) ? 'drag' : /\bwheel\b/i.test(t) ? 'wheel' : 'pointer';
  }
  return {
    category, symptoms, deviceHint: dev.keys[0] ?? null, viewHint: joinView(viewParts),
    deviceHints: dev.keys, deviceSure: dev.sure, viewParts, meterMissedClaim: missed,
    ...(missed && request && { countAsMeter: request.meter }),
    ...(comparison && { qualityComparison: true }),
    ...(Number.isFinite(fringeZoom) && fringeZoom > 0 && { fringeZoom }),
    ...(overcount && { overcount }),
    ...(surfaceView && { surfaceView }),
    actHint: tabs ? 'tc-tab' : release ? 'scroll' : actHint,
    ...(release && { release }),
    ...(ringPlay && { ringPlay }),
    ...(tags.has('unfold-seams') && /\b(?:just |fully |have |had |I )unfolded\b/i.test(t) && { unfoldedResult: true }),
    ...(panSource && { panSource }),
    ...(clip && { clip }),
    ...(handleCount && { handleCount }),
    ...(tags.has('artifacts') && !SEAM_WORDS.test(t) && { genericArtifact: true }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Joining notes to the telemetry

const STRONG_JERK = new Set(['skips', 'jerk', 'stutter', 'jitter', 'choppy', 'low-fps', 'sluggish', 'slow', 'hitch', 'pause']);

function anomKinds(e) {
  const a = e?.anom;
  if (!Array.isArray(a)) return [];
  return a.map((x) => (typeof x === 'string' ? x : x?.kind || x?.type || '')).filter(Boolean);
}
const countedOf = (e) => Number(e.counted ?? e.skips ?? 0) || 0;
const framesOf = (e) => Number(e?.frames) || 0;
const sumOf = (eps, f) => eps.reduce((s, e) => s + f(e), 0);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const hhmm = (ms, config) => pacific(ms, config).slice(11);
const pct = (share) => `${Math.round(100 * share)}%`;
const fmtFrames = (n) => Math.round(n).toLocaleString('en-US');
const round1 = (x) => Math.round(x * 10) / 10;
const quantile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null);

// Typed quotes can name the exact camera in a link. Read the prose for the
// symptom and gesture, keeping the address out of the dictation tokenizer.
export function classifyReport(n, { joined = true } = {}) {
  if (n.source !== 'typed') return classify(n.text);
  let view;
  const text = replaceRequestedView(n.text, (v, label) => {
    view = v;
    return [label, v.print].filter(Boolean).join(' ');
  });
  const c = classify(text, view);
  if (['jerk', 'visual'].includes(n.reportKind)) c.category = n.reportKind;
  if (view) {
    c.requestedView = view;
    c.viewParts = { sig: view.sig, print: view.print ?? c.viewParts.print, chart: view.chart };
    const zoom = Number(param(view.hash, 'z'));
    if (c.symptoms.includes('jets-fringe') && zoom > 0) c.fringeZoom = zoom;
    const surface = param(view.hash, 'tab') === 'surface';
    if (surface) {
      c.viewParts.chart = '3D';
      const drawing = param(view.hash, 'sv');
      if (drawing) c.surfaceView = drawing;
    }
    // Replaying a joined report must preserve the camera-verified wheel
    // exception. A fresh join always checks the actual wheel routes again.
    if (joined && c.actHint === 'rotate' && c.symptoms.includes('jets-background') &&
        n.pin && n.pin.id === n.episodeId && n.pin.build === n.build && n.hints?.act === 'wheel' &&
        view.chart === 'disc' && view.print === 'jets' && param(view.hash, 'v') &&
        param(view.hash, 'v') === param(n.url, 'v')) c.actHint = 'wheel';
  }
  // The donut names a drawing. The word torus alone can also name the
  // underlying flat surface. Never guess which print or device was open.
  if ((!c.viewParts.chart || c.viewParts.chart === '3D') && !c.surfaceView &&
      /\b(?:the|a) (?:donut|doughnut)\b/i.test(text)) {
    c.surfaceView = 'torus';
    c.viewParts.chart = '3D';
  }
  // A comparison across the picture names uneven sharpness even if the
  // quote never says "blurry". It supplies no absolute grade.
  if (c.category === 'visual' && !c.symptoms.includes('blurry') &&
      /\b(?:top|bottom|left|right|cent(?:er|re)|middle|rim|edge)\b[^.!?]{0,36}\b(?:sharper|softer|fuzzier|blurrier) than\b[^.!?]{0,24}\b(?:top|bottom|left|right|cent(?:er|re)|middle|rim|edge)\b/i.test(text))
    c.symptoms.push('blurry');
  c.viewHint = joinView(c.viewParts);
  return c;
}

// A cited episode and build are necessary but cannot undo a contradictory
// link. Explicit view settings are stronger than a rounded telemetry zoom.
function matchesRequestedView(e, view) {
  const host = view.url.startsWith('https://spacesheep.dev/') ? 'spacesheep' : 'github-pages';
  if (e.host !== host || e.sig !== view.sig || (view.print && e.print !== view.print)) return false;
  for (const [key, value] of new URLSearchParams(view.hash.slice(1))) {
    if (key === 'k' || key === 'print') continue;
    if (key === 'chart' ? e.chart !== value : key === 'z' ? fringeScale(e) !== Number(value) : param(e.url, key) !== value) return false;
  }
  return true;
}

function viewOf(e) {
  if (e.view) return e.view;
  return [e.sig, e.print, e.chart].filter(Boolean).join(' · ') || null;
}
const sigKey = (s) => String(s || '').replace(/[∗*]/g, '*').toLowerCase();

function devIdentity(e) {
  return e.devKey && e.devKey !== 'other' ? e.devKey : `other:${e.devId || e.dev || '?'}`;
}

function devName(identity, e, config) {
  const d = prep(config).byKey.get(identity);
  if (d) return `the ${d.short || d.label || identity}`;
  const label = String(e?.dev || 'an unknown device').split(' · ').slice(0, 2).join(' · ');
  return label;
}

// ---- who was there: telemetry's `attended`

// An episode he was there for: telemetry's flag (lib/telemetry.mjs annotateAttended: a hand action in the same page
// session within the 5 minutes before it ended, on a page in front of him; DESIGN-v2 §8) on a page that drew. Only
// these pick the note's device and speak for what he saw; a window left playing or one nobody looked at does not.
// (Stage one ranked by its own test, inactive(), which set unfocused episodes back while the score counted them.)
const active = (e) => e?.attended === true && framesOf(e) > 0;

// The episodes with `attended` set: as given when every episode has it, else annotated by lib/telemetry.mjs on copies
// (its annotateAttended sets the flag in place). Annotate with the 5 minutes before the day too, as telemetry.mjs says.
function withAttended(episodes, config) {
  const eps = (episodes || []).filter((e) => e && typeof e === 'object' && telemetry.isUserEpisode(e));
  if (eps.every((e) => typeof e.attended === 'boolean')) return eps;
  return telemetry.annotateAttended(eps.map((e) => ({ ...e })), config);
}

// The episodes of one device, sorted, with a query for those whose span overlaps [a, b].
function episodeIndex(list, config) {
  const ts = list.map((e) => e.ts);
  const { maxSpan } = prep(config);
  const reach = Number.isFinite(maxSpan) ? maxSpan : list.reduce((m, e) => Math.max(m, Number(e.dur) || 0), 0);
  return (a, b) => {
    let lo = 0, hi = ts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ts[mid] < a) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let i = lo; i < ts.length && ts[i] <= b + reach; i++) if (overlaps(list[i], a, b, config)) out.push(list[i]);
    return out;
  };
}

// ---- jerk: lib/baselines.mjs's caughtJerk, or the same rule here while that file is not there

// Motions as lib/baselines.mjs names them, from the episode's main action (used only without that file).
const MOTION_OF_ACT = {
  drag: 'drag', turn: 'drag', centre: 'drag', wheel: 'wheel', zoom: 'wheel', 'zoom-pinch': 'pinch', play: 'play',
  'play-gen': 'play', ambient: 'ambient', 'print-menu': 'switch', catalog: 'switch', tab: 'switch', view: 'switch',
  fullscreen: 'switch', info: 'switch', 'views-note': 'switch', 'surface-turn': 'surface', 'surface-drag': 'surface',
  paint: 'paint', slide: 'slider', visc: 'slider', multiscale: 'slider', unfold: 'unfold', zip: 'unfold',
  decompose: 'unfold', 'book-step': 'unfold', 'idle-sleep': 'lifecycle', 'idle-wake': 'lifecycle',
  'tab-return': 'lifecycle', 'tab-return-reload': 'lifecycle', load: 'lifecycle',
};
const motionOf = (e) => (BASELINES?.motionOf ? BASELINES.motionOf(e) : (MOTION_OF_ACT[e?.act] ?? (e?.act ? 'switch' : 'ambient')));

// {<devKey>: {<motion>: {p50, p75, n}}}: the usual counted skips per 1000 frames of an attended episode of 100 frames
// or more, as lib/baselines.mjs's computeBaselines (used only without that file).
function ruleBaselines(episodes) {
  const rates = new Map();
  for (const e of episodes) {
    if (!active(e) || framesOf(e) < 100 || !e.devKey) continue;
    const k = `${e.devKey}\u0000${motionOf(e)}`;
    if (!rates.has(k)) rates.set(k, []);
    rates.get(k).push((1000 * countedOf(e)) / framesOf(e));
  }
  const out = {};
  for (const [k, v] of rates) {
    const [dev, motion] = k.split('\u0000');
    v.sort((x, y) => x - y);
    (out[dev] ??= {})[motion] = { p50: round1(quantile(v, 0.5)), p75: round1(quantile(v, 0.75)), n: v.length };
  }
  return out;
}

// The jerk baselines of these episodes (seven days of them, ideally): lib/baselines.mjs's computeBaselines.
export function jerkBaselines(episodes = [], config) {
  const eps = withAttended(episodes, config);
  return BASELINES?.computeBaselines ? BASELINES.computeBaselines(eps, config) : ruleBaselines(eps);
}

const JERK_ANOM = /cadence|stall|hitch|^tab-return/;
// DESIGN-v2 §8, the signature of lib/baselines.mjs's caughtJerk, for when that file is not there. caught: a jerk-type
// anomaly (a cadence jerk, a cold-start hitch, a view-switch stall, a tab return), or an episode with at least 3 counted
// skips in at least 60 frames at a rate of at least max(10, the device's 75th-percentile episode rate for that kind of
// motion); partly: counted skips under that bar (the counter ticked at the device's usual rate); no: neither.
export function ruleCaughtJerk(episodes = [], devKey, baselines = {}) {
  const eps = (episodes || []).filter(Boolean);
  const named = (e) => viewOf(e) || 'a view with no name';
  const an = eps.find((e) => anomKinds(e).some((k) => JERK_ANOM.test(k)));
  if (an) return { caught: 'yes', why: `a ${anomKinds(an).find((k) => JERK_ANOM.test(k))} in ${named(an)}` };
  const judged = eps.map((e) => {
    const motion = motionOf(e);
    const p75 = Number(baselines?.[devKey]?.[motion]?.p75);
    return { e, motion, bar: Math.max(10, Number.isFinite(p75) ? p75 : 0), r: framesOf(e) > 0 ? (1000 * countedOf(e)) / framesOf(e) : 0 };
  });
  const over = judged.filter((x) => countedOf(x.e) >= 3 && framesOf(x.e) >= 60 && x.r >= x.bar).sort((x, y) => y.r - x.r);
  if (over.length) {
    const { e, motion, bar, r } = over[0];
    return { caught: 'yes', why: `${plural(countedOf(e), 'skip')} in ${plural(framesOf(e), 'frame')} of ${motion} (${round1(r)} per 1000) in ${named(e)}, over the usual ${round1(bar)}` };
  }
  const counted = sumOf(eps, countedOf), frames = sumOf(eps, framesOf);
  if (counted > 0) {
    const top = judged.filter((x) => countedOf(x.e) > 0).sort((x, y) => countedOf(y.e) - countedOf(x.e))[0];
    return { caught: 'partly', why: `${plural(counted, 'skip')} in ${plural(frames, 'frame')} (${round1((1000 * counted) / frames)} per 1000), not over the usual ${round1(top.bar)} for ${top.motion}` };
  }
  return { caught: 'no', why: `0 skips in ${plural(frames, 'frame')} and no jerk anomaly` };
}

// ---- ghosts: the page's own ghost meter, episode by episode (DESIGN-v3 §7)

// The ghost frames the top line had counted when the episode flushed: markFace's "N ghosts" ("60 fps · 60 Hz · 4 skips
// · 12 pops · sharp · 178 ghosts · HQ"), as slim keeps it (`faceGhosts`, or the face itself as `face`) or as a store row
// has it (`markFace`). The part shows only above 0, so a face without it reads 0; no face at all is unknown (null).
export function faceGhostCount(e) {
  if (typeof e?.faceGhosts === 'number' && Number.isFinite(e.faceGhosts)) return Math.max(0, e.faceGhosts);
  const face = e?.face ?? e?.markFace;
  if (typeof face !== 'string' || !face.trim()) return null;
  const m = /(\d[\d,]*)\s+ghosts?\b/i.exec(face);
  return m ? Number(m[1].replace(/,/g, '')) : 0;
}

// The meter counts from its last reset (a chart switch, a centre, a surface load, a print switch, a click on the top
// line, sync.reset(): src/page.js, src/page-meter.js), so an episode's own ghost frames are its count less the count of
// the episode before it in the same page session; any drop is a restart and counts as it reads (90 then 10 gives 10).
// Only apply differencing to legacy rows. Explicit rows still advance the
// display baseline for the next legacy row. A skipped or incomplete reading
// cannot support a rate, even when the face happens to read zero.
export function withGhosts(episodes = []) {
  const eps = (episodes || []).filter((e) => e && typeof e === 'object');
  const explicit = e => 'ghostFrames' in e || 'ghostSamples' in e || e.ghostLostDetail === true;
  const incomplete = e => e.ghostSamples === 0 || e.ghostLostDetail === true;
  if (eps.every(e => 'ghostFrames' in e && !incomplete(e))) return eps;
  const out = eps.map(e => ({ ...e, ghostFrames: incomplete(e) ? null : e.ghostFrames ?? null }));
  const bySess = new Map();
  for (const [index, e] of out.entries()) {
    const s = e.sess ?? e.sessionId ?? e.session ?? null;
    const n = faceGhostCount(e);
    if (s == null || s === '' || !Number.isFinite(e.ts)) continue;
    if (!bySess.has(s)) bySess.set(s, []);
    bySess.get(s).push([e, n, explicit(eps[index])]);
  }
  for (const list of bySess.values()) {
    list.sort((a, b) => a[0].ts - b[0].ts);
    let prev = null;
    for (const [e, n, direct] of list) {
      if (n == null) {
        if (direct && prev != null && e.ghostFrames != null) prev += e.ghostFrames;
        continue;
      }
      if (!direct) e.ghostFrames = prev == null || n < prev ? n : n - prev;
      prev = n;
    }
  }
  return out;
}

// An episode gives no ghost rate under this many frames.
export const MIN_GHOST_FRAMES = 60;
// Ghost frames per 1000 frames of the episode (the telemetry keeps no count of moving frames), or null: no count, or
// fewer than MIN_GHOST_FRAMES frames. A count above the episode's frames (a session that began before the day) is
// taken as every frame.
export function ghostPer1k(e) {
  const g = e?.ghostFrames, f = Number(e?.frames) || 0;
  if (typeof g !== 'number' || !Number.isFinite(g) || f < MIN_GHOST_FRAMES || e.ghostSamples === 0 || e.ghostLostDetail) return null;
  return Math.round((10000 * Math.min(g, f)) / f) / 10;
}

const GHOST_RANK = { none: 0, mild: 1, moderate: 2, severe: 3 };
export const ghostWorse = (a, b) => ((GHOST_RANK[b] ?? -1) > (GHOST_RANK[a] ?? -1) ? b : a);
const MODERATE_OR_WORSE = /^(?:moderate|severe)$/;
// Older recordings have a grade without a sample count. An explicit zero
// or lost detail makes the grade unusable, even if the stored value is 'none'.
const hasGhostGrade = e => e.ghostSamples !== 0 && !e.ghostLostDetail &&
  typeof e.ghostGrade === 'string' && Object.hasOwn(GHOST_RANK, e.ghostGrade);

// His use of the page, ghosts by device and by view × device (DESIGN-v3 §7: the ghosts column beside skips, and every
// cell of views × devices): over the episodes he was there for (telemetry's attended) on his devices, of one page when
// `pageKey` is given (lib/pages.mjs: Orbiflow's key), ghost frames per 1000 frames over the frames whose top line was
// read, and the worst ghost grade. Fewer than MIN_GHOST_FRAMES read frames: no rate. Give it seven days of slim
// episodes. -> {devices: {<key>: G}, views: {<view>: {<key>: G}}}, G = {episodes, frames, read, ghostFrames, per1k,
// grade, gradedShare}, `gradedShare` the share of usable grades that were moderate or worse.
export function ghostSummary(slimEpisodes = [], config, { pageKey = null } = {}) {
  const eps = withGhosts(withAttended(slimEpisodes, config));
  const blank = () => ({ episodes: 0, frames: 0, read: 0, ghostFrames: 0, per1k: null, grade: null, graded: 0, worse: 0, gradedShare: null });
  const add = (o, e) => {
    const f = framesOf(e);
    o.episodes++;
    o.frames += f;
    if (typeof e.ghostFrames === 'number') { o.read += f; o.ghostFrames += Math.min(e.ghostFrames, f); }
    if (hasGhostGrade(e)) {
      o.graded++;
      o.grade = o.grade ? ghostWorse(o.grade, e.ghostGrade) : e.ghostGrade;
      if (MODERATE_OR_WORSE.test(e.ghostGrade)) o.worse++;
    }
  };
  const devices = {}, views = {};
  for (const e of eps) {
    if (!active(e) || !isHis(e, config) || !e.devKey || e.devKey === 'other') continue;
    if (pageKey && e.pageKey && e.pageKey !== pageKey) continue;
    // The episodes the skip score leaves out whole (another app, a local copy, the page asleep) are left out here
    // too, so the ghosts column and the skips beside it count over the same frames.
    if (telemetry.countedSkips(e, config).whole) continue;
    add(devices[e.devKey] ??= blank(), e);
    const v = viewOf(e);
    if (v) add((views[v] ??= {})[e.devKey] ??= blank(), e);
  }
  const finish = (o) => {
    o.per1k = o.read >= MIN_GHOST_FRAMES ? Math.round((10000 * o.ghostFrames) / o.read) / 10 : null;
    o.gradedShare = o.graded ? Math.round((1000 * o.worse) / o.graded) / 1000 : null;
    delete o.graded;
    delete o.worse;
    return o;
  };
  for (const o of Object.values(devices)) finish(o);
  for (const row of Object.values(views)) for (const o of Object.values(row)) finish(o);
  return { devices, views };
}

// ---- visual: the page's detectors by family, and how often each fires anyway

// The families of findings/visual-quality.md §4 (its baseline.py), with the kinds the telemetry of 6–11 Dec 2026 holds.
// A family's firings in an episode: its pop events (popKinds counts them), plus one for each of its anomaly kinds the
// episode has (a slim episode keeps which kinds fired, not how often); for the ghost family (`rate`), also the episode's
// ghost frames per 1000 frames (ghostPer1k, DESIGN-v3 §7). `pops` is every pop event the top bar counts; `any` is every
// family. No family counts a grade any more: a ghost grade of moderate or worse sits in most windows of four devices of
// five (77 % on the M5), so it made most ghost notes read caught by chance; it stays only as rareGhostGrade below.
const SWITCH_POPS = ['visual-jump', 'tier-change', 'child-drop', 'child-init', 'child-exit', 'child-blend', 'dye-res', 'render-res', 'drs-snap', 'res-snap', 'bloom-levels', 'zoom-quality-pop',
  'lod-switch', 'render-path-switch', 'quality-switch', 'octave', 'zoom-blur-pop', 'zoom-sharpen-pop', 'sharpness-pop', 'uhp-top-pop', 'uhp-bottom-pop'];
// The layout audit does not report a second time when the walk itself
// already recorded a missing copy (clocks-view.js and figure-pop.js).
const FIGURE_POPS = ['local-figure-pop', 'clocks-copies', 'scrolls-copies'];
const STOP_POPS = ['thickness-pop', 'rim-intensity-pop', 'chroma-pop', 'luma-pop', 'structure-pop'];
const family = (noun, anom, pops = [], rate = false) => ({ noun, anom, pops, rate });
export const VISUAL_FAMILIES = {
  blur: family('blur detector', ['center-pixelated', 'uhp-top-blur']),
  faceting: family('surface faceting detector', ['surface-faceting']),
  cutBand: family('cut band edge detector', ['cut-band-jagged']),
  rimGap: family('moving disc rim gap detector', ['disc-rim-gap']),
  surfaceAlias: family('surface aliasing detector', ['surface-alias-risk']),
  labelJump: family('feature label jump detector', ['feature-label-jump'], ['feature-label-jump']),
  ghost: family('ghosting detector', ['severe-ghosting', 'moderate-ghosting', 'generator-ghosting'], [], true),
  switch: family('quality-switch pop', ['drs-thrash', 'zoom-quality-pop'], SWITCH_POPS),
  figure: family('local figure pop', ['local-figure-pop'], FIGURE_POPS),
  clip: family('viewport clipping detector', ['viewport-clip'], ['viewport-clip']),
  stop: family('stop or start pop', [], STOP_POPS),
  flicker: family('flicker detector', ['drs-flicker'], ['flicker-pop']),
  blank: family('blank-picture detector', ['blank-screen', 'content-vanished', 'partial-blank', 'white-swath'], ['blank-pop', 'partial-blank-pop']),
  seam: family('seam or stray-ink detector', ['center-seam', 'border-stray-ink']),
};
VISUAL_FAMILIES.pops = family('pop', ['local-figure-pop', 'viewport-clip', 'feature-label-jump', 'zoom-quality-pop'], [...SWITCH_POPS, ...STOP_POPS,
  'flicker-pop', 'blank-pop', 'partial-blank-pop', 'wheel-jerk-pop', 'cadence-jerk-pop', ...FIGURE_POPS, 'viewport-clip', 'feature-label-jump']);
VISUAL_FAMILIES.any = family('visual detector',
  [...new Set(Object.values(VISUAL_FAMILIES).flatMap((f) => f.anom))], [...new Set(Object.values(VISUAL_FAMILIES).flatMap((f) => f.pops))], true);
// The ghost rate as a family's firings: rounded to a tenth, 0 without one.
const rateFirings = (e) => ghostPer1k(e) ?? 0;

// Broader moiré, aliasing and halo reports still have no general-purpose detector.
const SYMPTOM_FAMILY = {
  'cut-band': 'cutBand', 'surface-alias': 'surfaceAlias', 'label-jump': 'labelJump',
  'disc-rim-gap': 'rimGap', 'still-rim-gap': null,
  faceting: 'faceting', blurry: 'blur', pixelated: 'blur', 'low-quality': 'blur', ghosting: 'ghost', 'motion-blur': 'ghost',
  'quality-switch': 'switch', pops: 'pops', jumps: 'pops', flicker: 'flicker', blank: 'blank', broken: 'blank',
  'figure-loss': 'figure', clipped: 'clip', artifacts: 'seam', aliasing: null, moire: null, halo: null, drift: null,
};
const UNWATCHED = {
  'still-rim-gap': 'a disc rim gap outside motion', aliasing: 'jagged or angular edges',
  moire: 'moiré', halo: 'halos', drift: 'directional drift',
};
// Weak words ask only when he named nothing more specific; a jerk note asks for no visual family on them.
const WEAK_FAMILY = { colour: 'stop', edges: 'seam', 'looks-bad': 'any', scale: 'any' };

function visualFamiliesOf(symptoms, visualNote) {
  const specific = symptoms.filter((s) => s in SYMPTOM_FAMILY);
  let fams = [...new Set(specific.map((s) => SYMPTOM_FAMILY[s]).filter(Boolean))];
  // A single motif can vanish without the rest of the picture going blank.
  if (fams.includes('figure')) fams = fams.filter(f => f !== 'blank');
  // "Artifacts, or moiré" names one issue, not also a separate seam.
  if (fams.includes('surfaceAlias')) fams = fams.filter(f => f !== 'seam');
  if (fams.includes('rimGap')) fams = fams.filter(f => f !== 'seam' && f !== 'pops');
  if (fams.includes('labelJump')) fams = fams.filter(f => f !== 'pops');
  // "pops" asks for any pop; a kind of pop he named as well (a quality switch, a flicker) is the sharper question
  if (fams.includes('pops') && fams.some((f) => ['switch', 'stop', 'flicker', 'blank', 'figure', 'clip'].includes(f))) fams = fams.filter((f) => f !== 'pops');
  const blind = [...new Set(specific.filter((s) => SYMPTOM_FAMILY[s] === null).map((s) => UNWATCHED[s]))];
  if (specific.length || !visualNote) return { fams, blind };
  const weak = [...new Set(symptoms.map((s) => WEAK_FAMILY[s]).filter(Boolean))];
  return { fams: !weak.length || weak.includes('any') ? ['any'] : weak, blind: [] };
}

const SOFT = /^(?:soft|blurry)$/;
// The top bar's grade when the episode flushed: `fidGrade` as the export has it (the bar's own text, markFace, agrees
// with it in every row of 6–11 Dec 2026), or the grade in that text. Never `fid`: stage one's slim keeps the episode's
// worst grade there, which is soft or blurry somewhere in four windows of five (visual-quality.md §4).
export function barGrade(e) {
  const g = e?.barGrade ?? e?.fidGrade ?? e?.fidNow;
  if (typeof g === 'string' && /^(?:sharp|soft|blurry)$/.test(g)) return g;
  const m = /\b(sharp|soft|blurry)\b/.exec(String(e?.markFace ?? e?.face ?? ''));
  return m ? m[1] : null;
}
// The worst grade of the episode (the `fid` of stage one's slim)
function worstGrade(e) {
  const g = e?.fidWorst ?? e?.fidWorstGrade ?? e?.fid;
  return typeof g === 'string' && g ? g : null;
}
// The worst grade as weak evidence of blur: an episode in the window whose grade fell to soft or blurry at some moment.
const GRADE = { noun: 'soft or blurry grade', fire: (e) => (SOFT.test(worstGrade(e) || '') ? 1 : 0) };
const FAMILIES_WITH_GRADE = { ...VISUAL_FAMILIES, grade: GRADE };

// The viewport watcher measures the CSS layout after it settles, even
// when no animation frame was drawn. Never use that exception for cadence,
// a hidden window, or a fault on the other pane or opposite edge.
function clipHint(text, view) {
  const edges = [...text.matchAll(/\b(top|bottom|left|right)(?=$|[.!?,]| (?:and|or|part|half|edge|side|row|of|is|was|got|gets|looks|cut|clipped|cropped)\b)/gi)]
    .map(m => m[1].toLowerCase());
  const pane = view.chart === '3D' || /\bsurface (?:view|pane|window)\b/i.test(text) ? 'surface'
    : view.chart || view.print || /\bpattern\b/i.test(text) ? 'pattern' : null;
  return { edges, pane, overflow: /\b(?:cut off|clipped|cropped)\b/i.test(text) };
}

export function visibleReading(e) {
  return e.attended && !e.hidden && !e.sleep && !['hidden', 'pagehide', 'idle-sleep'].includes(e.reason) &&
    (e.focused !== false || e.framed);
}

// Only the measured switch or its own warning can establish a vertical
// displacement. Other events in a mixed episode concern the picture.
export function tabReading(e) {
  const tabs = readTcTabs(e.tcTabs);
  const warning = e.anom?.includes('tc-tab-jump');
  if (warning && !tabs?.jumps) return { detail: 'Time + Color tabs shifted vertically over ' + TC_TAB_LIMIT_PX + ' CSS px', signal: true };
  if (tabs) return { detail: describeTcTabs(tabs), signal: tabs.jumps > 0 };
}

export function figureReading(e) {
  return active(e) && visibleReading(e) && patternPane(e) &&
    (e.print === 'clocks' || e.print === 'scrolls');
}

export function figureCompared(e) {
  return e.visibleCopyChecks > 0 || e.figureChecks > 0;
}

// The overall pop meter includes color, quality and many other changes.
// Retain its raw reading separately from this detector's evidence.
export function figureSample(e) {
  if (!figureReading(e)) return null;
  const alerts = firings(matchingPops(e), VISUAL_FAMILIES.figure);
  const retained = sumOf(Object.values(e.popKinds ?? {}), Number);
  return { alerts, compared: figureCompared(e),
    incomplete: e.popsOmitted > 0 || e.anomaliesOmitted > 0 || e.pops > retained };
}

export function figureComparisons(e) {
  const parts = [];
  if (e.copyChecks != null) parts.push(e.copyChecks
    ? `${e.copyChecks - e.unalignedChecks}/${e.copyChecks} copy comparisons aligned`
    : 'no new copy comparison');
  if (e.copyChecks > e.unalignedChecks) parts.push(e.visibleCopyChecks == null
    ? 'visible copy coverage unknown'
    : `${e.visibleCopyChecks} with a visible copy checked`);
  if (e.layoutChecks != null) parts.push(`${plural(e.figureChecks, 'figure check')} across ${plural(e.layoutChecks, 'layout pair')}`);
  return parts.join(' · ') || 'figure coverage unknown';
}

// The idle timer also flushes real gestures four seconds after input stops.
export function jetReadingVisible(e) {
  return active(e) && visibleReading(e) && allowsPane(e, 'pattern') && e.host !== 'local' && !/^idle(?:-|$)/.test(e.act) &&
    (e.reason !== 'idle' || telemetry.hasHand(e));
}

// skip-log-format stores two decimals. The replay address keeps a third.
// Keep adjacent scales in the same rounded bucket distinct. If the fields
// conflict, neither one can establish an exact match.
export function fringeScale(e) {
  if (!(Number.isFinite(e?.zoom) && e.zoom > 0)) return null;
  const z = param(e.url, 'z');
  if (z == null) return e.zoom;
  const exact = Number(z);
  if (!(Number.isFinite(exact) && exact > 0)) return null;
  return exact === e.zoom || +exact.toFixed(2) === e.zoom ? exact : null;
}

// The caller selects visible samples. The separate page-exit list can
// retain a warning from a gesture that ended as the page hid.
function fringeView(e) {
  return e.print === 'jets' && e.frames > 0 && !e.surfaceMixed && allowsPane(e, 'pattern') && !surfaceOnly(e);
}

function fringeContext(e) {
  const zoom = fringeScale(e);
  const scale = zoom ? ' · final zoom ×' + zoom : '';
  const changing = e.jetsZoomChanged ? ' · scale varied during this recording' : '';
  return scale + changing + '. Visibility and cause are unverified';
}

// This sample sees scene detail before bloom. A bright ridge can be
// intentional. Preserve positive coverage and a retained alert separately.
export function fringeReading(e) {
  if (!fringeView(e)) return;
  const fringe = readFringe(e.jetMotion?.fringe);
  const alert = anomKinds(e).includes('sampled-scene-fringe');
  if (!fringe && !alert) return;
  const detail = fringe ? describeFringe(fringe) : 'Bright ridge warning before bloom · patch counts unavailable';
  return { detail: detail + fringeContext(e),
    signal: alert || fringe?.ridges >= FRINGE_PATCH_LIMIT };
}

// Three adjacent profiles span 16 scene texels. This threshold selects
// examples for inspection only. Ordinary vortices can produce such bands.
export function bandReading(e) {
  if (!fringeView(e)) return;
  const bands = readBands(e.jetMotion?.bands);
  if (bands) return { detail: describeBands(bands) + fringeContext(e), review: bands.longestSpanPx >= BAND_SPAN_LIMIT };
}

// An earlier sharpness reading or a later visit can only describe the
// selected scale if both recordings stayed there and used the same look.
export function sameBlurScale(original, sample) {
  return original?.zoom > 0 && sample.zoom === original.zoom && !original.jetsZoomChanged &&
    !sample.jetsZoomChanged && sample.jetsLook === original.jetsLook;
}

// A final URL can hide a slider change and a return to the starting
// viscosity. A fixed camera alone cannot rule out mixed settings.
export function sameDyeSettings(original, sample) {
  return sameBlurScale(original, sample) &&
    [original, sample].every(e => e.act !== 'visc' && !e.acts?.includes('visc')) &&
    param(sample.url, 'visc') === param(original.url, 'visc') &&
    (!original.jetMotion || sample.jetMotion?.solver === original.jetMotion.solver);
}

// Keep the selected gesture as the replay. "Scrolling is fast" can pick a wheel
// episode with no fixed-camera pair. Only supply a separate nearby observation
// from that tab, without borrowing its clocks, alerts or verdict.
function jetReadings(best, onView, c, ts) {
  if (!jetReadingVisible(best)) return {};
  const motion = best.jetMotion;
  const out = motion ? { jetMotion: motion } : {};
  const flags = anomKinds(best).filter(k => k === 'sampled-scene-repeat' || k === 'sampled-scene-pulse' ||
    (k === 'sampled-scene-fringe' && best.print === 'jets'));
  if (flags.length) out.sceneAlerts = [...new Set(flags)];
  if (!c.symptoms.includes('simulation-speed') || !best.sess || !best.build || !best.sig || !best.chart ||
      !['jets', 'fluid'].includes(best.print) || !telemetry.browserOf(best) ||
      motion?.solver === 'mixed' || (motion && jetRates(motion).dye != null)) return out;
  const nearby = onView.filter(e => {
    const m = e.jetMotion;
    return e.id != null && e.id !== best.id && jetReadingVisible(e) && e.sess === best.sess &&
      e.devId === best.devId && e.app === best.app && e.host === best.host && sameDyeSettings(best, e) &&
      Math.abs(e.ts - ts) <= 30_000 && Math.abs(e.ts - best.ts) <= 30_000 &&
      m?.fixedFrames > 0 && m.solver !== 'mixed' &&
      m.patches >= 3 * m.pairs && m.patches <= 16 * m.pairs && m.observedMs <= m.wallMs && jetRates(m).dye != null;
  }).sort((a, b) => Math.abs(a.ts - ts) - Math.abs(b.ts - ts))[0];
  if (nearby) {
    const { pairs, observedMs, travelPx, patches } = nearby.jetMotion;
    out.nearbyDye = { episodeId: nearby.id, pairs, observedMs, travelPx, patches, ...dyeExtras(nearby.jetMotion) };
  }
  return out;
}

export function matchingClips(e, hint) {
  if (!visibleReading(e) || !allowsSignal(e, 'viewport-clip')) return 0;
  if (!(e.popKinds?.['viewport-clip'] || anomKinds(e).includes('viewport-clip'))) return 0;
  // A kind-only legacy warning can answer a general report. It cannot
  // establish which pane or edge was affected, especially in split view.
  if (!e.viewportClips?.length)
    return hint.edges.length || hint.pane ? 0 : e.popKinds?.['viewport-clip'] || 1;
  return e.viewportClips.filter(c => {
    if (!allowsPane(e, c.pane)) return false;
    if (hint.pane && hint.pane !== c.pane) return false;
    if (hint.overflow && c.direction === 'gap') return false;
    if (!hint.edges.length) return true;
    return hint.edges.some(edge => {
      const px = c[edge + 'Px'];
      if (Number.isFinite(px)) return hint.overflow ? px > 0 : px !== 0;
      return edge === c.edge;
    });
  }).length;
}

function clipReading(e, hint) {
  const n = matchingClips(e, hint);
  if (!n) return null;
  if (!(e.popKinds?.['viewport-clip'] > n)) return e;
  return { ...e, popKinds: { ...e.popKinds, 'viewport-clip': n } };
}

// A delayed mesh check or a final spatial probe may arrive after the last
// draw. Only its own detector can use this exception. In a split view the
// Surface mesh can be visible beside the active Pattern tab.
const geometry = { faceting: 'surface-faceting', cutBand: 'cut-band-jagged' };
function surfaceView(e, key) {
  if (key === 'faceting') return surfaceOf(e) === 'figure' && e.mode !== 'zip';
  if (e.visiblePanes !== undefined) return surfaceGroup(e) === 'cut';
  return e.mode === 'surface' || (e.surfaceView && !e.decomposing && !['pattern', 'unfold', 'zip'].includes(e.mode)) ||
    (key === 'cutBand' && (!e.mode || e.cutBands?.checked > 0)) || (e.decomposing && anomKinds(e).includes(geometry[key]));
}
function settledAlert(e, key) {
  if (key === 'clip') return matchingClips(e, { edges: [] });
  if (!visibleReading(e)) return false;
  if (key === 'cutBand' && e.cutBands?.jagged > 0) return surfaceView(e, key);
  if (key === 'blank') return firings(e, VISUAL_FAMILIES.blank) > 0;
  return geometry[key] && surfaceView(e, key) && anomKinds(e).includes(geometry[key]);
}
function settledPlayResponse(e, c) {
  if (c.actHint !== 'play' || e.frames !== 0 || e.surfaceMixed || !visibleReading(e)) return false;
  const meter = skipMeterReading(e.skipMeter);
  return readCameraResponse(e)?.kind === 'play' || meter?.carriedWaitMs != null || meter?.pendingFromEarlier;
}

function settledFor(e, c, key) {
  if (active(e) || !visibleReading(e)) return false;
  if (key === 'clip') return matchingClips(e, c.clip);
  if (key === 'blank') return (e.blankFrames > 0 || settledAlert(e, key)) && (!c.actHint || matchesAction(e, c));
  if (!settledAlert(e, key) && !(key === 'cutBand' && e.cutBands?.checked > 0 && surfaceView(e, key))) return false;
  // Cut and Unfold may name the view itself. An explicit motion still
  // needs its own matching gesture, never an unrelated control.
  return !c.actHint || matchesAction(e, c) ||
    (['cut', 'unfold'].includes(c.actHint) && (!e.act || ['ambient', 'view', 'load'].includes(e.act)));
}

// A handle diagnostic can survive several flushes. Only a retained
// threshold crossing proves that this episode saw an outline error.
export function handleAlert(e) {
  if (e.surfaceMixed || !surfaceView(e, 'faceting') || !anomKinds(e).includes('surface-faceting') ||
      !(active(e) || visibleReading(e))) return;
  return Number.isFinite(e.facetPeakPx) && e.facetPeakPx >= 2
    ? `Handle outline short by ${e.facetPeakPx} CSS px` : 'Handle outline alert, size unavailable';
}

// An uneven step of the camera was a pop and an alert. Since the new count (popRule 2) it is an alert alone, and answers a note of a pop
// or a jump as its pop did.
const CAMERA_STEPS = ['wheel-cadence-jerk', 'zoom-cadence-jerk', 'motion-cadence-jerk'];

// Some transitions arrive as both an event and an anomaly. Count and describe each only once.
function anomalyHits(e, fam) {
  const kinds = anomKinds(e), steps = popRuleOf(e) > 1 && fam.pops.includes('cadence-jerk-pop') ? CAMERA_STEPS : [];
  // A second hit can be inside the alert cooldown, or the history trimmed.
  // Keep the existing unit of one firing per episode for this family.
  if (fam === VISUAL_FAMILIES.surfaceAlias && e.surfaceAliasRisks > 0 && allowsPane(e, 'surface')) return ['surface-alias-risk'];
  if (fam === VISUAL_FAMILIES.cutBand && e.cutBands?.jagged > 0 && allowsPane(e, 'surface')) return ['cut-band-jagged'];
  return [...fam.anom, ...steps].filter(k => kinds.includes(k) && allowsSignal(e, k) && !(fam.pops.includes(k) && e.popKinds?.[k] > 0)
    && (k !== 'disc-rim-gap' || rimHit(e)));
}
function firings(e, fam) {
  if (fam.fire) return fam.fire(e);
  let n = 0;
  const pk = e.popKinds || {};
  for (const k of fam.pops) if (pk[k] && allowsSignal(e, k)) n += Number(pk[k]) || 0;
  n += anomalyHits(e, fam).length;
  if (fam.rate) n += rateFirings(e);
  return Math.round(n * 10) / 10;
}

// "visual-jump ×5, center-pixelated in 3 episodes": what fired, pops by events and anomalies by episodes, the most
// first; past four kinds, how many more.
export function firedText(eps, fam) {
  const pops = new Map(), anoms = new Map();
  let grade = 0, ghostFrames = 0, ghostOf = 0, ghostEps = 0, episodeCounts = false;
  for (const e of eps) {
    if (fam.fire) { grade += fam.fire(e); continue; }
    for (const k of fam.pops) {
      const v = Number(e.popKinds?.[k]) || 0;
      if (v && allowsSignal(e, k)) pops.set(k, (pops.get(k) || 0) + v);
    }
    const hit = anomalyHits(e, fam);
    for (const k of hit) anoms.set(k, (anoms.get(k) || 0) + 1);
    if (fam.rate && rateFirings(e) > 0) {
      ghostFrames += Math.min(e.ghostFrames, framesOf(e)); ghostOf += framesOf(e); ghostEps++;
      if (e.ghostSamples != null) episodeCounts = true;
    }
  }
  const parts = [
    ...[...pops].map(([k, v]) => [v, `${k} ×${v}`]),
    ...[...anoms].map(([k, v]) => [v, `${k} in ${plural(v, 'episode')}`]),
    ...(ghostEps ? [[1e9, `${episodeCounts ? 'episode ghost counts' : "the top line's ghost count"}: ${fmtFrames(ghostFrames)} ghost ${ghostFrames === 1 ? 'frame' : 'frames'} in ${fmtFrames(ghostOf)} frames of ${plural(ghostEps, 'episode')}`]] : []),
    ...(grade ? [[grade, `the grade soft or blurry in ${plural(grade, 'episode')}`]] : []),
  ].sort((x, y) => y[0] - x[0]).map((x) => x[1]);
  if (anoms.has('disc-rim-gap')) {
    const detail = describeRim(peakRim(eps));
    if (detail) parts.push(detail);
  }
  return parts.length > 4 ? `${parts.slice(0, 3).join(', ')} and ${parts.length - 3} other kinds` : parts.join(', ');
}

function peakRim(eps) {
  return eps.filter(rimHit).sort((a, b) => (b.rimGap?.gapPx ?? -1) - (a.rimGap?.gapPx ?? -1))[0];
}

// A window holds too few others to say what is usual below this many.
const MIN_WINDOWS = 20;

// Pops are counted by a new rule since Thu 24 Dec 2026 (popRule 2, CONTRACT.md), many times fewer for the same picture. A family that
// the page's looks at the picture feed has a usual rate for each rule, and a window is held against that of its own. The layout's
// pops (a clip, a label that jumps, a missing copy) are counted as they were.
const popRuleOf = (e) => e?.popRule ?? 1;
const BY_LOOKS = new Set(['switch', 'stop', 'flicker', 'blank', 'pops', 'any']);
const samePopRule = (key, a, b) => !BY_LOOKS.has(key) || popRuleOf(a) === popRuleOf(b);
const usualKey = (key, e) => (popRuleOf(e) > 1 && BY_LOOKS.has(key) ? `${key} by rule ${e.popRule}` : key);
// What stands beside an episode's pops where those of another one, counted by the other rule, are told with them.
export const otherCount = (key, e, than) => (samePopRule(key, e, than) || !VISUAL_FAMILIES[key].pops.some((k) => e.popKinds?.[k]) ? ''
  : popRuleOf(e) > 1 ? ' · new count' : ' · old count');

// How often each family fires in an ordinary window on each of his devices (visual-quality.md §4, baseline.py): one
// window of the notes' shape, [end - beforeMin, end + afterMin], per episode he was there for; in it, the family's
// firings over that device's attended episodes. {<devKey>: {windows, windowMin, families: {<family>: {n, p50, p75,
// share}}, bar: {n, share}}}, `share` being the windows in which it fired at all, and `bar` the attended episodes whose
// top bar read soft or blurry. Give it seven days of episodes; a day's will do.
export function visualBaselines(slimEpisodes = [], config) {
  const c = prep(config);
  const byDev = new Map();
  // the share of each device's episodes graded moderate or worse, over every episode of his that drew and carried a
  // grade (rareGhostGrade: under 10 % a grade is rare enough to mean something)
  const grades = new Map();
  const eps = withGhosts(withAttended(slimEpisodes, config));
  for (const e of eps) {
    if (!Number.isFinite(e.ts) || !isHis(e, config)) continue;
    const k = devIdentity(e);
    if (framesOf(e) > 0 && hasGhostGrade(e)) {
      const g = grades.get(k) ?? { n: 0, worse: 0 };
      g.n++;
      if (MODERATE_OR_WORSE.test(e.ghostGrade)) g.worse++;
      grades.set(k, g);
    }
    if (!active(e) && !['clip', 'faceting', 'cutBand', 'blank'].some(k => settledAlert(e, k))) continue;
    if (!byDev.has(k)) byDev.set(k, []);
    // A print change can leave copy events from the previous drawing
    // in the same episode. Apply the note's print filter once per row,
    // before computing all overlapping baseline windows.
    byDev.get(k).push(e.popKinds?.['clocks-copies'] || e.popKinds?.['scrolls-copies'] ? matchingPops(e) : e);
  }
  const out = {};
  for (const [dev, list] of byDev) {
    list.sort((x, y) => x.ts - y.ts);
    const around = episodeIndex(list, config);
    const counts = Object.fromEntries(Object.keys(FAMILIES_WITH_GRADE).map((k) => [k, []]));
    for (const r of list) {
      const inWindow = around(r.ts - c.before, r.ts + c.after);
      const drawing = inWindow.filter(active);
      const still = inWindow.filter(e => !active(e));
      for (const [k, fam] of Object.entries(FAMILIES_WITH_GRADE)) {
        if (!active(r) && !settledAlert(r, k)) continue;
        if (k === 'ghost' && !drawing.some(e => (e.ghostSamples !== 0 && !e.ghostLostDetail) || anomalyHits(e, fam).length)) continue;
        if (k === 'surfaceAlias' && !drawing.some(e => allowsPane(e, 'surface') && (e.surfaceAliasChecks > 0 || anomalyHits(e, fam).length))) continue;
        if (k === 'figure' && !drawing.some(e => firings(e, fam) ||
          (figureReading(e) && figureCompared(e)))) continue;
        const eligible = k === 'clip' || geometry[k] ? drawing.filter(e => settledAlert(e, k)) : drawing;
        const extra = still.filter(e => settledAlert(e, k));
        const like = [...eligible, ...extra].filter(e => samePopRule(k, e, r));
        (counts[usualKey(k, r)] ??= []).push(round1(sumOf(like, e => firings(e, fam))));
      }
    }
    const families = {};
    for (const [k, v] of Object.entries(counts)) {
      v.sort((x, y) => x - y);
      families[k] = { n: v.length, p50: round1(quantile(v, 0.5)), p75: round1(quantile(v, 0.75)), share: v.length ? v.filter((x) => x > 0).length / v.length : null };
    }
    const graded = list.filter(active).map(barGrade).filter(Boolean);
    const gg = grades.get(dev);
    out[dev] = {
      windows: list.length, windowMin: (c.before + c.after) / MIN, families,
      bar: { n: graded.length, share: graded.length ? graded.filter((g) => SOFT.test(g)).length / graded.length : null },
      ghostGrade: { n: gg?.n ?? 0, share: gg?.n ? gg.worse / gg.n : null },
    };
  }
  return out;
}

// The bar he was looking at when he spoke: the grade of the last episode in the window that flushed by 5 s after the
// note (visual-quality.md §1).
function barAtNote(pool, t) {
  let best = null;
  for (const e of pool) {
    if (e.ts > t + 5_000) continue;
    const g = barGrade(e);
    if (g && (!best || e.ts > best.at)) best = { grade: g, at: e.ts };
  }
  return best;
}

const fmtNum = (x) => (Number.isFinite(x) ? String(round1(x)) : String(x));
function ghostRedOf(config, devKey) {
  const t = (config?.devices ?? []).find((d) => d.key === devKey)?.ghostTarget;
  if (Array.isArray(t) && t.length >= 2 && Number.isFinite(t[1])) return t[1];
  return devKey === 'm5' ? 2 : 20;
}

// Omitted records have no known kind. They limit what we can rule out,
// but cannot establish that a particular detector fired.
export function missingEvidence(pool, fam, key) {
  const gaps = [];
  const lost = field => sumOf(pool, e => e[field] || 0);
  if (fam.anom?.length && lost('anomaliesOmitted')) gaps.push(plural(lost('anomaliesOmitted'), 'alert') + ' omitted');
  if (fam.pops?.length && lost('popsOmitted')) gaps.push(plural(lost('popsOmitted'), 'pop') + ' omitted');
  if (['blank', 'blur', 'pops', 'switch', 'any'].includes(key) && lost('droppedComparisons')) {
    gaps.push(plural(lost('droppedComparisons'), 'GPU comparison') + ' lost');
  }
  return gaps.length ? '. Incomplete details with ' + gaps.join(', ') : '';
}

// Blank readings are spatial probes, not displayed frames. A single
// reading can seal a view change below the consecutive-probe threshold.
// Only a real alert can earn full credit, including a partial-blank alert
// for one region of a picture whose overall luma still varies.
function blankReadings(pool, ctx) {
  if (!ctx.symptoms.includes('blank')) return null;
  const measured = pool.filter(e => visibleReading(e) && e.blankFramesMode === 'window-delta' &&
    (!ctx.actHint || matchesAction(e, ctx)));
  if (!measured.length) return null;
  const blanks = sumOf(measured, e => e.blankFrames);
  const total = measured.every(e => e.blankProbes != null) ? sumOf(measured, e => e.blankProbes) : null;
  if (total === 0) return { caught: 'no', text: 'no blank-picture probes were taken' };
  if (total === null && !blanks) return null;
  const text = plural(blanks, 'blank reading') + (total === null ? '' : ' in ' + plural(total, 'probe'));
  return { caught: blanks ? 'partly' : 'no', text: text + ' without a confirmed blank-picture alert' };
}

// A gesture or print switch can share a recording with the reported
// fault. The event's own source takes precedence, including on returns.
export function matchingPops(e, actHint, parts = {}) {
  const popKinds = { ...e.popKinds };
  for (const k of ['cadence-jerk-pop', 'wheel-jerk-pop']) {
    if (popKinds[k] && actHint) popKinds[k] = BASELINES?.matchingMotionCount(e, k, actHint, popKinds[k]) ?? 0;
  }
  const anom = anomKinds(e).filter((k) => !CAMERA_STEPS.includes(k) || BASELINES?.matchingMotionCount(e, k, actHint));
  const required = Object.values(parts).filter(Boolean).length;
  for (const print of ['clocks', 'scrolls']) {
    if ((e.print && e.print !== print) || viewMatch(e, parts) !== required) delete popKinds[print + '-copies'];
  }
  return { ...e, popKinds, anom };
}

// The percentile is calibrated on windows. Show the readings behind
// the window separately so a neighbouring drag cannot impersonate a hit
// on the replay. Other visits can be useful context after applying the
// same print and action filters. They never enter compareVisual.
function popEvidence(key, pool, ctx) {
  const family = VISUAL_FAMILIES[key];
  if (!family?.pops.length || key === 'any' || ctx.best?.id == null) return;
  const e = pool.find(x => x.id === ctx.best.id);
  if (!e || !active(e) || !visibleReading(e) || e.surfaceMixed || ctx.tentative) return;
  const selected = firedText([e], family);
  const gaps = missingEvidence([e], family, key);
  const others = [];
  function record(x, suffix = '') {
    if (x.id == null || x.id === e.id) return;
    const hits = firedText([x], family);
    if (hits) others.push({ id: x.id, ts: x.ts, build: x.build, detail: hits + otherCount(key, x, e) + missingEvidence([x], family, key) + suffix,
      ...(x.loadContext && { loadContext: x.loadContext }) });
  }
  for (const x of pool) record(x);
  for (const x of ctx.otherVisits) {
    if (!visibleReading(x) || x.surfaceMixed || (key === 'figure' && !figureReading(x))) continue;
    record(matchingPops(x, ctx.actHint, ctx.parts), ' · Context only, excluded from verdict');
  }
  if (!others.length && !gaps && key !== 'figure') return;
  others.sort((a, b) => a.ts - b.ts);
  let replay = selected || `No retained ${family.noun}`;
  if (!selected && key === 'figure') {
    const other = firedText([e], VISUAL_FAMILIES.pops);
    if (other) replay += ' · Other pops · ' + other;
  }
  return { label: family.noun, replay: replay + gaps, others };
}

// One family against the note: {caught, text}. yes: it fired more than the device's 75th percentile in a window of the
// same length (or, for blur, the top bar read soft or blurry at the note; or, for ghosting on a chronically ghosty
// device, severe ghosting over 5× the red line even under an inflated p75); partly: it fired at its usual rate; no: it
// did not fire.
function visualCheck(key, pool, ctx) {
  const { config } = ctx;
  if (key === 'figure') pool = pool.filter(figureReading);
  if (key === 'pops' || key === 'figure' || key === 'any') {
    pool = pool.map(e => matchingPops(e, ctx.actHint, ctx.parts));
  }
  if (key === 'pops' && ctx.symptoms.includes('jumps') && !ctx.symptoms.includes('pops')) {
    const stall = pool.find(e => anomKinds(e).includes('visual-stall') && (!ctx.actHint || ctx.actHint === 'play'));
    if (stall) return { caught: 'yes', text: `a visual-stall in ${viewOf(stall)} at ${hhmm(stall.ts, config)}` };
  }
  const result = compareVisual(key, pool, ctx);
  const evidence = popEvidence(key, pool, ctx);
  if (evidence) result.popEvidence = evidence;
  return result;
}

function compareVisual(key, pool, ctx) {
  const { config, name, vis, dev, devKey } = ctx;
  const fam = FAMILIES_WITH_GRADE[key];
  const W = (prep(config).before + prep(config).after) / MIN;
  // The same cut can highlight handle ends and other joins. As in the
  // return check, only a measured handle end can confirm a named handle.
  const handle = key === 'cutBand' && ctx.cutHandle;
  const cut = key === 'cutBand' && param(ctx.best?.url, 's');
  let matching = pool;
  if (key === 'faceting') matching = pool.filter(handleAlert);
  if (key === 'surfaceAlias') matching = pool.filter(e =>
    e === ctx.best && visibleReading(e) && recordedTurn(e) && surfaceOf(e) === 'figure');
  if (key === 'cutBand') matching = pool.filter(e => {
    // Old rows can have a generic Cut alert on Surface or with no
    // pane recorded, before the selection and mesh sample were kept.
    const group = surfaceGroup(e);
    const legacy = e.visiblePanes === undefined && !handle && !cut && !e.cutBands && ((!e.mode && !group) || group === 'figure');
    return visibleReading(e) && (legacy || group === 'cut') &&
      (!handle || e.cutBands?.jaggedEnds > 0) && matchesCutSelection(e, cut, param(e.url, 's'));
  });
  const own = ctx.best ?? pool[0];
  matching = matching.filter((e) => samePopRule(key, e, own));
  const n = round1(sumOf(matching, (e) => firings(e, fam)));
  const sharpness = key === 'blur' || key === 'grade';
  if (sharpness && !pool.length) return { caught: 'no', text: 'No visible, attended frame for this sharpness reading' };
  const where = sharpness && ctx.qualityComparison ? `episode ${ctx.best.id}` : `the ${W} minutes around the note`;
  const base = vis?.[dev]?.families?.[usualKey(key, own)];
  const known = base && base.n >= MIN_WINDOWS && Number.isFinite(base.p75) && Number.isFinite(base.share);
  const p75 = known ? round1(base.p75) : null;
  const anyway = known ? `; a ${fam.noun} fires in ${pct(base.share)} of ${W}-minute windows on ${name} anyway` : '';
  let caught = 'no', text;
  if (n > 0) {
    const fired = `${firedText(matching, fam)} in ${where}`;
    if (!known) { caught = 'partly'; text = `${fired} (too few windows on ${name} to know its usual rate)`; }
    else if (n > p75 && key !== 'grade') { caught = 'yes'; text = `${fired}: ${fmtNum(n)}, more than ${name}'s 75th percentile of ${fmtNum(p75)}${anyway}`; }
    // the worst grade of an episode is weak evidence however often it fell (visual-quality.md §4): partly at most
    else if (n > p75) { caught = 'partly'; text = `${fired}: ${fmtNum(n)}, more than ${name}'s 75th percentile of ${fmtNum(p75)}, but a grade that fell at some moment is weak evidence${anyway}`; }
    else if (key === 'ghost') {
      // Boiling-frog guard for ghosting: when the device's 7-day p75 is inflated past severe levels (e.g. Pixel 10/iPad
      // > 1,000), a note with >= 100 ghost frames per 1,000 (10% of frames, >= 5× red line) is still caught.
      const severeGhost = Math.max(100, ghostRedOf(config, devKey) * 5);
      const readF = sumOf(pool, (e) => (typeof e.ghostFrames === 'number' ? framesOf(e) : 0));
      const gF = sumOf(pool, (e) => (typeof e.ghostFrames === 'number' ? Math.min(e.ghostFrames, framesOf(e)) : 0));
      const winRate = readF >= MIN_GHOST_FRAMES ? round1((1000 * gF) / readF) : 0;
      const maxEpRate = Math.max(0, ...pool.map((e) => ghostPer1k(e) ?? 0));
      const rateHit = Math.max(winRate, maxEpRate);
      if (p75 >= severeGhost && rateHit >= severeGhost) {
        caught = 'yes';
        text = `${fired}: ${fmtNum(rateHit)} ghost frames per 1,000, over the severe bar of ${severeGhost} per 1,000 (even under ${name}'s 75th percentile of ${fmtNum(p75)})${anyway}`;
      } else {
        caught = 'partly';
        text = `${fired}: ${fmtNum(n)}, ${name}'s usual rate (75th percentile ${fmtNum(p75)})${anyway}`;
      }
    }
    else { caught = 'partly'; text = `${fired}: ${fmtNum(n)}, ${name}'s usual rate (75th percentile ${fmtNum(p75)})${anyway}`; }
  } else {
    const missing = missingEvidence(key === 'clip' ? ctx.devEps : pool, fam, key);
    const probes = key === 'blank' && blankReadings(pool, ctx);
    if (probes) return { caught: probes.caught, text: probes.text + missing };
    const warning = handle && pool.find(e => settledAlert(e, key));
    if (warning) {
      text = 'no confirmed jagged handle end for the selected cut' + missing +
        `. The cut-band warning in episode ${warning.id} does not establish a fault on this handle`;
    } else text = missing ? `no matching ${fam.noun} in the retained details${missing}`
      : `no ${fam.noun} fired in ${where}${known ? ` (one fires in ${pct(base.share)} of ${W}-minute windows on ${name})` : ''}`;
  }
  if (key === 'clip' && !n) {
    const pane = ctx.clip?.pane;
    const fits = ['pattern', 'surface'].filter(p => (!pane || p === pane) && allowsPane(ctx.best, p)).map(p => {
      const count = ctx.best?.[p + 'ViewportFits'];
      return Number.isSafeInteger(count) && count > 0 ? `${p} ${count}` : null;
    }).filter(Boolean);
    text += fits.length && visibleReading(ctx.best)
      ? `. Confirmed viewport fits in episode ${ctx.best.id} · ${fits.join(' · ')}. These check the CSS boxes only at those moments.`
      : '. No confirmed viewport fit for that pane in the selected episode.';
  }
  if (key === 'cutBand') {
    const e = n ? matching.find(row => firings(row, fam)) : ctx.best;
    if (e?.cutBands && visibleReading(e) && !e.surfaceMixed && allowsPane(e, 'surface') && matchesCutSelection(e, cut, param(e.url, 's')))
      text += `. Episode ${e.id} · ${describeCutBands(e.cutBands)}. This samples the settled mesh only.`;
    else if (!n) text += '. No measured inner join in the selected episode.';
  }
  if (key === 'faceting' && n > 0) {
    // An attended turn may have been flushed by hiding the page after
    // the alert. Zero-frame reports still require a visible settled check.
    const peak = matching.filter(e => e.facetPeakPx >= 2)
      .sort((a, b) => b.facetPeakPx - a.facetPeakPx)[0];
    if (peak) text += `. ${handleAlert(peak)} in episode ${peak.id}.`;
  }
  if (key === 'surfaceAlias') {
    const e = ctx.best;
    if (e && visibleReading(e) && recordedTurn(e) && surfaceOf(e) === 'figure' && e.surfaceAliasQueued != null) {
      text += `. Upper outline in episode ${e.id} · ${describeAliasCrops(e)}.`;
      text += e.surfaceAliasChecks ? ' Each read samples one projected path.' : ' No completed sample for this turn.';
    } else if (!n) text += '. No confirmed upper-outline reading for this turn.';
    if (n > 0) return { caught: 'partly', text: text + ' Repeated teeth on a moving outline indicate aliasing risk. The image needs review.' };
  }
  if (key === 'ghost' && caught === 'no') {
    const covered = pool.filter(e => e.ghostSamples !== 0 && !e.ghostLostDetail);
    if (pool.length && !covered.length) return { caught, text: 'no complete ghost reading for these episodes' };
    const rare = rareGhostGrade(covered, ctx);
    if (rare) return { caught: 'partly', text: `${text}; ${rare}` };
  }
  if (key !== 'blur') return { caught, text };
  // blur: the top bar's grade at the note, and the episodes' worst grade as weak evidence
  const bar = ctx.bar;
  const barShare = vis?.[dev]?.bar;
  if (bar && SOFT.test(bar.grade)) {
    const usual = barShare?.n >= MIN_WINDOWS ? ` (it reads soft or blurry in ${pct(barShare.share)} of ${name}'s attended episodes)` : '';
    const said = `the top bar read ${bar.grade} at ${hhmm(bar.at, config)}${usual}`;
    return { caught: 'yes', text: caught === 'no' ? said : `${said}; ${text}` };
  }
  const barText = bar ? `; the top bar read ${bar.grade} at ${hhmm(bar.at, config)}` : '';
  if (caught === 'no') {
    const weak = visualCheck('grade', pool, ctx);
    if (weak.caught !== 'no') return { caught: 'partly', text: `${text}; ${weak.text}${barText}` };
  }
  return { caught, text: `${text}${barText}` };
}

// Where a ghost grade still speaks (DESIGN-v3 §7, critique 4): the episode nearest the note on the view he named (or the
// nearest at all when he named none), on a device that graded fewer than RARE_GRADE of its episodes of the seven days
// moderate or worse (with at least MIN_WINDOWS of them). There a grade is rare enough to mean something, and it gives
// partly at most, as the blur family's weak grade does. Words for the verdict, or null.
const RARE_GRADE = 0.10;
function rareGhostGrade(pool, ctx) {
  const { config, name, vis, dev, parts, t } = ctx;
  const g = vis?.[dev]?.ghostGrade;
  if (!g || !(g.n >= MIN_WINDOWS) || !Number.isFinite(g.share) || g.share >= RARE_GRADE) return null;
  const named = parts && (parts.sig || parts.print || parts.chart);
  const onView = named ? pool.filter((e) => viewMatch(e, parts) > 0) : pool;
  if (!onView.length || !Number.isFinite(t)) return null;
  const near = [...onView].sort((a, b) => distance(a, t, config) - distance(b, t, config) || framesOf(b) - framesOf(a))[0];
  if (!MODERATE_OR_WORSE.test(near.ghostGrade || '')) return null;
  return `the nearest episode${named ? ` on the view he named (${viewOf(near) || 'no name'})` : ''} graded its ghosting ${near.ghostGrade} at ${hhmm(near.ts, config)}, on ${name}. Only ${pct(g.share)} of its usable grades were moderate or severe. This is weak evidence`;
}

const SLOW_SYMPTOMS = new Set(['slow', 'low-fps', 'sluggish', 'hitch', 'pause']);

function matchingReplay(pool, ctx, c) {
  const e = ctx.best;
  return e?.id != null && pool.includes(e) && active(e) && visibleReading(e) && !e.surfaceMixed &&
    !ctx.tentative && distance(e, ctx.t, ctx.config) <= 30_000 && (!c.actHint || matchesAction(e, c, true)) &&
    viewMatch(e, c.viewParts) === Object.values(c.viewParts).filter(Boolean).length &&
    !telemetry.countedSkips(e, ctx.config).whole;
}

// Keep the interpretation of a jump consistent between a note and its
// later visits. A missing figure or an explicit pop is a different test.
export function motionChecks({ symptoms = [], category, actHint, genericArtifact, text }) {
  const jerk = category === 'jerk' || symptoms.some(s => STRONG_JERK.has(s));
  const { fams, blind } = visualFamiliesOf(symptoms, category === 'visual' &&
    !symptoms.some(k => ['release-turn', 'ring-wrap', 'unfold-seams', 'riemann-pole'].includes(k)));
  const playJump = actHint === 'play' && symptoms.includes('jumps') && !symptoms.includes('pops') &&
    fams.length === 1 && fams[0] === 'pops' && !blind.length;
  // Saved notes keep the words and symptoms, but not the classifier's
  // distinction between an explicit seam and an unspecified artifact.
  const artifact = !jerk && !blind.length && fams.length === 1 && fams[0] === 'seam' &&
    symptoms.includes('artifacts') && (genericArtifact ?? (!!text && !!classify(text).genericArtifact));
  return { jerk, fams, blind, playJump, artifact };
}

// Play can hold or jump without a pop. The cadence detector also runs
// during coasts and slider moves. Only its own motion tag identifies Play.
export function playEvidence(e) {
  const kinds = anomKinds(e), modes = e.motionModes || {};
  const hits = [];
  if (kinds.includes('visual-stall') && (!modes['visual-stall'] || modes['visual-stall'].includes('play')))
    hits.push('visual-stall');
  if (kinds.includes('motion-cadence-jerk') && modes['motion-cadence-jerk']?.includes('play'))
    hits.push('motion-cadence-jerk');
  // The companion pop can be suppressed or the anomaly sampled out.
  else if (e.popKinds?.['cadence-jerk-pop'] && modes['cadence-jerk-pop']?.includes('play'))
    hits.push('cadence-jerk-pop ×' + modes['cadence-jerk-pop'].filter(m => m === 'play').length);
  if (hits.length) return { caught: 'yes', text: 'Play camera recorded ' + hits.join(' and ') };
  const charged = e.causes?.['play-cadence'];
  if (Number.isSafeInteger(charged) && charged > 0 && charged <= countedOf(e))
    return { caught: 'partly', timingLead: true, text: `The page attributed ${plural(charged, 'skip')} to Play cadence` };
  return null;
}

export function playJumpCheck(e, symptoms) {
  if (!e) return { caught: 'no', text: 'no matching attended Play replay near the note' };
  return playEvidence(e) ?? presentationLead(e, symptoms) ?? { caught: 'no', text: 'No Play camera alert in the retained details' +
    missingEvidence([e], VISUAL_FAMILIES.pops, 'pops') };
}

function playContext(e) {
  const parts = [`Episode ${e.id} had ${plural(e.skips ?? countedOf(e), 'skip')} and ${plural(e.pops ?? 0, 'pop')} in ${plural(e.frames, 'frame')}.`];
  if (e.playBoundary) {
    const { atMs, before } = e.playBoundary;
    parts.push(before == null
      ? `First recorded Play start at +${atMs} ms. Skip timing relative to that start is unknown.`
      : `Skip reports placed ${before} before the first recorded Play start at +${atMs} ms and ${e.skips - before} at or after it. Timing alone cannot assign cause.`);
  }
  const startup = describePlayStart(e), previous = readCameraResponse(e);
  if (startup) parts.push(startup + '.');
  if (previous?.kind === 'play') parts.push(describeCameraResponse(previous, e) + '.');
  if (e.playHold) parts.push(`The longest recorded camera hold lasted ${e.playHold.durationMs} ms over ${plural(e.playHold.heldFrames, 'frame')}.`);
  if (e.by === 'handover') parts.push('Handover timing cannot confirm what appeared on screen.');
  return parts.join(' ');
}

function presentationLead(e, symptoms) {
  if (countedOf(e) || e.skips || symptoms.includes('cold-start') ||
      anomKinds(e).some(k => BASELINES?.LIFECYCLE_JERK_ANOMALIES?.has(k))) return null;
  const p = slimPresentation(e);
  if (!p?.held && !p?.lost) return null;
  return {
    caught: 'partly', timingLead: true,
    text: `Episode ${e.id} recorded ${p.held} held and ${p.lost} co-presented pairs with 0 counted skips. Browser timing alone cannot confirm the jerk he saw.`,
  };
}

// The jerk family against the note, by caughtJerk (lib/baselines.mjs, or ruleCaughtJerk).
function jerkCheck(pool, ctx, c) {
  const syms = Array.isArray(ctx.symptoms) ? ctx.symptoms : [];
  const slow = syms.some((s) => SLOW_SYMPTOMS.has(s));
  // An attended gesture may end at pagehide. Its pre-hide skips still
  // count. Keep the stricter visibility test for display evidence below.
  const e = ctx.best;
  const accounting = telemetry.countedSkips(e, ctx.config);
  const replay = e?.id != null && pool.includes(e) && active(e) && !accounting.whole &&
    distance(e, ctx.t, ctx.config) <= 30_000 && (!c.actHint || matchesAction(e, c)) ? e : null;
  const options = {
    replay, slow, config: ctx.config, viewParts: ctx.parts, noteTs: ctx.t, symptoms: syms, actHint: ctx.actHint ?? null,
  };
  const r = ctx.caughtJerk(pool, ctx.devKey, ctx.baselines, options) || {};
  const caught = ['yes', 'partly', 'no'].includes(r.caught) ? r.caught : 'no';
  // "Scrolling" can cover both a drag and a wheel gesture. If neither
  // overlaps the note, keep a corroborating hit from the same active
  // session, naming which gesture supplied it. Never overrule his miss.
  if (r.otherJerk?.caught === 'yes' && caught !== 'yes' && !c.meterMissedClaim &&
      c.actHint === 'scroll' && e.sess && distance(e, ctx.t, ctx.config) > 0 && matchingReplay(pool, ctx, c)) {
    const other = pool.find(x => x.id === r.otherJerk.id);
    if (other?.sess === e.sess && distance(other, ctx.t, ctx.config) > 0 &&
        matchingReplay(pool, { ...ctx, best: other }, c)) {
      return { caught: 'yes', otherJerk: { ...r.otherJerk, supports: true },
        text: `Replay ${e.id} · ${r.why}. The scrolling alert came from episode ${other.id} in the same tab.` };
    }
  }
  // A worse gesture elsewhere can still be listed with its own load. It
  // never votes on the replay or displaces corroboration from this visit.
  const otherJerk = r.otherJerk ?? (replay && ctx.otherVisits?.length
    ? BASELINES?.caughtJerk?.([replay, ...ctx.otherVisits], ctx.devKey, ctx.baselines, options)?.otherJerk
    : undefined);
  // Only the selected replay can supply this lead. The minutes around a
  // note also contain unrelated gestures and sometimes unattended windows.
  if ((caught === 'no' || r.rule === 'draw-gap') && matchingReplay(pool, ctx, c)) {
    const lead = presentationLead(ctx.best, syms);
    if (lead) return { ...lead, otherJerk };
  }
  let text = String(r.why || '').trim() || (caught === 'no' ? 'no skip that stood out' : 'skips');
  if (r.episodes > 1) text = (r.sourceId != null ? `Episode ${r.sourceId} in the time window · ` : 'Across the time window · ') + text;
  return { caught, text, otherJerk };
}

// An unspecified artifact has no single detector. Keep only strong
// image alerts from this recording. Raw probe counts cannot identify
// a defect and a nearby recording cannot supply the missing alert.
export function artifactAlert(e) {
  if (!active(e) || !visibleReading(e) || e.surfaceMixed) return null;
  const blanks = anomalyHits(e, VISUAL_FAMILIES.blank);
  const hits = anomalyHits(e, VISUAL_FAMILIES.seam);
  if (anomKinds(e).includes('severe-ghosting')) hits.push('severe-ghosting');
  const probes = e.blankFramesMode === 'window-delta' &&
    Number.isSafeInteger(e.blankFrames) && e.blankFrames > 0 &&
    Number.isSafeInteger(e.blankProbes) && e.blankProbes >= e.blankFrames
    ? ` (${plural(e.blankFrames, 'blank reading')} in ${plural(e.blankProbes, 'probe')})` : '';
  if (blanks.length) hits.unshift(blanks.join(' and ') + probes);
  return hits.length ? hits.join(' and ') + missingEvidence([e], VISUAL_FAMILIES.blank, 'blank') : null;
}

function artifactEvidence(c, ctx) {
  const e = ctx.best;
  if (!active(e) || !visibleReading(e) || e.surfaceMixed || distance(e, ctx.t, ctx.config) > 30_000 ||
      (c.actHint && !matchesAction(e, c)) ||
      viewMatch(e, c.viewParts) !== Object.values(c.viewParts).filter(Boolean).length)
    return { caught: 'no', text: 'No matching visible recording for the reported artifact' };
  const alert = artifactAlert(e);
  if (!alert) return { caught: 'no', text: `Episode ${e.id} retained no matching image alert` +
    missingEvidence([e], VISUAL_FAMILIES.blank, 'blank') };
  return { caught: 'partly', text: `Episode ${e.id} recorded ${alert}. The note does not identify the specific artifact.` };
}

function judge(c, ctx) {
  const { devEps, name, config } = ctx;
  const there = devEps.filter(active);
  // A settled check can be recorded with no draw. Its timing, grades
  // and other anomalies cannot answer for a different gesture.
  const pool = there.length || c.settled.length ? there : devEps;
  const unattended = there.length || ctx.tentative || c.settled.length || ctx.readings.blur?.length === 0 ? ''
    : `no episode he was there for on ${name} then, so on its ${plural(devEps.length, 'episode')} all the same: `;
  const span0 = Math.min(...devEps.map((e) => span(e, config)[0]));
  const span1 = Math.max(...devEps.map((e) => e.ts));
  const views = [...new Set(devEps.map(viewOf).filter(Boolean))].slice(0, 2).join('; ');
  const [from, to] = [hhmm(span0, config), hhmm(span1, config)];
  const where = `${plural(devEps.length, 'episode')} on ${name}${views ? ` (${views})` : ''} ${from === to ? `at ${to}` : `from ${from} to ${to}`}`;
  const frames = `${plural(sumOf(pool, framesOf), 'frame')} over ${where}`;
  const sym = new Set(c.symptoms);
  const ctx2 = { ...ctx, qualityComparison: c.qualityComparison, bar: barAtNote(ctx.readings.blur ?? pool, ctx.t),
    parts: c.viewParts, symptoms: c.symptoms, actHint: c.actHint, clip: c.clip };

  if (!there.length && settledPlayResponse(ctx.best, c) && distance(ctx.best, ctx.t, config) <= 30000) {
    return { caught: 'no', why: (c.meterMissedClaim ? 'He reported a meter miss. ' : '') +
      'A response to earlier input was recorded before the first counted frame. ' +
      'This window cannot confirm a new Play gesture or a visible jump.' };
  }

  if (sym.has('release-turn')) {
    const e = ctx.best;
    const reading = active(e) && visibleReading(e) && distance(e, ctx.t, config) <= 30000 &&
      matchesAction(e, c) && releaseReading(e, c.release);
    // Projection is one clue. Neither isolated ghosting nor even a
    // recorded camera turn can prove what appeared on the display.
    return { caught: reading?.signal && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the direction change. ' : '') +
        (reading ? 'Episode ' + e.id + ' · ' + reading.detail : 'No matching release direction measurement.') };
  }
  if (sym.has('riemann-pole')) {
    const e = ctx.best;
    const reading = visibleReading(e) && distance(e, ctx.t, config) <= 30000 &&
      (!c.actHint || matchesAction(e, c)) && poleReading(e);
    return { caught: (reading?.signal || reading?.review) && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the gap at infinity. ' : '') +
        (reading ? 'Episode ' + e.id + ' · ' + reading.detail : 'No matching Riemann pole measurement.') };
  }
  if (sym.has('unfold-seams')) {
    const e = ctx.best;
    const reading = visibleReading(e) && distance(e, ctx.t, config) <= 30000 &&
      (!c.actHint || matchesAction(e, c)) && unfoldReading(e);
    const matched = reading && (!c.unfoldedResult || reading.sample.at === 1000);
    return { caught: matched && (reading.signal || reading.review) && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the Unfold seams. ' : '') +
        (matched ? 'Episode ' + e.id + ' · ' + reading.detail :
          'No matching Unfold seam measurement.' + (reading ? ' The inspected frame predates the unfolded result.' : '')) };
  }
  if (sym.has('ring-wrap')) {
    const e = ctx.best;
    const reading = jetReadingVisible(e) && distance(e, ctx.t, config) <= 30000 &&
      (!c.actHint || matchesAction(e, c)) && ringWrapReading(e);
    return { caught: (reading?.signal || reading?.review) && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the ring mismatch. ' : '') +
        (reading ? 'Episode ' + e.id + ' · ' + reading.detail : 'No matching conformal ring join measurement.') };
  }
  if (sym.has('uhp-repeat')) {
    const e = ctx.best;
    const reading = jetReadingVisible(e) && distance(e, ctx.t, config) <= 30000 &&
      (!c.actHint || matchesAction(e, c)) && uhpFoldReading(e);
    // A geometry probe supplies a lead only. A blank image or an
    // unrelated pop cannot stand in for missing copies at the edges.
    return { caught: reading?.review && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the missing repeats. ' : '') +
        (reading ? 'Episode ' + e.id + ' · ' + reading.detail : 'No matching half-plane edge fold measurement.') };
  }
  if (sym.has('jets-fringe')) {
    const e = ctx.best;
    const matches = jetReadingVisible(e) && distance(e, ctx.t, config) <= 30000 &&
      (!c.actHint || matchesAction(e, c)) && (!c.fringeZoom || fringeScale(e) === c.fringeZoom);
    const reading = matches && fringeReading(e), bands = matches && bandReading(e);
    const detail = reading || bands ? 'Episode ' + e.id + ' · ' +
      (reading?.detail ?? 'Two-pixel ridges unmeasured') + '. ' + (bands?.detail ?? 'Wider bands unmeasured') + '.'
      : 'No matching pre-bloom ridge measurement for this Jets view. Fringing is unmeasured.';
    return { caught: reading?.signal && !c.meterMissedClaim ? 'partly' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the fringing. ' : '') + detail };
  }
  if (sym.has('jets-background')) {
    const e = ctx.best;
    const reading = jetReadingVisible(e) && (!c.actHint || matchesAction(e, c)) &&
      distance(e, ctx.t, config) <= 30000 && backgroundReading(e);
    return { caught: reading && groundReading(e)?.signal && !c.meterMissedClaim ? 'partly' : 'no', why: reading ? `Episode ${e.id} · ${reading}.`
      : 'No matching Jets brightness sample. Skips, ghosts and blank-screen alerts cannot identify the background shade.' };
  }
  if (sym.has('generator-visibility')) {
    const e = ctx.best;
    const evidence = active(e) && (!c.actHint || matchesAction(e, c)) && generatorReading(e);
    // A paint command is not proof a mark reached the display. Zero
    // commands is legitimate when every generator faces away.
    return { caught: 'no', why: (evidence || 'No generator draw samples for this gesture.') +
      ' Check which marks faced the camera and compare with the visible image. Empty draws and ghost alerts cannot establish disappearance.' };
  }
  if (sym.has('tc-tab-jump')) {
    const e = ctx.best;
    const reading = visibleReading(e) && !e.surfaceMixed && distance(e, ctx.t, config) <= 30000 &&
      !telemetry.countedSkips(e, config).whole && tabReading(e);
    const detail = reading ? 'Episode ' + e.id + ' · ' + reading.detail + '.'
      : 'No matching Time + Color tab position measurement. Frame skips and picture pops cannot establish a tab shift.';
    return { caught: reading?.signal && !c.meterMissedClaim ? 'yes' : 'no',
      why: (c.meterMissedClaim ? 'He says the meter missed the shift. ' : '') + detail };
  }
  if (sym.has('tc-discrepancy')) {
    const e = ctx.best;
    const ink = jetReadingVisible(e) && e.jetMotion?.tcInk;
    const reading = !ink ? 'This recording has no Time + Color dye comparisons.'
      : !ink.delayed ? 'This recording has no delayed dye comparisons.'
      : 'The delayed dye comparisons are approximate. Mixed colors can contribute to the error.';
    return { caught: 'no', why: reading + ' Verify the reported discrepancy against images of matching copies at the assigned time offset. Frame skips cannot establish it.' };
  }
  if (sym.has('simulation-speed')) {
    const e = ctx.best;
    const why = ['The report concerns motion inside the simulation.'];
    if (e && active(e)) {
      why.push('Episode ' + e.id + ' recorded ' + plural(countedOf(e), 'skip') + ' in ' + plural(framesOf(e), 'frame') + '.');
      const load = e.loadContext;
      if (loadGroup(load) !== 'unknown') why.push('Peak CPU pressure was ' + load.cpuPeak + '.');
    }
    const motion = jetReadingVisible(e) && e.jetMotion;
    if (!motion) {
      why.push('Frame and input timing cannot establish how fast the fluid moved. The recording lacks simulated time and dye displacement.');
    } else {
      const { parent, zoom, dye } = jetRates(motion);
      if (parent == null) why.push('The solver speed was unmeasured.');
      if (motion.childFrames && zoom == null) why.push('The zoom solver speed was unmeasured.');
      if (dye == null) why.push('The dye speed was unmeasured with the camera fixed.');
      if (motion.solver === 'mixed') why.push('Repeat with one solver at a time.');
      if (parent != null || zoom != null || dye != null) {
        why.push('Judging the reported speed requires a reference run with the same settings.');
      }
    }
    return { caught: 'no', why: why.join(' ') };
  }
  if (c.overcount && !c.meterMissedClaim) {
    const best = ctx.best;
    const parts = ['He saw ' + c.overcount + ' less often than the meter reported.'];
    if (c.overcount === 'skips' && best && active(best)) {
      parts.push('Episode ' + best.id + ' recorded ' + plural(countedOf(best), 'skip') + ' in ' + plural(framesOf(best), 'frame') + '.');
      const gpu = best.causes?.gpu;
      if (gpu > 0 && gpu <= countedOf(best) && gpu === best.skipBy?.gpuBackpressure) {
        parts.push('The tracker attributed ' + gpu + ' to GPU work.');
      }
      if (best.by === 'handover') parts.push('Handover timing cannot confirm what appeared on screen.');
    }
    return { caught: 'partly', why: parts.join(' ') };
  }
  if (sym.has('meter-false-alarm')) {
    const counted = sumOf(pool, countedOf);
    if (counted > 0) {
      const top = [...pool].sort((x, y) => countedOf(y) - countedOf(x))[0];
      return { caught: 'yes', why: `the meter counted ${plural(counted, 'skip')} on ${name}, most (${countedOf(top)}) in ${viewOf(top) || 'a view with no name'} at ${hhmm(top.ts, config)}; he says he did not see them` };
    }
    return { caught: 'no', why: `0 skips in ${frames}: the skips he says the meter shows are not in the telemetry` };
  }
  if (c.category === 'jerk' || c.category === 'visual') {
    const checks = [];
    const { jerk, fams, blind, playJump, artifact } = motionChecks(c);
    const play = (playJump || jerk) && c.actHint === 'play' && matchingReplay(pool, ctx, c) &&
      (ctx.best.act === 'play' || (!ctx.best.act && ctx.best.playing)) ? ctx.best : null;
    // The same picture can have several Play runs inside one note window.
    // A stall in the earlier one cannot settle a later counter complaint.
    if (jerk) {
      const result = jerkCheck(play ? [play] : pool, ctx2, c);
      if (play && result.caught === 'no' && !countedOf(play)) result.text = 'No jerk anomaly matched this Play recording';
      checks.push(result);
    }
    for (const f of fams) {
      if (playJump) {
        const camera = playJumpCheck(play, c.symptoms);
        if (!checks.some(check => check.text === camera.text)) checks.push(camera);
        continue;
      }
      if (artifact) {
        checks.push(artifactEvidence(c, ctx));
        continue;
      }
      const sample = ctx.readings[f] ?? pool;
      const result = visualCheck(f, sample, ctx2);
      if (f === 'ghost' && ctx.best && sample.some(e => e.id === ctx.best.id)) {
        const marks = generatorReading(ctx.best);
        if (marks) result.text += '. ' + marks;
      }
      checks.push(result);
    }
    for (const w of blind) checks.push(w === UNWATCHED.drift && c.panSource
      ? panCheck(ctx.tentative ? pool : there, c.panSource)
      : { caught: 'no', text: `no detector looks for ${w}` });
    const evidence = { otherJerk: checks.find(x => x.otherJerk)?.otherJerk,
      popEvidence: checks.map(x => x.popEvidence).filter(Boolean) };
    const texts = checks.map((x) => x.text);
    // Coverage belongs to the selected gesture, including when the user
    // explicitly says a detector missed it. It cannot change that verdict.
    const best = ctx.best;
    const coverage = fams.some(f => f === 'figure' || f === 'pops') && figureReading(best) &&
      viewMatch(best, c.viewParts) === Object.values(c.viewParts).filter(Boolean).length &&
      (!c.actHint || matchesAction(best, c)) ? `Episode ${best.id} · ${figureComparisons(best)}` : '';
    if (coverage) texts.push(coverage);
    if (play) texts.push(playContext(play));
    const counter = (c.actHint === 'play' ? play : jerk) && active(best) && visibleReading(best) && best.skipMeter &&
      (!c.actHint || matchesAction(best, c)) && (c.meterMissedClaim || best.skipMeter.writes ||
        best.skipMeter.pendingMs != null || best.skipMeter.carriedWaitMs != null)
      ? `Episode ${best.id} at flush · ${describeSkipMeter(best.skipMeter)}. Canvas timing ends at submission.` : '';
    if (counter) texts.push(counter);
    // what the window held, after a miss (caughtJerk's words already give the frames)
    const tail = jerk ? where : frames;
    // His word that the meter missed it stands, whatever the window holds: the window spans minutes of other moments,
    // and he was looking at the meter when he spoke. A miss, and a detector bug.
    if (c.meterMissedClaim) {
      const said = `he says the meter ${sym.has('meter-missed-some') ? 'caught only some of it' : 'did not show it'}: a detector bug`;
      if (play) return { ...evidence, caught: 'no', why: [said, ...texts].map(t => t.endsWith('.') ? t : t + '.').join(' ') };
      const seen = checks.filter((x) => x.caught !== 'no').map((x) => x.text);
      if (coverage && seen.length) seen.push(coverage);
      if (counter && seen.length) seen.push(counter);
      return { ...evidence, caught: 'no', why: seen.length ? `${said}; around it: ${unattended}${seen.join('; ')}` : `${said}, and the telemetry agrees: ${unattended}${texts.join('; ')}; ${tail}` };
    }
    if (checks.length && checks.every((x) => x.caught === 'yes')) return { ...evidence, caught: 'yes', why: `${unattended}${texts.join('; ')}` };
    if (checks.some((x) => x.caught !== 'no')) return { ...evidence, caught: 'partly', why: `${unattended}${texts.join('; ')}`,
      ...(checks.some(x => x.timingLead) && { timingLead: true }) };
    return { ...evidence, caught: 'no', why: `${unattended}${texts.length ? texts.join('; ') : 'nothing in the telemetry looks for this'}; ${tail}` };
  }
  // ui / math / feature / other: no instrument looks for them, unless an anomaly matches (a dead click for a control
  // that does nothing)
  if (c.category === 'ui' && (sym.has('dead-control') || sym.has('button'))) {
    const dead = devEps.find((e) => /dead-click/.test(`${e.act || ''} ${(e.acts || []).join(' ')} ${anomKinds(e).join(' ')}`));
    if (dead) return { caught: 'yes', why: `a dead click in ${viewOf(dead) || 'a view with no name'} on ${name} at ${hhmm(dead.ts, config)}` };
  }
  const what = { ui: 'UI problems', math: 'mathematical errors', feature: 'missing features', other: 'this' }[c.category] || 'this';
  return { caught: 'no', why: `no instrument looks for ${what}; ${where}` };
}

function distance(e, t, config) {
  const [s, f] = span(e, config);
  return t < s ? s - t : t > f ? t - f : 0;
}

// the episode nearest the note: time first; one he was not there for (telemetry's `attended`) counts as 10 min further,
// so a device that only played or idled is never chosen over one he had his hands on; one doing what he said he was
// doing as 30 s nearer; then the one with more frames
// The static sheet has its own draw counter. It can be inspected
// without advancing the clock used to count animation frames.
const activeFor = (e, c) => active(e) || (visibleReading(e) &&
  ((c.symptoms?.includes('unfold-seams') && unfoldView(e)) || (c.symptoms?.includes('riemann-pole') && poleView(e))));
function rank(e, t, c) {
  // Overlap admits an episode to the window. Rank by the end, as the note reader does.
  // Otherwise a long episode opening just before he spoke beats the one that just ended.
  let d = Math.abs(e.ts - t) + (activeFor(e, c) ? 0 : 10 * MIN);
  // A gesture can also appear as incidental context (a cut followed by
  // a slider change). Prefer the same gesture as the primary action.
  // Native rotation and pinch can share a gesture. If both include
  // an actual turn, choose the closer recording even if pinch led it.
  if (c.actHint === 'rotate' && recordedTurn(e)) d -= 45_000;
  else if (matchesAction(e, c)) d -= matchesAction(e, c, true) ? 30_000 : 15_000;
  return d;
}
function byRank(t, c) {
  return (a, b) => rank(a, t, c) - rank(b, t, c) || framesOf(b) - framesOf(a);
}

// A turn is stronger evidence of rotation than a drag. The word
// "return" in a tab lifecycle event is unrelated to rotation.
export function recordedTurn(e, primary = false) {
  return [e.act, ...(primary ? [] : e.acts || [])].some(a => /\bturn\b/.test(a));
}

export function matchesAction(e, c, primary = false) {
  if (c.release) return matchesRelease(e, c.release, primary);
  if (c.actHint === 'tc-tab') return e.act === 'tc-tab' ||
    (!primary && (e.acts?.includes('tc-tab') || !!tabReading(e)));
  if (c.panSource) return matchesPan(e, c.panSource, primary);
  if (!c.actHint) return false;
  if (c.actHint === 'play' && c.symptoms?.includes('disc-rim-gap'))
    return e.act === 'play' || (!primary && e.acts?.includes('play'));
  if (c.ringPlay && c.actHint === 'play') return e.act === 'play' || (!e.act && e.playing === true);
  const acts = primary ? e.act : [e.act, ...(e.acts || [])].join(' ');
  return ACT_MATCH[c.actHint]?.test(acts) || (c.actHint === 'play' && e.playing && (!primary || !e.act));
}

// A visible window can receive wheel/turn input without focus. A directly
// named gesture that ended within five seconds of the note gives a replay
// candidate. Keep it out of attended scores and qualify its evidence.
function visibleInputAtNote(eps, c, browser, t) {
  if (!browser || !c.viewParts.sig || !['rotate', 'scroll', 'zoom'].includes(c.actHint)) return null;
  const wanted = Object.values(c.viewParts).filter(Boolean).length;
  const same = eps.filter(e => telemetry.browserOf(e) === browser && viewMatch(e, c.viewParts) === wanted &&
    Math.abs(t - e.ts) <= 5000 && matchesAction(e, c, true));
  if (same.some(active)) return null;
  const hand = same.filter(e => e.focused === false && e.hidden === false && e.sleep === false &&
    e.hand === true && framesOf(e) > 0 && (c.actHint !== 'rotate' || recordedTurn(e, true)));
  if (!hand.length || new Set(hand.map(e => e.sess)).size !== 1) return null;
  return hand.sort((a, b) => Math.abs(t - a.ts) - Math.abs(t - b.ts))[0];
}

function browserHint(text) {
  const named = ['Safari', 'Chrome', 'Firefox'].filter(name => new RegExp('\\b' + name + '\\b', 'i').test(text));
  return named.length === 1 ? named[0] : null;
}

// Only one corroborated Safari session can stand in for a privacy-sized Mac window. A nearby
// follow-up about the same active session can use it too. Do not change the owner list or
// historical device rates, and never pass a raw session or device ID to the report.
function notePool(joined, c, browser, config, confirmed, ts) {
  const own = joined.filter(e => isHis(e, config) && (!browser || telemetry.browserOf(e) === browser));
  if ((browser && browser !== 'Safari') || (c.deviceHints.length && !c.deviceHints.includes('m5'))) return own;
  const mac = joined.filter(e => e.sess && telemetry.privacySizedSafari(e, config));
  if (!mac.length) return own;
  const required = Object.values(c.viewParts).filter(Boolean).length;
  const matches = e => active(e) && viewMatch(e, c.viewParts) === required && (!c.actHint || matchesAction(e, c));
  if (own.some(matches)) return own;
  const explicit = browser === 'Safari' && c.viewParts.sig && c.actHint;
  const sessions = new Set(mac.filter(e => matches(e) && (explicit ||
    ((required || c.actHint) && ts - confirmed.get(e.sess) <= prep(config).before))).map(e => e.sess));
  if (sessions.size !== 1) return own;
  const [session] = sessions;
  if (explicit) confirmed.set(session, ts);
  return [...own, ...mac.filter(e => e.sess === session).map(e => ({ ...e, devKey: 'm5', inferred: true }))];
}

// The sphere renderer identifies three cones (or three mirror corners) by
// family and, for 22n, by n. Never permute an arbitrary Conway signature or
// move a cone across a mirror. Keep his spelling in hints and the actual one
// in the URL. This check runs after the device and time window have been set.
function sphericalTriple(sig) {
  const text = sigKey(sig);
  if (!/^\*?[2-9]{3}$/.test(text)) return null;
  const group = SIGNATURE?.classifySignature(text);
  return group?.kind === 'S' ? group.family + '/' + (group.n ?? '') : null;
}

function namedSphere({ sig, chart }, deviceSure) {
  return deviceSure && ['globe', 'stereo', 'peirce', 'projdisc', 'lambert'].includes(chart)
    ? sphericalTriple(sig) : null;
}

// These similarities suggest a recording to inspect. They never change the
// dictated signature or let a different picture supply the meter verdict.
function signatureClue(e, c, text) {
  const heard = sigKey(c.viewParts.sig), actual = sigKey(e.sig);
  if (!heard || heard === actual) return null;
  if (/^[2-9]{3,}$/.test(heard) && actual === '*' + heard) return 'extra mirror in the episode';
  const afterStar = /\bstar\s+to\s+(\w+)/i.exec(text);
  if (c.viewParts.print && /^[2-9]+\*$/.test(heard) && afterStar && firstOf(PRINT_RULES, afterStar[1]) === c.viewParts.print &&
      (actual === heard + '2' || actual === heard + '22')) return 'possible spoken two after star';
  // One already repeated digit may have been shortened. All other
  // positions, including the side of the mirror, must agree exactly.
  if (/^[2-9*]+$/.test(heard) && actual.length > heard.length) {
    for (const run of heard.matchAll(/([2-9])\1+/g)) {
      const i = run.index;
      if (actual === heard.slice(0, i) + run[1].repeat(actual.length - heard.length) + heard.slice(i))
        return 'more repeated digits in the episode';
    }
  }
  const family = namedSphere({ sig: heard, chart: e.chart }, true);
  if (family && sphericalTriple(actual) === family) return 'same spherical group, different order';
  return null;
}

// Use a narrower window than the note join. Require a single attended
// view and session close to speech. Ignore idle tabs and unrelated turns.
function nearbyEpisode(pool, c, n, config, model) {
  if (!c.viewParts.sig || c.settled.length || c.qualityComparison) return null;
  const turn = c.symptoms.includes('surface-alias');
  const cut = c.symptoms.includes('label-jump') && /\bcut\b/i.test(n.text);
  const eligible = pool.filter(e => active(e) && visibleReading(e) && !e.surfaceMixed && !e.inferred &&
    prep(config).keys.has(e.devKey) && (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) &&
    (!model || e.devModel === model) && Math.abs(e.ts - n.ts) <= 30000 && distance(e, n.ts, config) <= 5000 &&
    /^[a-f0-9]{7,40}$/i.test(e.build) && e.print && e.chart && telemetry.browserOf(e) && Number.isSafeInteger(e.id) && e.id > 0 &&
    (turn ? recordedTurn(e) && surfaceOf(e) === 'figure' : c.actHint ? matchesAction(e, c) : e.hand === true) &&
    (!cut || e.decomposing) && matchesNamedView(e, { ...c.viewParts, sig: null }, false));
  const near = eligible.filter(e => signatureClue(e, c, n.text));
  const first = near.sort((a, b) => Math.abs(a.ts - n.ts) - Math.abs(b.ts - n.ts) || a.id - b.id)[0];
  if (!first || (turn ? eligible : near).some(e => e.devKey !== first.devKey || e.devModel !== first.devModel ||
    telemetry.browserOf(e) !== telemetry.browserOf(first) || e.sess !== first.sess || e.pageKey !== first.pageKey ||
    e.build !== first.build || e.sig !== first.sig || e.print !== first.print || e.chart !== first.chart ||
    e.mode !== first.mode || !sameSurface(e, first))) return null;
  const { id, ts, sig, print, chart, build, act, frames, skips, pops, devKey } = first;
  return { id, ts, sig, print, chart, build, act, frames, skips, pops, devKey,
    browser: telemetry.browserOf(first), reason: signatureClue(first, c, n.text) };
}

// A nearby replay can help diagnose a complaint even if its view differs.
// A meter comparison must satisfy every named part, including a correction.
export function matchesNamedView(e, parts, deviceSure) {
  if (viewMatch(e, parts) === Object.values(parts).filter(Boolean).length) return true;
  const family = namedSphere(parts, deviceSure);
  return !!family && active(e) && e.chart === parts.chart && (!parts.print || e.print === parts.print)
    && sphericalTriple(e.sig) === family;
}

function namedViewEpisodes(episodes, c) {
  const { sig, print } = c.viewParts;
  const pointer = ['pointer', 'drag', 'wheel'].includes(c.actHint);
  // A hand can turn the same ring while Play is off. Do not use the
  // hand's skips when the only clue to the motion is a spinning ring.
  if (c.ringPlay && c.viewParts.chart === 'ring') {
    episodes = episodes.filter(e => active(e) && matchesAction(e, c, true));
  }
  if (c.settled.length) {
    const required = Object.values(c.viewParts).filter(Boolean).length;
    episodes = episodes.filter(e => viewMatch(e, c.viewParts) === required &&
      (active(e) || c.settled.some(key => settledFor(e, c, key))));
  }
  if (c.panSource || pointer) {
    const required = Object.values(c.viewParts).filter(Boolean).length;
    episodes = episodes.filter(e => (!pointer || active(e)) && viewMatch(e, c.viewParts) === required && matchesAction(e, c));
  }
  if (c.symptoms.includes('disc-rim-gap')) {
    // Motion can occupy only part of a menu or multi-gesture episode.
    // The gap anomaly itself was measured while the picture moved.
    return episodes.filter(e => active(e) && visibleReading(e) && rimView(e)
      && (!sig || sigKey(e.sig) === sigKey(sig)) && (!print || e.print === print)
      && (!c.actHint || matchesAction(e, c))
      && (e.playing || rimHit(e) ||
        [e.act, ...(e.acts || [])].some(a => /^(?:turn|drag|wheel|coast|fling|pinch|zoom|zoom-pinch|play)$/.test(a))));
  }
  if (!namedSphere(c.viewParts, c.deviceSure)) return episodes;
  return episodes.filter(e => matchesNamedView(e, c.viewParts, c.deviceSure));
}

function viewMatch(e, parts) {
  let n = 0;
  if (parts.sig && sigKey(parts.sig) === sigKey(e.sig)) n++;
  if (parts.print && parts.print === e.print) n++;
  // "Projective" names proj on the plane and projdisc on a sphere.
  // The slow × Jets report named the chart without a signature.
  if (parts.chart && (parts.chart === e.chart || (parts.chart === '3D' && surfaceOf(e)) ||
      (parts.chart === 'proj' && e.chart === 'projdisc' && e.sig && SIGNATURE?.classifySignature(e.sig)?.kind === 'S'))) n++;
  return n;
}

// The device he was looking at when he named none: one he was there for (an attended episode in the window) before one
// he was not; then the one that showed the view he named (most of its parts: signature, print, chart); then the one
// whose episode is nearest the note (rank). Two devices both in his hands at once are common (the iPad in his hand, the
// M5's spacesheep tab drawing beside it), and his words name the picture more often than the device.
function pickDevice(byDev, t, c) {
  const order = byRank(t, c);
  let best = null;
  for (const [k, list] of byDev) {
    const there = list.filter(e => activeFor(e, c) || c.settled.some(key => settledFor(e, c, key)));
    const pool = there.length ? there : list;
    const cand = { k, there: there.length > 0, match: Math.max(0, ...pool.map((e) => viewMatch(e, c.viewParts))), top: [...pool].sort(order)[0] };
    if (!best || (cand.there !== best.there ? cand.there : cand.match !== best.match ? cand.match > best.match : order(cand.top, best.top) < 0)) best = cand;
  }
  return best.k;
}

// note.buildLag from lib/builds.mjs's resolveBuilds: {onMain, commitsBehind, hoursBehind} of the note's build (and
// `known`, when it says whether main's history has the build at all); null with no build or no answer for it. The
// answer is keyed by the build as the telemetry gave it; one keyed otherwise is searched by the bare id ('ac1f7bc4' of
// 'ac1f7bc4@20261207-1705') or a sha it begins.
function buildLagOf(build, builds) {
  if (!build || !builds || typeof builds !== 'object' || BUILDS?.dirtyBuild?.(build)) return null;
  let r = builds[build];
  if (!r) {
    const id = String(build).trim().split('@')[0].toLowerCase();
    r = /^[0-9a-f]{4,40}$/.test(id)
      ? Object.values(builds).find((v) => v && typeof v === 'object' && (v.id === id || (typeof v.sha === 'string' && v.sha.startsWith(id))))
      : null;
  }
  if (!r || typeof r !== 'object') return null;
  const lag = { onMain: r.onMain ?? null, commitsBehind: r.commitsBehind ?? null, hoursBehind: r.hoursBehind ?? null };
  if ('known' in r) lag.known = r.known;
  return lag;
}

const teleSig = (s) => (s ? String(s).replace(/∗/g, '*') : null);

// ---- the note's telemetry block, as REQUESTS.md keeps it

// The wall clock of a zone, to the second: {y, mo, d, h, mi, s}.
function zonedOf(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
}
// A slim episode in the collector's own shape, as tools/lib/notes-telemetry.mjs reads it. The page is the collector's
// word for it: 'orbiflow' for the headline page's episodes (lib/pages.mjs), 'cut' for the old page's.
export function collectorShape(e, config) {
  const head = primaryPage(config)?.key;
  const page = e.pageKey ? (e.pageKey === head ? 'orbiflow' : 'cut') : (e.pageSaid || '');
  const [spStart] = Number.isFinite(e.ts) ? span(e, config) : [null];
  const rawStart = Number(e.start) > 0 && (!Number.isFinite(e.ts) || Number(e.start) <= e.ts) ? Number(e.start) : null;
  const clampedStart = rawStart !== null && spStart !== null ? Math.max(rawStart, spStart) : rawStart;
  const rawDur = Math.max(0, Number(e.dur) || 0);
  const spanDur = spStart !== null && Number.isFinite(e.ts) ? Math.max(0, e.ts - spStart) : null;
  const clampedDur = clampedStart !== null && Number.isFinite(e.ts)
    ? Math.max(0, e.ts - clampedStart)
    : (spanDur !== null ? Math.min(rawDur, spanDur) : rawDur);
  const gpuMetrics = {};
  if (Number.isFinite(e.gpuQMax)) gpuMetrics.gpuQueueMsMax = e.gpuQMax;
  if (typeof e.timerSupported === 'boolean') gpuMetrics.timerSupported = e.timerSupported;
  if (Number.isFinite(e.gpuP95)) gpuMetrics.gpuMsP95 = e.gpuP95;
  return {
    id: e.id, ts: e.ts, durationMs: clampedDur, episodeStartTs: clampedStart,
    deviceLabel: e.dev || e.devKey || '?', buildId: e.build || 'untagged', host: e.host || '?', origin: '', page,
    vp: e.vp || '', gpu: e.gpu || '',
    sig: e.sig || '?', print: e.print || '?', chart: e.chart || '?', frames: Number(e.frames) || 0, skips: Number(e.skips) || 0,
    pops: Number(e.pops) || 0, ghostMax: Number(e.ghost) || 0, fidWorstGrade: e.fid || '', fidGrade: e.fidGrade || '',
    ...NOTES_TELEMETRY?.noteEvidence?.(e),
    // Slowness / stall / onset / WebKit fields for upgraded formatNote()
    ...(Number.isFinite(e.fps) ? { fps: e.fps } : {}),
    ...(Number.isFinite(e.fpsMotion) ? { fpsMotion: e.fpsMotion } : {}),
    ...(Number.isFinite(e.min1sFps) ? { min1sFps: e.min1sFps } : {}),
    ...(Number.isFinite(e.hz) ? { hz: e.hz } : {}),
    ...(Number.isFinite(e.drawHz) ? { drawHz: e.drawHz } : {}),
    ...(Number.isFinite(e.pacerDiv) ? { pacerDiv: e.pacerDiv } : {}),
    ...(Number.isFinite(e.intP95) ? { intervalP95Ms: e.intP95 } : {}),
    ...(Number.isFinite(e.intMax) ? { intervalWorstMs: e.intMax } : {}),
    ...(Number.isFinite(e.workMax) ? { frameWorkMaxMs: e.workMax } : {}),
    ...(Number.isFinite(e.hoMax) ? { handoverMaxMs: e.hoMax } : {}),
    ...(Object.keys(gpuMetrics).length ? { gpuMetrics } : {}),
    ...(e.jetMotion ? { jetMotion: e.jetMotion } : {}),
    ...(e.generatorMarks ? { generatorMarks: e.generatorMarks, ghostFrames: e.ghostFrames,
      ghostSamples: e.ghostSamples, ghostLostDetail: e.ghostLostDetail } : {}),
    ...(Number.isFinite(e.slowF) && e.slowF > 0 ? { slowFrames: e.slowF } : {}),
    ...(Number.isFinite(e.verySlowF) ? { verySlowFrames: e.verySlowF } : {}),
    ...(Number.isFinite(e.stallCount) && e.stallCount > 0 ? { stallCount: e.stallCount } : {}),
    ...(Number.isFinite(e.onsetSkips) && e.onsetSkips > 0 ? { onsetSkips: e.onsetSkips } : {}),
    ...(Number.isFinite(e.onsetWorstMs) && e.onsetWorstMs > 0 ? { onsetWorstMs: e.onsetWorstMs } : {}),
    ...(Number.isFinite(e.webkitBegunLate) && e.webkitBegunLate > 0 ? { webkitBegunLate: e.webkitBegunLate } : {}),
    ...(Number.isFinite(e.maxStallMs) && e.maxStallMs > 0 ? { maxStallMs: e.maxStallMs } : {}),
    ...(Array.isArray(e.anom) && e.anom.length ? { anomalies: e.anom.map((k) => ({ kind: k })) } : {}),
    // (a zoom the store did not keep is left out: summarize reads Number(null) as a zoom of 0)
    primaryAction: e.act || '', zoom: Number.isFinite(e.zoom) ? e.zoom : undefined, canvasPx: e.canvasPx || null, urlHash: e.url || '',
  };
}
// The REQUESTS.md block for a note (orbiflow AGENTS.md: "Link every note with its telemetry before you act on it"),
// from the local store's episodes: the time, his words, the views of the four minutes each side, the nearest episode,
// the address of his view and the command that replays it. Null outside orbiflow's tree or with no time.
export function telemetryBlock(note, slimEpisodes = [], config, replay = undefined) {
  const NT = NOTES_TELEMETRY;
  if (!NT?.formatNote || !NT?.summarize || !NT?.windowOf || !Number.isFinite(note?.ts)) return null;
  const tz = config?.day?.tz ?? NT.DEFAULT_TZ;
  const at = zonedOf(note.ts, tz);
  const n = { ...at, text: String(note.text ?? ''), clipped: false };
  const padSec = NT.DEFAULT_PAD_SEC ?? 240;
  const win = NT.windowOf(n, { padSec, tz });
  const eps = (slimEpisodes || []).filter((e) => Number.isFinite(e?.ts) && e.ts >= win.from - 86_400_000 && e.ts <= win.to + 86_400_000 && telemetry.isUserEpisode(e))
    .map((e) => collectorShape(e, config));
  const named = typeof NT.devicesNamed === 'function' ? NT.devicesNamed(n.text) : [];
  const summary = NT.summarize(eps, win, { named });
  // Keep every group in the four-minute block, but never recommend an unrelated replay.
  // The scoring window can start earlier, so the chosen episode may be outside this block.
  if (replay !== undefined) summary.nearest = replay == null ? null : NT.summarize(eps.filter(e => e.id === replay), win).nearest;
  const whose = (build, page) => (page === 'orbiflow' ? ' (Orbiflow)' : page === 'cut' ? ' (the old page)' : '');
  return NT.formatNote(n, summary, { tz, padSec, win, buildNote: whose }).trimEnd();
}

// joinNotes(notes, slimEpisodes, config, opts) -> Note[] (CONTRACT.md). Only notes about the page (isPageNote) are kept
// and classified; each is joined to the episodes whose span [ts - dur, ts] overlaps [t - beforeMin, t + afterMin]. The
// note's device is the one he named when it sent an episode then, else the device of the joined episode nearest t (one
// he was there for before one he was not); its view, build and page address come from the best episode of that device
// (the one matching the view he named, then the nearest), and `caught` from that device's episodes he was there for
// (all of them, saying so, when there was none). When he names one device and it sent nothing then, his word stands:
// the note stays on that device as 'no-telemetry', so a complaint about the iPad never lands on the M5's tile. A jerk or
// visual note in which he says the meter did not show what he saw is 'no' whatever the window holds, with
// `detectorBug: true`.
//
// opts (all optional): `baselines` (lib/baselines.mjs's computeBaselines over seven days; else over these episodes),
// `visualBaselines` (visualBaselines() over seven days; else over these episodes), `builds` (lib/builds.mjs's
// resolveBuilds answer, for buildLag), `caughtJerk` (in place of lib/baselines.mjs's, for tests).
// A Note beyond the contract: `hints` ({device, view, act}: what his words said), `viewParts` ({sig, print, chart}, the
// signature spelt as the telemetry spells it), `url` (the page's address of the best episode), `buildLag`,
// `meterMissedClaim` (his words say the meter missed it) and `detectorBug` (a jerk or visual note with that claim).
// `opts.reach` (ms): where the store stops (run.mjs storeReaches). A note whose window ends after it is not judged from
// what the store lacks: `afterReach: true`, caught 'no-telemetry' with "after the store's reach (17:48): not judged
// yet", never "no telemetry from your devices", and never a miss the later rows could still answer (review F2).
export function joinNotes(notes = [], slimEpisodes = [], config, opts = {}) {
  const eps = withGhosts(withAttended(slimEpisodes, config)).filter((e) => Number.isFinite(e?.ts)).sort((a, b) => a.ts - b.ts);
  const reach = Number.isFinite(opts.reach) ? Number(opts.reach) : null;
  const ctx0 = {
    config,
    baselines: opts.baselines ?? jerkBaselines(eps, config),
    vis: opts.visualBaselines ?? visualBaselines(eps, config),
    caughtJerk: opts.caughtJerk ?? BASELINES?.caughtJerk ?? ruleCaughtJerk,
  };
  const out = [];
  const confirmed = new Map();
  // Keep both transcriptions, in time order. An explicit correction
  // immediately after a note can replace its chart for the replay.
  // Do not cross an intervening clip, even one for another project.
  const corrections = new Map();
  // Typed reports have their own provenance. They cannot import a preceding
  // clip, interrupt a spoken correction, or establish the owner of a session.
  const typed = (notes || []).filter(n => n?.source === 'typed' && Number.isFinite(n.ts));
  const spoken = (notes || []).filter(n => n?.source !== 'typed');
  const ordered = spoken.filter(n => Number.isFinite(n?.ts)).sort((a, b) => a.ts - b.ts);
  for (let i = 1; i < ordered.length; i++) {
    const n = ordered[i], prev = ordered[i - 1];
    if (n.ts - prev.ts > BACK_LINK_MS || n.ts <= prev.ts) continue;
    if (!/\b(?:scratch that|correction|I meant|meant to say)\b/i.test(n.text) || !opensForPage(n.text)) continue;
    const replacement = classify(n.text);
    if (replacement.category === 'other' && replacement.viewParts.chart) corrections.set(prev, replacement);
  }
  for (const n of [...selectPageNotes(spoken, eps, config), ...typed]) {
    const direct = n.source === 'typed';
    const c = classifyReport(n, { joined: false });
    const tabSwitch = c.actHint === 'tc-tab';
    c.settled = tabSwitch ? [] : visualFamiliesOf(c.symptoms, false).fams.filter(k =>
      geometry[k] || (k === 'clip' && c.clip) || (k === 'blank' && c.symptoms.includes('blank')));
    const [a, b] = noteWindow(n, config);
    // Offline agreement checks also need a replay for expressly clean
    // pictures. Their labels must not change the daily complaint count.
    const problem = c.category === 'jerk' || c.category === 'visual' || !!opts.selectEvidence?.(n);
    const correction = problem && c.viewParts.chart && corrections.get(n);
    if (correction) {
      const chart = correction.viewParts.chart;
      c.viewParts.chart = chart === 'proj' && sphericalTriple(c.viewParts.sig) ? 'projdisc' : chart;
      c.viewHint = joinView(c.viewParts);
    }
    const model = problem && c.deviceHint === 'ipad' && namedTablet(n.text);
    const base = {
      id: n.id, ts: n.ts, pt: n.pt || pacific(n.ts, config), text: n.text, category: c.category, symptoms: c.symptoms,
      ...(direct && { source: 'typed', reportKind: c.category, pin: n.pin ?? null }),
      ...(c.requestedView && { requestedView: c.requestedView }),
      ...(model && { devModel: model }),
      hints: { device: c.deviceHint, view: c.viewHint, act: c.actHint },
      ...(c.surfaceView && { surfaceView: c.surfaceView }),
    };
    const flags = { meterMissedClaim: c.meterMissedClaim, detectorBug: c.meterMissedClaim && problem };
    // a request for a test to be built (his 16:12 note of Fri 11 Dec 2026 is one): what it names is what to look for,
    // not a fault he saw, so it is neither caught nor missed, and the page lists it with the requests (DESIGN-v3 §7)
    if (c.category === 'feature' && c.symptoms.includes('asks-for-a-test')) {
      out.push({
        ...base, devKey: c.deviceHint, view: c.viewHint,
        viewParts: { sig: teleSig(c.viewParts.sig), print: c.viewParts.print, chart: c.viewParts.chart }, url: null,
        build: null, buildLag: null, episodes: eps.filter((e) => overlaps(e, a, b, config) && isHis(e, config)).map((e) => e.id),
        caught: 'no', why: 'he asks for a test to be built: what it names is what to look for, not a fault he saw, so it is neither caught nor missed',
        request: true, ...flags,
      });
      continue;
    }
    // the REQUESTS.md block, for the fix queue (jerk and visual notes)
    const withBlock = (o) => {
      const rows = direct ? eps.filter(e => e.id === o.episodeId && o.episodeId != null) : eps;
      const block = problem && opts.block !== false && (!direct || rows.length)
        ? telemetryBlock(n, rows, config, o.episodeId ?? null) : null;
      return block ? { ...o, telemetry: block } : o;
    };
    // the store stops before the note's window ends: what it lacks may still come (review F2)
    const late = reach !== null && b > reach;
    const lateWhy = late ? `after the store's reach (${hhmm(reach, config)}): not judged yet` : null;
    // a note no telemetry speaks for: 'no-telemetry', unless he says the meter missed it (then his word makes it a miss)
    const unseen = (why0) => {
      const why = late ? lateWhy : why0;
      return {
        ...base, devKey: c.deviceHint, view: c.viewHint,
        viewParts: { sig: teleSig(c.viewParts.sig), print: c.viewParts.print, chart: c.viewParts.chart }, url: null,
        build: null, buildLag: null, episodes: [],
        ...(flags.detectorBug
          ? { caught: 'no', why: `he says the meter ${c.symptoms.includes('meter-missed-some') ? 'caught only some of it' : 'did not show it'}: a detector bug; ${why}` }
          : { caught: 'no-telemetry', why }),
        ...(late ? { afterReach: true } : {}),
        ...flags,
      };
    };
    let joined = eps.filter((e) => overlaps(e, a, b, config));
    // The legacy commas print shares the Commas menu entry. Resolve a
    // spoken label once, so replay, evidence and later checks use one ID.
    const oldCommas = c.viewParts.print === 'drops' && !PRINT_CODE.test(n.text)
      ? { ...c.viewParts, print: 'commas' } : null;
    if (direct) {
      const pin = n.pin;
      const matches = pin && Number.isSafeInteger(pin.id) && pin.id > 0 ? eps.filter(e => e.id === pin.id) : [];
      const e = matches.length === 1 && matches[0];
      // A wheel pan turns the disc. Only a pinned screenshot with its
      // matching camera position can identify that particular gesture.
      if (c.actHint === 'rotate' && c.symptoms.includes('jets-background') && e?.act === 'wheel' &&
          e.print === 'jets' && e.chart === 'disc' && !e.jetsZoomChanged && !e.wheelTiming?.some(w => w.route === 'zoom') &&
          param(e.url, 'v') && param(e.url, 'v') === param(n.text.match(/#k=[^\s)\]]+/)?.[0]?.replace(/[.,]+$/, ''), 'v'))
        c.actHint = base.hints.act = 'wheel';
      if (!e || !/^[a-f0-9]{7,40}$/.test(pin.build) || e.build !== pin.build || e.app !== 'orbiflow' ||
          (c.requestedView && !matchesRequestedView(e, c.requestedView)) ||
          (e.pageKey && e.pageKey !== 'orbiflow') ||
          !isHis(e, config) || e.host === 'local' || e.surfaceMixed || telemetry.countedSkips(e, config).whole ||
          distance(e, n.ts, config) > 30000 || !matchesNamedView(e, oldCommas && e.print === 'commas' ? oldCommas : c.viewParts, c.deviceSure) ||
          (c.deviceHints.length && !c.deviceHints.includes(e.devKey)) || (model && model !== e.devModel) ||
          (browserHint(n.text) && browserHint(n.text) !== telemetry.browserOf(e)) ||
          (c.surfaceView && surfaceOf(e) !== c.surfaceView) || (c.fringeZoom && fringeScale(e) !== c.fringeZoom) ||
          (c.actHint && !matchesAction(e, c))) {
        out.push(unseen(pin ? 'The cited episode could not be verified for this report' : 'No episode cited for this report'));
        continue;
      }
      if (!visibleReading(e)) {
        const missing = unseen('No attended measurement for this report');
        // A screenshot can come from a visible window without focus. The
        // exact hand gesture is useful for inspection only. Do not attach
        // its readings to agreement, pressure or later comparisons.
        if (e.focused === false && e.hidden === false && e.sleep === false && e.hand && e.frames > 0 &&
            !['hidden', 'idle-sleep', 'pagehide'].includes(e.reason) && c.actHint && matchesAction(e, c, true) &&
            distance(e, n.ts, config) <= 5000) {
          missing.inspection = { id: e.id, ts: e.ts, build: e.build };
          missing.why += '. The matching gesture was in an unfocused window. Inspect it separately.';
        }
        out.push(missing);
        continue;
      }
      joined = [e];
    }
    // A chart can be saved behind the Surface tab, just as a drawing
    // can be saved behind Pattern. Neither is evidence it was visible.
    const views = joined.filter(e => {
      if (!problem) return true;
      if (!allowsObservation(e, c.symptoms)) return false;
      if (c.clip?.pane && !allowsPane(e, c.clip.pane)) return false;
      const drawing = surfaceOf(e);
      if (c.surfaceView) return drawing === c.surfaceView;
      if (c.viewParts.chart === '3D') return !!drawing;
      if (c.viewParts.chart && surfaceOnly(e) && !c.settled.some(k => geometry[k])) return false;
      return true;
    });
    // only his devices speak for him: the page is public, and a stranger's episode says nothing of what he saw
    const browser = browserHint(n.text);
    let pool = direct ? views : notePool(views, c, browser, config, confirmed, n.ts);
    if (oldCommas) {
      // An attended recording of the menu print outranks a nearer old
      // one. A verified pin names just one recording.
      const recorded = parts => pool.some(e => active(e) && visibleReading(e) &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || e.devModel === model) &&
        matchesNamedView(e, parts, c.deviceSure) && (!c.actHint || matchesAction(e, c)));
      if (direct ? pool[0]?.print === 'commas' : !recorded(c.viewParts) && recorded(oldCommas)) {
        c.viewParts = oldCommas;
        c.viewHint = base.hints.view = joinView(oldCommas);
      }
    }
    if (problem && !pool.length && views.length !== joined.length) {
      const reason = paneUncertainty(joined[0]);
      const detail = reason && joined.every(e => paneUncertainty(e) === reason) ? '. ' + reason : '';
      out.push(withBlock(unseen('no recording of ' + (surfaceLabel(c) || c.viewHint || 'the named view') + ' in the visible pane' + detail)));
      continue;
    }
    if (correction) {
      pool = pool.filter(e => viewMatch(e, { chart: c.viewParts.chart }));
      if (!pool.length) {
        out.push(withBlock(unseen(`no recording in the corrected chart ${c.viewParts.chart}`)));
        continue;
      }
    }
    if (c.settled.some(k => geometry[k])) {
      // Choosing a nearby Pattern tab on the same surface would report
      // the sharpness of the wrong image, even on a different device.
      // In "O star-style" a repeated star can be lost to dictation.
      // Keep the spoken hint. Use a recording only if the signature
      // differs by that repeat alone and the actual Cut is unambiguous.
      const heard = sigKey(c.viewParts.sig);
      if (c.settled.includes('cutBand') && heard.endsWith('*') && /\bstar[- ]style\b/i.test(n.text)
          && !pool.some(e => sigKey(e.sig) === heard && surfaceView(e, 'cutBand'))) {
        const cuts = pool.filter(e => active(e) && (e.act === 'cut' || (e.act === 'cut-select' && e.acts?.includes('cut'))) && surfaceView(e, 'cutBand') &&
          (!c.deviceHints.length || c.deviceHints.includes(e.devKey)));
        if (cuts.length === 1 && sigKey(cuts[0].sig) === heard + '*') c.viewParts.sig = cuts[0].sig;
      }
      const { sig } = c.viewParts;
      // A handle count constrains the signature but leaves cones and mirrors open.
      pool = pool.filter(e => (!sig || sigKey(e.sig) === sigKey(sig)) &&
        (!c.handleCount || SIGNATURE?.parseSignature(e.sig)?.handles === c.handleCount) &&
        c.settled.some(k => geometry[k] && (active(e) ? surfaceView(e, k) : settledFor(e, c, k))));
      if (!pool.length) {
        out.push(withBlock(unseen(`no attended recording of ${c.viewHint || 'the shape'} in Surface or Unfold`)));
        continue;
      }
    }
    const window = `from ${hhmm(a, config)} to ${hhmm(b, config)}`;
    if (!pool.length) {
      const excluded = views.filter(e => isHis(e, config)).length;
      const others = browser && excluded ? ` (${plural(excluded, 'episode')} in another browser or with no browser recorded)`
        : joined.length ? ` (${plural(joined.length, 'episode')} could not be linked to your devices)` : '';
      out.push(withBlock(unseen(`no telemetry from your devices${browser ? ' in ' + browser : ''} ${window}${others}`)));
      continue;
    }
    if (c.release) {
      pool = pool.filter(e => active(e) && visibleReading(e) && !telemetry.countedSkips(e, config).whole &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || e.devModel === model) &&
        matchesNamedView(e, c.viewParts, c.deviceSure) && matchesRelease(e, c.release));
      if (!pool.length) {
        out.push(withBlock(unseen('no matching Pattern pan for the reported release')));
        continue;
      }
    }
    if (c.symptoms.includes('riemann-pole')) {
      pool = pool.filter(e => poleView(e) && visibleReading(e) && !telemetry.countedSkips(e, config).whole &&
        distance(e, n.ts, config) <= 30000 && matchesNamedView(e, c.viewParts, c.deviceSure) &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || model === e.devModel));
      if (!pool.length) {
        out.push(withBlock(unseen('no visible recording of the named Riemann sphere print')));
        continue;
      }
    }
    if (c.symptoms.includes('unfold-seams')) {
      // A report of the finished sheet should not attach to an earlier
      // click at the start of Unfold, or an unrelated later experiment.
      pool = pool.filter(e => unfoldView(e) && visibleReading(e) && !telemetry.countedSkips(e, config).whole &&
        distance(e, n.ts, config) <= 30000 && (!c.unfoldedResult || Number(param(e.url, 'unf')) === 1) &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || model === e.devModel) &&
        matchesNamedView(e, c.viewParts, c.deviceSure) && (!c.actHint || matchesAction(e, c)));
      if (!pool.length) {
        out.push(withBlock(unseen(c.unfoldedResult ? 'no visible recording of the finished Unfold view' :
          'no visible recording of the named Unfold view')));
        continue;
      }
    }
    if (c.symptoms.includes('ring-wrap')) {
      pool = pool.filter(e => ringWrapView(e) && jetReadingVisible(e) && !telemetry.countedSkips(e, config).whole &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || model === e.devModel) &&
        matchesNamedView(e, c.viewParts, c.deviceSure));
      if (!pool.length) {
        out.push(withBlock(unseen('no visible recording of the named conformal ring Jets or Fluid view')));
        continue;
      }
    }
    if (c.symptoms.includes('uhp-repeat')) {
      pool = pool.filter(e => uhpFoldView(e) && jetReadingVisible(e) &&
        !telemetry.countedSkips(e, config).whole && matchesNamedView(e, c.viewParts, c.deviceSure));
      if (!pool.length) {
        out.push(withBlock(unseen('no visible recording of the named half-plane Jets or Fluid view')));
        continue;
      }
    }
    if (c.symptoms.includes('jets-fringe')) {
      pool = pool.filter(e => e.print === 'jets' && jetReadingVisible(e) && !surfaceOnly(e) &&
        !telemetry.countedSkips(e, config).whole && matchesNamedView(e, c.viewParts, c.deviceSure) &&
        (!c.fringeZoom || fringeScale(e) === c.fringeZoom));
      if (!pool.length) {
        const scale = c.fringeZoom ? ' at zoom ×' + c.fringeZoom : '';
        out.push(withBlock(unseen('no visible recording of the named Jets view' + scale)));
        continue;
      }
    }
    // Tab switches can leave the picture entirely still. Prefer a visible
    // switch, including a zero-frame flush, to a nearby drawing. On older
    // builds retain the visit for inspection without claiming a switch.
    if (tabSwitch) {
      pool = pool.filter(e => visibleReading(e) && !e.surfaceMixed && !telemetry.countedSkips(e, config).whole &&
        (!c.deviceHints.length || c.deviceHints.includes(e.devKey)) && (!model || e.devModel === model) &&
        matchesNamedView(e, c.viewParts, c.deviceSure));
      if (!pool.length) {
        out.push(withBlock(unseen('no visible recording on the named device and view for this Time + Color switch')));
        continue;
      }
      const switches = pool.filter(e => distance(e, n.ts, config) <= 30000 && matchesAction(e, c));
      if (switches.length) pool = [switches.sort((a, b) => Math.abs(a.ts - n.ts) - Math.abs(b.ts - n.ts))[0]];
    }
    const rimGap = c.symptoms.includes('disc-rim-gap');
    const patternCheck = rimGap || c.symptoms.includes('figure-loss');
    const preferred = rows => {
      if (!patternCheck) return rows;
      const measured = rows.filter(e => rimGap ? rimPrint(e.print) : figureReading(e));
      return measured.length ? measured : rows;
    };
    if (!c.deviceHints.length && patternCheck) {
      // Pick across devices only after establishing the visible pane.
      // For an explicitly named device, leave its other recordings in
      // the window so that a missing measurement can be explained.
      const possible = namedViewEpisodes(pool, c);
      if (possible.length) pool = preferred(possible);
    }
    const byDev = new Map();
    for (const e of pool) {
      const k = devIdentity(e);
      if (!byDev.has(k)) byDev.set(k, []);
      byDev.get(k).push(e);
    }
    let dev = c.deviceHints.find((k) => byDev.has(k)) ?? null;
    if (!dev && c.deviceSure && c.deviceHint) {
      const others = [...byDev.entries()].map(([k, v]) => `${devName(k, v[0], config)} sent ${plural(v.length, 'episode')}`).join(', ');
      out.push(withBlock(unseen(`he named ${devName(c.deviceHint, null, config)}; it sent nothing ${window} (${others})`)));
      continue;
    }
    if (!dev) dev = pickDevice(byDev, n.ts, c);
    const devEps = byDev.get(dev);
    if (problem && c.viewHint) base.namedViewParts = { ...c.viewParts, sig: teleSig(c.viewParts.sig) };
    const candidates = namedViewEpisodes(devEps, c).filter(e => !model || e.devModel === model);
    const named = preferred(candidates.filter(e => !problem || !c.viewHint || matchesNamedView(e, c.viewParts, c.deviceSure)));
    if (!named.length) {
      const device = model ? 'the ' + model + ' iPad' : devName(dev, devEps[0], config);
      const recorded = devEps.some(e => active(e) && visibleReading(e) && (!model || e.devModel === model) &&
        matchesNamedView(e, c.viewParts, c.deviceSure));
      const missing = unseen(recorded
        ? `${c.viewHint || 'the view'} was recorded on ${device} ${window}, without a matching ${c.actHint || 'measurement'}`
        : `no attended episode of ${c.viewHint || 'the shape'} on ${device} ${window}`);
      // An already submitted response is useful context when no gesture
      // matched. Keep it out of replay selection, verdicts and pressure.
      if (!recorded && !late && !correction && c.deviceSure && ['pointer', 'drag'].includes(c.actHint) &&
          /\bmouse\b/i.test(n.text)) {
        const receipts = devEps.filter(e => e.frames === 0 && visibleReading(e) && !e.surfaceMixed &&
          allowsPane(e, 'pattern') && (!model || e.devModel === model) && !telemetry.countedSkips(e, config).whole &&
          Math.abs(n.ts - e.ts) <= 5000 && matchesNamedView(e, c.viewParts, c.deviceSure) &&
          dragEvidence(e).dragResponseOnlyMs?.mouse != null);
        if (receipts.length === 1) {
          const e = receipts[0], drag = dragEvidence(e);
          const tablet = dev === 'ipad' && ['M1', 'M4'].includes(e.devModel) ? e.devModel + ' iPad' : device;
          missing.why = unseen(`No matching gesture. Episode ${e.id} on the ${tablet} measured a mouse response · ` +
            telemetry.dragSubmission(drag.dragResponseOnlyMs.mouse, drag.dragResponseOnlyDispatchMs?.mouse) +
            '. That contact recorded no new movement. The gesture and display time are unknown.').why;
        }
      }
      if (problem && !recorded && !late && !correction) {
        const nearby = nearbyEpisode(pool, c, n, config, model);
        if (nearby && nearby.devKey === dev) missing.nearbyEpisode = nearby;
      }
      // Keep the attended device as context even if its recording was
      // of a different picture. It supplies no build, replay or verdict.
      if (!missing.devKey && (recorded || missing.nearbyEpisode || candidates.some(active)))
        missing.devKey = dev.startsWith('other:') ? 'other' : dev;
      out.push(withBlock(missing));
      continue;
    }
    const attended = named.filter(e => activeFor(e, c));
    const order = byRank(n.ts, c);
    const tentative = problem && visibleInputAtNote(named, c, browser, n.ts);
    let best = tentative || (attended.length ? attended : [...named]).sort((x, y) =>
      viewMatch(y, c.viewParts) - viewMatch(x, c.viewParts) || order(x, y))[0];
    const engine = telemetry.browserOf(best);
    // Keep the whole device window for context. Which detections can answer a complaint,
    // which build it names and which episode to replay must all refer to the same picture.
    const windowRows = rimGap ? named : devEps;
    const onView = problem ? windowRows.filter(e => e === best || (e.sig === best.sig && e.print === best.print &&
      (best.devKey !== 'ipad' || e.devModel === best.devModel) &&
      e.chart === best.chart && e.build === best.build && sameMeasuredPane(e, best, c.symptoms) &&
      telemetry.browserOf(e) === engine && e.pageKey === best.pageKey)) : devEps;
    // A secondary action can be a single control hit while he did something
    // else. Use the primary action when the chosen recording confirms it.
    // The disc gap itself is sampled only in motion. A short matching
    // gesture still counts when a menu led that particular episode.
    // A measured wheel step can also occur in a mixed recording.
    const primary = matchesAction(best, c, true) && !rimGap && !c.panSource;
    const exactTurn = c.actHint === 'rotate' && recordedTurn(best);
    const pointer = c.actHint === 'pointer';
    const onAction = problem && c.actHint ? onView.filter(e => {
      if (exactTurn) return recordedTurn(e, recordedTurn(best, true) && !rimGap);
      return matchesAction(e, c, primary);
    }) : [];
    // When the words allow several gestures, a warning in another one
    // cannot answer for this one. The closest gesture is context only.
    const windowEvidence = tentative || pointer || tabSwitch || c.release ||
      c.symptoms.some(k => ['jets-fringe', 'uhp-repeat', 'ring-wrap', 'unfold-seams', 'riemann-pole'].includes(k)) ? [best]
      : matchesAction(best, c) && onAction.some(active) ? onAction : onView;
    // The same build and picture can be open in two tabs. The device
    // window remains available in episodes, but without a session key
    // only the chosen recording can support the note.
    const sameVisit = e => e === best || (best.sess && e.sess === best.sess &&
      e.devId === best.devId && e.host === best.host && e.app === best.app);
    const otherVisits = problem && c.actHint !== 'play' ? windowEvidence.filter(e => active(e) && !sameVisit(e)) : [];
    let evidence = problem ? windowEvidence.filter(sameVisit) : windowEvidence;
    const readings = {};
    if (rimGap) {
      // Keep the replay, coverage and verdict on the same nearby visit.
      evidence = evidence.filter(e => e === best || (e.ts >= n.ts - 30000 && e.ts - (e.dur || 0) <= n.ts + 30000));
      best = peakRim(evidence) ?? best;
    }
    if (c.settled.length) {
      // Delayed observations belong to this same page session only.
      const sameSession = e => sameVisit(e) && e.decomposing === best.decomposing;
      const session = onView.filter(sameSession);
      evidence = evidence.filter(e => sameSession(e) && (active(e) || e === best));
      for (const key of c.settled) {
        if (key === 'clip') readings.clip = session.map(e => clipReading(e, c.clip)).filter(Boolean);
        else readings[key] = [...evidence.filter(active), ...session.filter(e => settledFor(e, c, key))];
      }
    }
    // Replay the largest matching alert, even on a mixed input, only
    // after fixing the browser, page, view, build and attendance.
    if (c.panSource && !tentative) {
      const peak = strongestPanAlert(evidence.filter(active), c.panSource);
      if (peak?.episodeId != null) best = evidence.find(e => e.id === peak.episodeId);
    }
    if (!tabSwitch && c.symptoms.some(s => SYMPTOM_FAMILY[s] === 'blur')) {
      // A direct comparison refers to one visit. Otherwise keep nearby
      // readings only at that scale in that tab. Other symptoms can
      // still use the wider window, including an earlier pop or ghost.
      const { jerk, fams, blind } = motionChecks(c);
      readings.blur = evidence.filter(e => active(e) && visibleReading(e) &&
        (e === best || (!c.qualityComparison && !e.surfaceMixed && sameBlurScale(best, e))));
      if (!jerk && fams.length === 1 && !blind.length) {
        evidence = readings.blur.length ? readings.blur : [best];
      }
    }
    const name = devName(dev, best, config);
    const devKey = dev.startsWith('other:') ? 'other' : dev;
    const judged = pointer && primary && ['drag', 'wheel'].includes(best.act) ? { ...c, actHint: best.act } : c;
    const cutHandle = c.settled.includes('cutBand') && /\bhandles?\b/i.test(n.text);
    const verdict0 = judge(judged, { ...ctx0, best, devEps: evidence, otherVisits, readings, dev, devKey, name,
      t: n.ts, tentative: !!tentative, cutHandle });
    if (best.surfaceMixed) {
      if (verdict0.caught === 'yes') verdict0.caught = 'partly';
      verdict0.why = 'Multiple Surface drawings in this recording. The measurements cannot identify which one. ' + verdict0.why;
    }
    const secondaryDrag = best.acts?.includes('drag') && best.dragInputs?.length;
    if ((pointer || c.actHint === 'drag') && (best.act === 'drag' || secondaryDrag)) {
      verdict0.why += best.dragInputs?.length
        ? '. The browser labelled this drag ' + best.dragInputs.join(' or ') + '.'
        : best.dragResponseOnlyMs ? '. This trace identifies no new drag.'
          : '. This episode records a drag without a trace identifying the pointer.';
      if (c.symptoms.includes('slow')) for (const input of best.dragInputs ?? []) {
        const ms = best.dragSubmitMs?.[input];
        if (ms != null) verdict0.why += ` Longest ${input} drag response · ` +
          telemetry.dragSubmission(ms, best.dragDispatchMs?.[input]) + '. Display time unknown.';
      }
      for (const [input, ms] of Object.entries(best.dragResponseOnlyMs ?? {})) {
        verdict0.why += ` A changed frame followed ${input} input · ` +
          telemetry.dragSubmission(ms, best.dragResponseOnlyDispatchMs?.[input]) + '.' +
          ' That contact recorded no new movement. The gesture and display time are unknown.';
      }
    }
    if (tentative) {
      if (verdict0.caught === 'yes') verdict0.caught = 'partly';
      verdict0.why = 'A matching gesture was recorded in a visible window without focus. This replay is excluded from attended rates. ' +
        verdict0.why[0].toUpperCase() + verdict0.why.slice(1);
    }
    // a miss the rows after the store's reach could still answer is not a miss yet (his own word that the meter missed
    // it stands, as everywhere)
    const verdict = late && verdict0.caught === 'no' && !flags.detectorBug
      ? { caught: 'no-telemetry', why: `${lateWhy}; so far: ${verdict0.why}`, afterReach: true } : verdict0;
    out.push(withBlock({
      ...base, devKey, view: viewOf(best) || c.viewHint,
      ...(devKey === 'ipad' && (activeFor(best, c) || settledPlayResponse(best, c) || c.settled.some(k => settledFor(best, c, k)) ||
        (tabSwitch && visibleReading(best) && matchesAction(best, c))) &&
        ['M1', 'M4'].includes(best.devModel) &&
        matchesNamedView(best, c.viewParts, c.deviceSure) && { devModel: best.devModel }),
      ...((surfaceOf(best) || best.fullPattern || best.visiblePanes) && best.mode && { mode: best.mode }),
      ...(best.visiblePanes && { visiblePanes: best.visiblePanes }),
      ...(best.fullPattern && { fullPattern: true }),
      ...(best.decomposing && { decomposing: true }),
      ...(best.surfaceMixed ? { surfaceMixed: true } : surfaceOf(best) && { surfaceView: surfaceOf(best) }),
      viewParts: { sig: best.sig || null, print: best.print || null, chart: best.chart || null }, url: best.url || null,
      build: best.build || null, buildLag: buildLagOf(best.build, opts.builds), episodes: devEps.map((e) => e.id),
      ...(problem ? { episodeId: best.id, episodeTs: best.ts, evidenceEpisodes: [...new Set([...evidence, ...Object.values(readings).flat()].map(e => e.id))], browser: engine || null } : {}),
      ...(problem && best.inferred === true ? { inferred: true } : {}),
      ...(problem && best.loadContext ? { loadContext: best.loadContext } : {}),
      ...(problem && best.presentation ? { presentation: best.presentation } : {}),
      ...(verdict0.otherJerk && { otherJerk: verdict0.otherJerk }),
      ...(verdict0.popEvidence?.length && { popEvidence: verdict0.popEvidence }),
      ...(verdict.timingLead && { timingLead: true }),
      ...(problem && !tabSwitch && jetReadings(best, onView, c, n.ts)),
      caught: verdict.caught, why: best.inferred ? `Mac inferred from the active Safari session and his words. ${verdict.why}` : verdict.why,
      ...(verdict.afterReach ? { afterReach: true } : {}), ...flags,
    }));
  }
  return out.sort((x, y) => x.ts - y.ts);
}

// joinNotes with everything around it, for run.mjs: the baselines from `history` (seven days of slim episodes from the
// store; the day's episodes when not given), then each note's build resolved against main by lib/builds.mjs's
// resolveBuilds({config, builds, spawnImpl, fetch}) for buildLag (or `builds`, an answer of resolveBuilds already in
// hand: run.mjs resolves the day's builds once and can pass that). Builds that cannot be resolved leave buildLag null
// and say why in the non-enumerable `warnings`. `fetch` (default resolveBuilds's own: true) lets git fetch main first.
// `reach`: where the store stops (joinNotes's opts.reach).
export async function joinNotesFull({
  notes = [], episodes = [], history = null, config, spawnImpl, builds = null, baselines = null, visualBaselines: vis = null,
  caughtJerk = null, fetch, reach = null,
} = {}) {
  const hist = withAttended(Array.isArray(history) && history.length ? history : episodes, config);
  const opts = {
    baselines: baselines ?? jerkBaselines(hist, config),
    visualBaselines: vis ?? visualBaselines(hist, config),
    ...(caughtJerk ? { caughtJerk } : {}),
    ...(Number.isFinite(reach) ? { reach } : {}),
  };
  let out = joinNotes(notes, episodes, config, opts);
  const warnings = [];
  let resolved = builds;
  const ids = [...new Set(out.map((n) => n.build).filter(Boolean))];
  if (!resolved && ids.length) {
    try {
      if (typeof BUILDS?.resolveBuilds === 'function') {
        resolved = await BUILDS.resolveBuilds({ config, builds: ids, spawnImpl, ...(fetch === undefined ? {} : { fetch }) });
        for (const w of resolved?.warnings || []) warnings.push(String(w));
      } else warnings.push('lib/builds.mjs is not there: no build lag');
    } catch (err) {
      warnings.push(`builds not resolved: ${String(err?.message ?? err).split('\n')[0]}`);
    }
  }
  if (resolved) out = out.map((n) => ({ ...n, buildLag: buildLagOf(n.build, resolved) }));
  Object.defineProperty(out, 'warnings', { value: warnings, enumerable: false });
  return out;
}
