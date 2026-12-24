// The day's verdicts (CONTRACT.md, "lib/score.mjs", and DESIGN-v2): each of his devices scored on its attended rate
// (the frames he was there for: a hand action less than a minute before, the window focused) against its target, the
// rate of what was only left running reported apart; the builds each device ran, most counted skips first, each marked
// when it is not on main or more than 2 hours behind it; trends and regressions against the median of the 7 days
// before, like against like; the notes the instruments missed; what waits for his look (the re-check queue); the live
// copies against main's head; main's failing checks; the ranked cells; and a fix queue whose prompts each name the note
// they answer. Pure functions: the clock comes in as `now`, nothing is read or written.
import { posix } from 'node:path';
import { isUserEpisode } from './interaction.mjs';
import { timingEvidence } from './presentation.mjs';
import { dragSubmission } from './telemetry.mjs';
import { hasJetMeasurements, jetNoteEvidence } from './jet-motion.mjs';
import { episodeLoad, loadBreakdown, loadGroup, replayLoad, returnLoad } from './load-context.mjs';
import { sameSurface, surfaceGroup, surfaceLabel } from './surface-view.mjs';
import { dirtyBuild } from './builds.mjs';
import { addDays, dayBounds, dayOf, pacific, TITLE } from './day.mjs';
import { addressOn, pageByKey, pagesOf, primaryPage, splitOf as pageSplitOf } from './pages.mjs';

// Thresholds a config may override under its "score" key (config.json sets staleHours and offMainShare there).
export const DEFAULTS = Object.freeze({
  regressionRatio: 1.5,   // a regression: today at least 1.5 times the 7-day median,
  regressionRise: 1,      // at least 1 more skip per 1000 frames, and above the device's target,
  regressionDays: 3,      // with the device scored on at least 3 of the 7 days before (a single view: 2),
  regressionDaysView: 2,
  minFrames: null,        // and enough frames today and on each day counted (null: config.views.minFrames, else 600);
  trendMinFrames: 3600,   // a day in a device's 7-day median drew at least a minute (at 60 Hz) that he watched.
  fixQueueMax: 8,
  staleHours: 2,          // a build more than 2 hours behind main is stale (DESIGN-v2 §1)
  offMainShare: 0.5,      // a build not on main holding more than half of a device's counted skips is said so
});
export const HISTORY_DAYS = 60;
const HISTORY_NAMES_MAX = 500; // failing checks kept by name per day, for tomorrow's "new since yesterday"

export function settings(config) {
  const s = { ...DEFAULTS, ...(config?.score ?? {}) };
  if (s.minFrames == null) s.minFrames = config?.views?.minFrames ?? 600;
  return s;
}

// ---------- small helpers, shared with page.mjs ----------

const round2 = (x) => Math.round(x * 100) / 100;
const round3 = (x) => Math.round(x * 1000) / 1000;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const sum = (xs) => xs.reduce((s, x) => s + (Number.isFinite(x) ? x : 0), 0);
export const rate = (skips, frames) => (frames > 0 ? round2((1000 * (skips ?? 0)) / frames) : null);

export function median(xs) {
  const v = xs.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// Skips per 1000 frames as he reads them, one decimal as the headline quotes them: 0, 0.002, 1.4, 42.8, 130.
export function fmtRate(x) {
  if (x == null || !Number.isFinite(x)) return '–';
  if (x === 0) return '0';
  if (Math.abs(x) < 0.1) return String(Number(x.toPrecision(1)));
  if (Math.abs(x) < 100) return x.toFixed(1);
  return String(Math.round(x));
}
// A cost per frame in ms, one decimal: "7.4".
export const fmtMs = (x) => (Number.isFinite(x) ? (Math.round(x * 10) / 10).toFixed(1) : '–');
export const fmtInt = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–');
// A share (0..1) in whole percent: "76 %", "<1 %".
export function fmtPct(share) {
  if (!Number.isFinite(share)) return '–';
  const p = share * 100;
  if (p === 0) return '0 %';
  if (p < 1) return '<1 %';
  if (p > 99 && p < 100) return '>99 %';
  return `${Math.round(p)} %`;
}
// Hours as he reads them: "12 min", "2.9 h", "34.6 h".
export function fmtHours(h) {
  if (!Number.isFinite(h) || h < 0) return null;
  if (h < 1 / 60) return 'under a minute';
  if (h < 1) return `${Math.round(h * 60)} min`;
  return `${h < 100 ? h.toFixed(1) : Math.round(h)} h`;
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function shortDate(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return String(date ?? '');
  return `${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MO[m - 1]}`;
}
export const longDate = (date) => `${shortDate(date)} ${String(date).slice(0, 4)}`;

// An instant as he reads it, on his clock: "Thu 10 Dec 11:47" (null without a time or a zone).
export function whenText(x, config) {
  let s = null;
  if (Number.isFinite(x) && config?.day) s = pacific(x, config);
  else if (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x) && Number.isFinite(Date.parse(x)) && config?.day) s = pacific(Date.parse(x), config);
  else if (typeof x === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(x)) s = x.slice(0, 16);
  if (!s) return null;
  return `${shortDate(s.slice(0, 10))} ${s.slice(11, 16)}`;
}

// Where the store stops when it stops before the day's end: "17:48" that day, "Thu 10 Dec 23:40" an earlier one; null
// when it holds the whole day or `reach` is not known (run.mjs storeReaches; review F2).
export function storeStops(reach, date, config) {
  if (!Number.isFinite(reach) || !date || !config?.day) return null;
  const { toMs } = dayBounds(date, config);
  if (reach >= toMs) return null;
  const s = pacific(reach, config);
  return s.slice(0, 10) === date ? s.slice(11, 16) : whenText(reach, config);
}

// The orbifold's star as he writes it (the telemetry spells it with an ASCII asterisk).
export const displayView = (view) => String(view ?? '').replace(/\*/g, '∗');

// The live page at a view: the telemetry keeps the state hash only; a full address is kept as it is. The address is
// the headline page's (Orbiflow's: his note of 15:32 on Fri 11 Dec 2026 asked that these links open Orbiflow, not the
// old page), or the page `pageKey` names (config.app.pages), built from that
// page's own pageUrl, never from an episode's reproUrls.
export function pageAddress(config, url, pageKey = null) {
  const page = (pageKey && pageByKey(config, pageKey)) || primaryPage(config);
  return addressOn(page, url);
}

// A tool's path in the page's repository from the page's folder ('' or null: the repository's root, as Orbiflow's):
// "tools/repro-episode.mjs", never "/tools/…" (DESIGN-v3 §8).
export const toolPath = (dir, ...parts) => posix.join(dir || '.', 'tools', ...parts);
// The state hash of an address or a hash ("k=3333&print=jets"), without the "#".
export function hashOf(url) {
  const s = String(url ?? '');
  if (/^https?:\/\//i.test(s)) { const i = s.indexOf('#'); return i >= 0 ? s.slice(i + 1) : ''; }
  return s.replace(/^#/, '');
}

export const deviceConf = (config, key) => (config?.devices ?? []).find((d) => d.key === key) ?? null;

// What the page's skip breakdown keys mean, in plain words (the key stays beside it for whoever fixes it).
const CULPRIT_WORDS = {
  gpuBackpressure: 'the GPU falling behind',
  cpuJs: 'script work',
  shaderCompile: 'shader compiles',
  fboAlloc: 'buffer allocations',
  inputCadence: 'uneven input',
  displayExternal: 'the display',
  unattributed: 'no cause recorded',
};

// How a device's skips are counted (DESIGN-v2 §1): the desktop and the iPad at the page's hand-over of a frame, the
// Pixels by the browser's word that a picture was shown late or never (since Wed 9 Dec).
export const BASIS_WORDS = Object.freeze({
  handover: 'counted at hand-over',
  shown: 'counted as shown on screen',
  mixed: 'counted partly at hand-over, partly as shown on screen',
});
export const basisKey = (b) => (typeof b === 'string' && BASIS_WORDS[b] ? b : null);

// How the lab reaches each device, as v2 named its modes (DESIGN-v2 §4–§5) and as the night runs them (DESIGN-v3 §4):
// 'nightly', the mini every night at 00:20, headless, for the cost per frame, the ghosts and the pops (never a skip
// count: headless skip counts are noise); 'window', the M5's screen and the Pixel 9 at night when every gate lets them;
// 'demand', the Pixel 10 on demand only unless he sets labs.pixel10, and the iPad, which the night never runs (no lock
// check that fails closed exists; labNeeds gives each its words). A device in config.json may name its own with
// "labMode".
export const LAB_MODE = Object.freeze({ mini: 'nightly', m5: 'window', pixel9: 'window', ipad: 'demand', pixel10: 'demand' });
export const labMode = (devKey, config) => deviceConf(config, devKey)?.labMode ?? LAB_MODE[devKey] ?? null;

const PROBLEM = new Set(['jerk', 'visual']);
// How a note fared, in one word for the page: a jerk or visual note the instruments did not see is "missed"; a
// ui/math/feature note is "not measured" (no instrument looks for those), not missed.
// A request for a test to be built (lib/notes.mjs: a feature note that asks for a test, as his 16:12 note of Fri 11 Dec
// 2026 does) is neither caught nor missed: "request", listed with the requests (DESIGN-v3 §7).
export const isRequest = (note) => note?.request === true
  || (note?.category === 'feature' && Array.isArray(note?.symptoms) && note.symptoms.includes('asks-for-a-test'));
export function noteState(note) {
  if (isRequest(note)) return 'request';
  // after the store's reach (lib/notes.mjs joinNotes opts.reach): not judged yet, never "no telemetry" (review F2)
  if (note?.afterReach === true && note?.caught === 'no-telemetry') return 'not-yet';
  switch (note?.caught) {
    case 'yes': return 'caught';
    case 'partly': return 'partly';
    case 'no-telemetry': return 'no-telemetry';
    case 'no': return PROBLEM.has(note.category) ? 'missed' : 'not-measured';
    default: return 'unknown';
  }
}
export const isMissed = (note) => noteState(note) === 'missed';

// He said the meter missed it ("the counter didn't register it", "it says it's sharp"): lib/notes.mjs marks such a
// note's symptoms 'missed-by-meter', or 'meter-missed-some' when it caught only some of it. Such a jerk or visual note
// is a detector item in the fix queue: the instrument has to see it, checked with a counter outside the page.
export const METER_MISSED = Object.freeze(['missed-by-meter', 'meter-missed-some']);
export function saysMeterMissed(note) {
  if (note?.detectorBug === true || note?.meterMissedClaim === true || note?.meterMissed === true) return true;
  return Array.isArray(note?.symptoms) && note.symptoms.some((s) => METER_MISSED.includes(s));
}
export const isDetectorNote = (note) => PROBLEM.has(note?.category) && saysMeterMissed(note);

export function noteClock(note, config) {
  if (typeof note?.pt === 'string' && note.pt.length >= 16) return note.pt.slice(11, 16);
  if (Number.isFinite(note?.ts) && config?.day) return pacific(note.ts, config).slice(11, 16);
  return '';
}

// Pops have been counted by a new rule since (popRule, CONTRACT.md). His page says so once, and an old count says that it is one.
export const POPS_CHANGED = 'Since 24 December 2026 the meter leaves out most false pops, so the new count is far lower and is never compared with the old one.';
export const popWords = (c) => `${fmtInt(c.pops)} ${c.pops === 1 ? 'pop' : 'pops'}${c.pops && !(c.popRule > 1) ? (c.popRule ? ', old and new count' : ', old count') : ''}`;

export function popSourceText(e, config) {
  return [noteClock(e, config), e.detail, e.loadContext && episodeLoad(e.loadContext)].filter(Boolean).join(' · ');
}
// "Thu 10 Dec 11:47"
export const noteWhen = (note, config) => whenText(typeof note?.pt === 'string' && note.pt.length >= 16 ? note.pt : note?.ts, config) ?? '';

function listWords(xs) {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}
// "your note at 09:12" / "your notes at 09:12 and 14:30"
function notesAt(notes, config) {
  const times = notes.map((n) => noteClock(n, config)).filter(Boolean);
  if (!times.length) return notes.length > 1 ? 'your notes' : 'your note';
  return `${notes.length > 1 ? 'your notes' : 'your note'} at ${listWords(times)}`;
}

function noteList(notes) {
  if (Array.isArray(notes)) return notes.filter(Boolean);
  if (Array.isArray(notes?.notes)) return notes.notes.filter(Boolean);
  if (Array.isArray(notes?.items)) return notes.items.filter(Boolean);
  return [];
}
function labList(labs) {
  if (Array.isArray(labs)) return labs.filter(Boolean);
  if (labs && typeof labs === 'object') return Object.values(labs).filter((x) => x && typeof x === 'object');
  return [];
}

// A lab target names its device: the key itself ("m5"), or the key with a suffix ("m5-safari"), or an explicit devKey.
export function labDevKey(lab, config) {
  const keys = (config?.devices ?? []).map((d) => d.key);
  if (lab?.devKey && keys.includes(lab.devKey)) return lab.devKey;
  const t = String(lab?.target ?? '');
  if (keys.includes(t)) return t;
  return keys.find((k) => t.startsWith(`${k}-`) || t.startsWith(`${k}_`) || t.startsWith(`${k}.`)) ?? null;
}

// A reached lab's frames, skips and rate over the scenarios that counted skips; null when it was not reached or
// counted none (shown gray, never as zero). A scenario without a skip count (a cost trace) is left out.
export function labTotals(lab) {
  if (!lab || !lab.reached) return null;
  let frames = 0, skips = 0, pops = 0, n = 0;
  for (const s of lab.scenarios ?? []) {
    if (!Number.isFinite(s?.skips) || !((s.frames ?? 0) > 0)) continue;
    frames += s.frames; skips += s.skips; pops += s.pops || 0; n++;
  }
  if (!(frames > 0)) return null;
  return { frames, skips, pops, per1k: rate(skips, frames), scenarios: n };
}
// A reached lab's cost per frame: the median over its traces of each trace's median and slowest-5 % cost.
export function labCost(lab) {
  if (!lab?.reached) return null;
  const rows = (lab.scenarios ?? []).filter((s) => Number.isFinite(s?.costP50Ms));
  if (!rows.length) return null;
  const p95 = median(rows.map((s) => s.costP95Ms));
  return { p50: round2(median(rows.map((s) => s.costP50Ms))), p95: p95 == null ? null : round2(p95), traces: rows.length };
}
// A trace's cost per frame against the same trace the night before: 'same' within 5 %, else 'slower' or 'faster'
// (null when either is missing). `ratio` is today over the night before, less 1.
export function costChange(now, then) {
  if (!Number.isFinite(now) || !Number.isFinite(then) || !(then > 0)) return null;
  const ratio = now / then - 1;
  return { word: Math.abs(ratio) < 0.05 ? 'same' : ratio > 0 ? 'slower' : 'faster', ratio: round3(ratio), deltaMs: round2(now - then) };
}
// How many of a lab's traces got slower, faster or stayed the same against the night before's costs
// ({costs: {<trace id>: {p50, p95}}}, as history keeps them).
export function costChanges(lab, prev) {
  const before = prev?.costs ?? {};
  const out = { slower: 0, faster: 0, same: 0, compared: 0 };
  for (const s of lab?.scenarios ?? []) {
    const c = costChange(s?.costP50Ms, before[s?.id]?.p50);
    if (!c) continue;
    out[c.word]++;
    out.compared++;
  }
  return out;
}
// The lab's skip rate for scoring a device: never from a headless night (its skip counts are noise).
function labSkipTotals(lab, mode) {
  if (mode === 'nightly' || lab?.costOnly === true || lab?.headless === true) return null;
  return labTotals(lab);
}
const labRank = (lab) => (labTotals(lab) ? 2e9 + labTotals(lab).frames : labCost(lab) ? 1.5e9 : lab?.reached ? 1e9 : 0);

function viewCell(summary, view, devKey) {
  if (!view || !devKey) return null;
  const v = (summary?.views ?? []).find((x) => x.view === view);
  return v?.perDevice?.[devKey] ?? null;
}

// The device's worst live view: of the views above its target with enough frames, the one that cost him the most
// counted skips (the order telemetry.mjs gives worstViews), then the higher rate. From DeviceAgg.worstViews, or the
// day's views when that is empty.
function worstLiveView(live, summary, devKey, S, green = -Infinity) {
  let rows = Array.isArray(live?.worstViews) && live.worstViews.length ? live.worstViews : [];
  if (!rows.length) {
    rows = (summary?.views ?? []).map((v) => ({ view: v.view, ...(v.perDevice?.[devKey] ?? {}) }));
  }
  const skipsOf = (r) => (Number.isFinite(r.skips) ? r.skips : (r.per1k * (r.frames ?? 0)) / 1000);
  const unloadedSkipsOf = (r) => Math.max(0, skipsOf(r) - (r.load?.pressure?.skips ?? 0) - (r.load?.external?.skips ?? 0));
  rows = rows.filter((r) => r && r.view && (r.frames ?? 0) >= S.minFrames && Number.isFinite(r.per1k) && r.per1k > green);
  rows.sort((a, b) => ((unloadedSkipsOf(b) > 0 ? 1 : 0) - (unloadedSkipsOf(a) > 0 ? 1 : 0))
    || unloadedSkipsOf(b) - unloadedSkipsOf(a)
    || skipsOf(b) - skipsOf(a) || b.per1k - a.per1k || (b.frames ?? 0) - (a.frames ?? 0));
  const w = rows[0];
  if (!w) return null;
  return { view: w.view, frames: w.frames, load: w.load, skips: w.skips ?? Math.round((w.per1k * w.frames) / 1000), per1k: w.per1k,
    url: w.url ?? viewCell(summary, w.view, devKey)?.url ?? null, lab: false };
}
function worstLabView(lab) {
  if (!labTotals(lab)) return null;
  const rows = (lab.scenarios ?? []).filter((s) => (s.frames ?? 0) > 0 && Number.isFinite(s.skips))
    .map((s) => ({ ...s, per1k: rate(s.skips, s.frames) }))
    .sort((a, b) => b.per1k - a.per1k || b.frames - a.frames);
  const s = rows[0];
  if (!s) return null;
  return { view: s.view ?? s.id, scenario: s.id, frames: s.frames, skips: s.skips ?? 0, per1k: s.per1k,
    url: s.hash ?? s.url ?? null, lab: true };
}

// ---------- builds: on main or not, how far behind ----------

// A build's entry in resolveBuilds' answer: by the build as given, else by its bare id (an older builder's
// 'ac1f7bc4@20261207-1705' is 'ac1f7bc4'), else by a sha prefix (lib/builds.mjs findBuild, without its git).
function findResolved(resolved, build) {
  if (!resolved || build == null || build === '') return null;
  if (resolved[build] && typeof resolved[build] === 'object') return resolved[build];
  const id = String(build).split('@')[0].trim().toLowerCase();
  if (resolved[id] && typeof resolved[id] === 'object') return resolved[id];
  if (!/^[0-9a-f]{4,40}$/.test(id)) return null;
  for (const v of Object.values(resolved)) if (v && typeof v === 'object' && (v.id === id || (typeof v.sha === 'string' && v.sha.startsWith(id)))) return v;
  return null;
}
// How far a build is from main, from lib/builds.mjs's resolveBuilds ({<build>: {sha, commitTs, onMain, state,
// rebasedAs, commitsBehind, pageCommitsBehind, hoursBehind, subject, known}}). A build made before a rebase
// (`rebasedAs`: main holds the same change under another sha) counts with main's builds: its code is main's. `stale`:
// main's code and more than staleHours behind main's head. `offMain`: not on main and not rebased onto it. All null
// when the builds were not resolved (the page then says nothing of main rather than guess). `repoName`: the build is
// another page's repository's (lib/builds.mjs: the old page's, frozen), and every word of it is about that
// repository's main.
export function lagOf(build, resolved, S = DEFAULTS) {
  const none = { onMain: null, known: null, rebasedAs: null, offMain: null, commitsBehind: null, pageCommitsBehind: null,
    hoursBehind: null, subject: null, stale: null, repoName: null };
  const r = findResolved(resolved, build);
  if (!r || dirtyBuild(build)) return none;
  const onMain = r.onMain === true ? true : r.onMain === false ? false : null;
  const rebasedAs = onMain === false && typeof r.rebasedAs === 'string' && r.rebasedAs ? r.rebasedAs : null;
  const mainCode = onMain === true || rebasedAs != null;
  const hb = num(r.hoursBehind);
  return {
    onMain,
    known: r.known === true ? true : r.known === false ? false : null,
    rebasedAs,
    offMain: onMain === null ? null : !mainCode,
    commitsBehind: num(r.commitsBehind),
    pageCommitsBehind: num(r.pageCommitsBehind),
    hoursBehind: hb,
    subject: typeof r.subject === 'string' ? r.subject : null,
    stale: mainCode ? (hb == null ? null : hb > (S.staleHours ?? DEFAULTS.staleHours)) : onMain === false ? false : null,
    repoName: typeof r.repoName === 'string' && r.repoName ? r.repoName : null,
  };
}
// "15 commits / 9.2 h behind main", "not on main", "not on main (not in the repository)", "main's head",
// "rebased onto main as 143d7f0, 7 commits / 2.5 h behind main"; another repository's build names it: "Orbiflow's
// head", "Orbiflow, 2 commits / 1.2 h behind its main", "Orbiflow, not on its main".
export function lagWords(lag) {
  if (!lag) return null;
  const other = typeof lag.repoName === 'string' && lag.repoName ? lag.repoName : null;
  if (lag.ref === 'newest') {
    // measured when he used it, against the newest build live then (lib/builds.mjs inUseTable); by the commits that
    // touch the page when the repository names its folder
    const page = lag.pageCommitsBehind != null;
    const n = page ? lag.pageCommitsBehind : lag.commitsBehind;
    if (!n) return page && lag.commitsBehind ? 'the newest page then' : 'the newest build then';
    const parts = [`${fmtInt(n)} ${page ? 'page ' : ''}${n === 1 ? 'commit' : 'commits'}`];
    if (lag.hoursBehind != null) parts.push(fmtHours(lag.hoursBehind));
    return `${parts.join(' / ')} behind the newest build then${other ? ` (${other})` : ''}`;
  }
  const mainName = other ? 'its main' : 'main';
  const said = (w) => (other && w ? `${other}, ${w}` : w);
  const behind = () => {
    const parts = [];
    if (lag.commitsBehind != null) parts.push(`${fmtInt(lag.commitsBehind)} ${lag.commitsBehind === 1 ? 'commit' : 'commits'}`);
    if (lag.hoursBehind != null) parts.push(fmtHours(lag.hoursBehind));
    return parts.length ? `${parts.join(' / ')} behind ${mainName}` : null;
  };
  if (lag.onMain === false && lag.rebasedAs) {
    const b = lag.commitsBehind === 0 ? `nothing behind ${mainName}` : behind();
    return said(`rebased onto ${mainName} as ${String(lag.rebasedAs).slice(0, 7)}${b ? `, ${b}` : ''}`);
  }
  if (lag.onMain === false) return lag.known === false ? 'not on main (not in the repository)' : said(`not on ${mainName}`);
  if (lag.onMain !== true) return null;
  if (lag.commitsBehind === 0) return other ? `${other}'s head` : "main's head";
  return said(behind() ?? `on ${mainName}`);
}

// lagOf's answer with how far the build was behind the newest live build when he used it laid over it (`ref:
// 'newest'`, from lib/builds.mjs's inUseTable: rows judged at the build's last use on the device, notes at their
// time); unchanged when the table did not measure it. Not on main stays not on main.
export function withUse(lag, use) {
  if (!use || typeof use !== 'object' || lag.offMain === true) return lag;
  const hb = num(use.hoursBehind);
  return { ...lag, ref: 'newest', newest: typeof use.newest === 'string' ? use.newest : null, commitsBehind: num(use.commitsBehind),
    pageCommitsBehind: num(use.pageCommitsBehind), hoursBehind: hb, stale: hb == null ? lag.stale : use.stale === true };
}

// How far the note's build was behind the newest live build when he spoke: lib/builds.mjs lagAtFrom over the table,
// copied here so score.mjs needs no git module (null when the table did not measure it).
function noteUse(table, resolved, n) {
  if (!table || !resolved || !n?.build || dirtyBuild(n.build) || !Number.isFinite(n.ts)) return null;
  const b = findResolved(resolved, n.build);
  if (!b?.known) return null;
  const list = table.timeline?.[b.repoName ?? ''] ?? [];
  let found = null;
  for (const x of list) if (x.ts <= n.ts) found = x; else break;
  const zero = { commitsBehind: 0, pageCommitsBehind: 0, hoursBehind: 0, newest: String(n.build), stale: false };
  if (!found || found.build === String(n.build)) return zero;
  const nb = findResolved(resolved, found.build);
  if (nb && nb.sha && nb.sha === b.sha) return zero;
  if ((b.onMain === true || b.state === 'rebased') && nb && Number.isFinite(b.commitTs) && b.commitTs > nb.commitTs) return zero;
  const lag = table.pairs?.[String(n.build)]?.[found.build];
  return lag ? { ...lag, newest: found.build, stale: num(lag.hoursBehind) > (table.staleHours ?? DEFAULTS.staleHours) } : null;
}

// The builds a device ran, most counted skips first: DeviceAgg.buildsBySkips (v2), else its buildStats, else its
// episode counts; each with how far it is from main, or, given the in-use table's rows for the device, how far it was
// behind the newest live build at its last use there.
function buildRows(live, resolved, S, useRows = null) {
  let rows;
  const toRow = (build, b) => {
    const skips = num(b?.skips), frames = num(b?.frames);
    return { build: String(build), episodes: num(b?.episodes), frames, skips,
      per1k: num(b?.per1k) ?? (skips != null && frames > 0 ? rate(skips, frames) : null) };
  };
  if (Array.isArray(live?.buildsBySkips)) rows = live.buildsBySkips.filter((b) => b && b.build != null).map((b) => toRow(b.build, b));
  else if (live?.buildStats && typeof live.buildStats === 'object') rows = Object.entries(live.buildStats).map(([k, b]) => toRow(k, b));
  else rows = Object.entries(live?.builds ?? {}).map(([k, n]) => ({ build: k, episodes: Number(n?.episodes ?? n) || 0, frames: null, skips: null, per1k: null }));
  rows = rows.filter((r) => r.build && r.build !== 'null' && r.build !== 'undefined');
  rows.sort((a, b) => (b.skips ?? -1) - (a.skips ?? -1) || (b.frames ?? -1) - (a.frames ?? -1)
    || (b.episodes ?? 0) - (a.episodes ?? 0) || (a.build < b.build ? -1 : a.build > b.build ? 1 : 0));
  return rows.map((r) => ({ ...r, ...withUse(lagOf(r.build, resolved, S), useRows?.[r.build]?.lag) }));
}

// One build that is not on main holding most of the device's counted skips: which, how much, and the rate on main's
// builds (null rate when main's builds drew no frame on it).
function offMainOf(rows, S) {
  const total = sum(rows.map((r) => r.skips));
  if (!(total > 0)) return null;
  const top = rows.find((r) => r.offMain === true && (r.skips ?? 0) > 0);
  if (!top) return null;
  const share = top.skips / total;
  if (!(share > S.offMainShare)) return null;
  const main = rows.filter((r) => r.offMain === false && (r.frames ?? 0) > 0 && r.skips != null);
  const mainFrames = sum(main.map((r) => r.frames)), mainSkips = sum(main.map((r) => r.skips));
  return { build: top.build, skips: top.skips, frames: top.frames, per1k: top.per1k, share: round3(share), totalSkips: total,
    known: top.known, subject: top.subject ?? null, mainFrames, mainSkips, mainPer1k: mainFrames > 0 ? rate(mainSkips, mainFrames) : null };
}

// The share of a device's frames (attended, as telemetry gives buildsBySkips) on stale builds and on builds not on
// main; null when nothing was resolved.
function useShares(rows) {
  const drew = rows.filter((r) => (r.frames ?? 0) > 0);
  const total = sum(drew.map((r) => r.frames));
  if (!(total > 0) || drew.every((r) => r.onMain === null)) return { stale: null, offMain: null };
  return {
    stale: round3(sum(drew.filter((r) => r.stale === true).map((r) => r.frames)) / total),
    offMain: round3(sum(drew.filter((r) => r.offMain === true).map((r) => r.frames)) / total),
  };
}

// ---------- attended and left running ----------

function splitOf(x) {
  if (!x || typeof x !== 'object') return null;
  const frames = num(x.frames) ?? 0, skips = num(x.skips) ?? 0;
  const ms = num(x.ms) ?? num(x.durMs) ?? (num(x.hours) != null ? x.hours * 3.6e6 : null);
  return { episodes: num(x.episodes) ?? 0, frames, skips, per1k: num(x.per1k) ?? rate(skips, frames), ms };
}
// The day's DeviceAgg as attended and unattended use (DESIGN-v2 §8). A day counted before the split (no `attended` on
// the DeviceAgg) is every episode together, scope 'all'.
function splitOfLive(live) {
  if (!live) return { attended: null, unattended: null, scope: null };
  if (live.attended && typeof live.attended === 'object') {
    return { attended: splitOf({ ms: live.attendedMs, ...live.attended }), unattended: splitOf(live.unattended && { ms: live.unattendedMs, ...live.unattended }), scope: 'attended' };
  }
  if (!((live.frames ?? 0) > 0)) return { attended: null, unattended: null, scope: null };
  return { attended: splitOf({ episodes: live.episodes, frames: live.frames, skips: live.skips, per1k: live.per1k }), unattended: null, scope: 'all' };
}
// The attended use by the copy of the page that drew it (DeviceAgg.byHost: {pages, spacesheep, other}), or null.
function hostSplitOf(live) {
  const b = live?.byHost;
  if (!b || typeof b !== 'object') return null;
  const out = {};
  for (const h of ['pages', 'spacesheep', 'other']) {
    if (!b[h]) continue;
    out[h] = splitOf(b[h]);
    const t = b[h].topBuild;
    out[h].topBuild = t && typeof t.build === 'string' ? { build: t.build, share: num(t.share) } : null;
  }
  if (!Object.keys(out).length) return null;
  out.sameBuild = Array.isArray(b.sameBuild) ? b.sameBuild.filter((x) => x && typeof x.build === 'string')
    .map((x) => ({ build: x.build, pages: splitOf(x.pages), spacesheep: splitOf(x.spacesheep) })) : [];
  return out;
}
// The other pages' rows for one device (agg.pages.rows, lib/telemetry.mjs aggregate: the old page while it is still
// used): [{key, name, short, episodes, frames, skips, basis, per1k, attended, unattended, byHost, lastTs, lastSeen,
// recentTs}], a row with no frames today when the page was used on the device only in the 7 days before; [] with none.
export function otherPageRows(agg, key) {
  const rows = agg?.pages?.rows;
  if (!rows || typeof rows !== 'object') return [];
  return Object.entries(rows).map(([k, r]) => {
    const d = r?.devices?.[key] && typeof r.devices[key] === 'object' ? r.devices[key] : null;
    const recentTs = num(r?.recent?.[key]);
    if (!d && recentTs == null) return null;
    return { key: k, name: r.name ?? k, short: r.short ?? r.name ?? k, ...(d ?? {}), recentTs };
  }).filter(Boolean);
}
// "left running: 1.1 per 1000 over 34.6 h, not in the score"
export function leftRunningWords(un) {
  if (!un || !((un.frames ?? 0) > 0)) return null;
  const over = Number.isFinite(un.ms) && un.ms > 0 ? fmtHours(un.ms / 3.6e6) : `${fmtInt(un.frames)} frames`;
  return `left running: ${fmtRate(un.per1k)} per 1000 over ${over}, not in the score`;
}

// ---------- score ----------

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function scoreDevice(dev, { agg, notes, lab, prior, config, resolved, S, scopeToday, inUse = null, stops = null }) {
  const t = { greenPer1k: 0, redPer1k: Infinity, ...(dev.target ?? {}) };
  const green = t.greenPer1k, red = t.redPer1k;
  const live = agg?.devices?.[dev.key] ?? null;
  const { attended, unattended, scope } = splitOfLive(live);
  const mode = labMode(dev.key, config);
  const labT = labSkipTotals(lab, mode);
  const cost = labCost(lab);
  let per1k = null, frames = 0, skips = null, source = null;
  if (attended && attended.frames > 0) {
    source = 'live';
    frames = attended.frames;
    skips = attended.skips;
    per1k = attended.per1k;
  } else if (labT) {
    source = 'lab';
    frames = labT.frames;
    skips = labT.skips;
    per1k = labT.per1k;
  }
  const basis = source === 'live' ? basisKey(live?.basis) : null;
  const jerk = notes.filter((n) => n.devKey === dev.key && n.category === 'jerk');
  const missedJerk = jerk.filter((n) => n.caught === 'no');
  const where = source === 'lab' ? ' in the lab (no telemetry of your use today)' : scope === 'attended' ? ' while you used it' : '';
  const numWords = `${fmtRate(per1k)} skips per 1000 frames${where}`;
  let verdict, why;
  if (source === null) {
    verdict = 'gray';
    const left = leftRunningWords(unattended);
    const blank = (live?.episodes ?? 0) > 0 && !((live?.frames ?? 0) > 0);
    // the headline page by its name (review N1), and where the store stops when it stops before the day's end (F2)
    const pageName = primaryPage(config).name ?? 'the page';
    const seen = left ? `you did not use it by hand today (it was only ${left.replace(/, not in the score$/, '')}, which is not scored)`
      : blank ? `${pageName} sent ${live.episodes === 1 ? 'one episode' : `${fmtInt(live.episodes)} episodes`} from it today with no frame drawn`
        : stops ? `nothing from it in the store, which stops at ${stops}`
          : `${pageName} sent no telemetry from it today`;
    const off = !lab && labNeeds(null, dev.key, mode)?.state === 'off';
    const labWhy = !lab ? (off ? 'the lab does not run on it at night: no lock check that fails closed exists yet' : mode === 'demand' ? 'the lab runs on it on demand only' : 'the lab did not run for it')
      : !lab.reached ? `the lab could not reach it (${lab.why || 'no reason given'})`
        : cost ? `the lab measures its cost per frame, not skips (${fmtMs(cost.p50)} ms a frame, median of ${cost.traces} ${cost.traces === 1 ? 'trace' : 'traces'})`
          : 'the lab measured no frames on it';
    why = `No data: ${seen} and ${labWhy}.`;
    if (jerk.length) why += ` ${cap(notesAt(jerk, config))} ${jerk.length > 1 ? 'say' : 'says'} it jerked, with nothing to check it against.`;
  } else {
    const over = per1k > red;
    if (over || missedJerk.length) {
      verdict = 'red';
      const parts = [];
      if (over) parts.push(`${numWords}, over the red line of ${red}`);
      if (missedJerk.length) {
        parts.push(`${notesAt(missedJerk, config)} ${missedJerk.length > 1 ? 'say' : 'says'} it jerked and the instruments missed it`);
        if (!over) parts.push(`${numWords} alone would be ${per1k > green ? `amber (above the target of ${green}, under the red line of ${red})` : `green (within the target of ${green})`}`);
      }
      why = `Red: ${parts.join('; ')}.`;
    } else if (per1k <= green && !jerk.length) {
      verdict = 'green';
      why = per1k === 0
        ? `Green: no skips in ${fmtInt(frames)} frames${where}, on the target of ${green}.`
        : `Green: ${numWords}, within the target of ${green}.`;
    } else {
      verdict = 'amber';
      const parts = [];
      if (per1k > green) parts.push(`${numWords}, above the target of ${green} and under the red line of ${red}`);
      else parts.push(`${numWords} is within the target of ${green}`);
      if (jerk.length) {
        const n = (c) => jerk.filter((x) => x.caught === c && !x.afterReach).length;
        const [yes, partly, none] = [n('yes'), n('partly'), n('no-telemetry')];
        const late = jerk.filter((x) => x.afterReach).length;
        let how;
        if (jerk.length === 1) how = yes ? 'the instruments caught it' : partly ? 'the instruments caught part of it' : late ? "after the store's reach, not judged yet" : 'no matching episode';
        else if (yes === jerk.length) how = 'the instruments caught them';
        else if (none === jerk.length) how = 'no matching episodes';
        else if (late === jerk.length) how = "after the store's reach, not judged yet";
        else how = [yes ? `${yes} caught` : null, partly ? `${partly} partly caught` : null, none ? `${none} without a matching episode` : null, late ? `${late} after the store's reach` : null].filter(Boolean).join(', ');
        parts.push(`${per1k > green ? '' : 'but '}${notesAt(jerk, config)} ${jerk.length > 1 ? 'say' : 'says'} it jerked (${how})`);
      }
      why = `Amber: ${parts.join('; ')}.`;
    }
  }
  const builds = buildRows(live, resolved, S, inUse?.rows?.[dev.key] ?? null);
  return {
    label: dev.label ?? dev.key,
    short: dev.short ?? dev.label ?? dev.key,
    target: { greenPer1k: t.greenPer1k, redPer1k: t.redPer1k, ...(t.why ? { why: t.why } : {}) },
    live,
    lab: lab ?? null,
    verdict,
    why,
    per1k,
    frames,
    skips,
    source,
    basis,
    scope: source === 'live' ? scope : null,
    ...(source === 'live' ? skipHistory(live) : {}),
    attended,
    unattended,
    otherWindow: live?.otherWindow && typeof live.otherWindow === 'object' ? live.otherWindow : null,
    byHost: hostSplitOf(live),
    ...(live?.byModel && typeof live.byModel === 'object' ? { byModel: live.byModel } : {}),
    ...(live?.slowness && typeof live.slowness === 'object' ? { slowness: live.slowness } : {}),
    pageRows: otherPageRows(agg, dev.key),
    buildsBySkips: builds,
    offMain: offMainOf(builds, S),
    labMode: mode,
    labCost: cost,
    trend: trendOf(dev.key, per1k, { source, scope: source === 'live' ? scope : scopeToday, basis, skipRule: live?.skipRule },
      rateHistory(prior, source, agg?.attendedWindowMs), dayFloor(S)),
  };
}

// A history day's device entry, read in either shape: v2 keeps `source` (live or lab), `scope` (attended or all) and
// `basis` (handover or shown); stage one kept the source in `basis` and counted every episode.
const sourceOf = (x) => x?.source ?? (x?.basis === 'lab' ? 'lab' : x?.basis === 'live' ? 'live' : Number.isFinite(x?.per1k) ? 'live' : null);
const scopeOf = (x) => x?.scope ?? 'all';
const countBasisOf = (x) => (x?.basis === 'live' || x?.basis === 'lab' ? null : basisKey(x?.basis));
// A day spanning two counting rules has no single unit. An older history
// without a stamp can still be read alongside its own unstamped summary.
export const sameSkipRule = (a, b) => a === b && (a === 1 || a === 2 || a === undefined);
const skipHistory = x => x?.skipRule == null ? {} : { skipRule: x.skipRule, runSeries: x.runSeries };
function comparable(x, want, minFrames = 1) {
  if (!x || !Number.isFinite(x.per1k) || !((x.frames ?? 0) >= minFrames)) return false;
  if (sourceOf(x) !== want.source) return false;
  if (want.source === 'live' && scopeOf(x) !== (want.scope ?? 'all')) return false;
  if (want.source === 'live' && !sameSkipRule(x.skipRule, want.skipRule)) return false;
  const b = countBasisOf(x);
  return !(want.basis && b && b !== want.basis);
}

// Older attended scores used a five-minute window and carry no stamp. Compare them
// only with one another. Lab results and days counting every episode have no window.
function rateHistory(prior, source, windowMs) {
  if (source === 'lab') return prior;
  return prior.filter((day) => day.attendedWindowMs === windowMs);
}

// The frames a day of a device needs to count in its 7-day median: a minute of watched drawing at 60 Hz
// (score.trendMinFrames), never under a view's minFrames. views.minFrames (600) alone kept the Pixel 9's Tue 8 Dec,
// 38.9 per 1000 over 952 frames, which weighed in its median as much as a day of hours.
const dayFloor = (S) => Math.max(Number(S.minFrames) || 1, Number(S.trendMinFrames) || 1);

// The median of the device's rate on the 7 days before, like against like: live against live, attended against
// attended, a count at hand-over against the same; a live day with fewer than minFrames frames (dayFloor) is left out.
// A lab day counts whatever it measured.
function trendOf(devKey, per1k, want, prior, minFrames = 1) {
  const w = { ...want, source: want.source ?? 'live' };
  const min = w.source === 'live' ? Math.max(1, Number(minFrames) || 1) : 1;
  const xs = prior.map((d) => d.devices?.[devKey]).filter((x) => comparable(x, w, min)).map((x) => x.per1k);
  const m = median(xs);
  const median7 = m == null ? null : round2(m);
  const delta = median7 != null && Number.isFinite(per1k) ? round2(per1k - median7) : null;
  return { median7, delta, days: xs.length };
}

// The days of history before `date` (within n). With app.split 'page' and more than one page, a day counts only when it
// is the headline page's (`page`, historyEntry): v2's days, of the old page, carry none and drop out, so Orbiflow's
// trends, regressions, main's count and the lab's costs are never measured against the old page (review F5).
export function headlineKey(config) {
  return config && pageSplitOf(config) === 'page' && pagesOf(config).length > 1 ? primaryPage(config).key : null;
}
function priorDays(history, date, n = 7, config = null) {
  const from = addDays(date, -n);
  const days = (history?.days ?? []).filter((d) => d && d.date >= from && d.date < date);
  const key = headlineKey(config);
  return key ? days.filter((d) => d.page === key) : days;
}

function isRise(from, to, green, S) {
  return to - from >= S.regressionRise && to >= from * S.regressionRatio && to > green;
}

// The day's scope for its views: attended when telemetry split its devices so (views follow the devices).
const dayScope = (devices) => (Object.values(devices ?? {}).some((d) => d?.scope === 'attended') ? 'attended' : 'all');

// A rise established at observed nominal/fair pressure (without external load) stands on its own.
// Also ask whether the ordinary score still rises after removing *only*
// the serious/critical and external machine-loaded episodes. One skip in those must not hide a rise
// on browsers without pressure support. Keep their readings unknown.
function needsLoadCheck(load, S, exceeds) {
  const loadedSkips = (load?.pressure?.skips ?? 0) + (load?.external?.skips ?? 0);
  if (!(loadedSkips > 0)) return false;
  const { lower, unknown, external } = load;
  const lowerUnloadedFrames = (lower?.frames ?? 0) - (external?.lowerFrames ?? 0);
  const lowerUnloadedSkips = (lower?.skips ?? 0) - (external?.lowerSkips ?? 0);
  if (lowerUnloadedFrames >= S.minFrames && exceeds(rate(lowerUnloadedSkips, lowerUnloadedFrames))) return false;
  const frames = (lower?.frames ?? 0) + (unknown?.frames ?? 0) - (external?.frames ?? 0);
  const skips = (lower?.skips ?? 0) + (unknown?.skips ?? 0) - (external?.skips ?? 0);
  return frames < S.minFrames || !exceeds(rate(skips, frames));
}

// Regressions against the 7-day median: per device (like against like) and per view on each device.
function findRegressions({ devices, views, prior, attendedWindowMs, config, S }) {
  const livePrior = rateHistory(prior, 'live', attendedWindowMs);
  const out = [];
  for (const dev of config.devices ?? []) {
    const d = devices[dev.key];
    if (!d || d.per1k == null || d.frames < S.minFrames) continue;
    const want = { source: d.source, scope: d.scope, basis: d.basis, skipRule: d.skipRule };
    const xs = (d.source === 'lab' ? prior : livePrior).map((h) => h.devices?.[dev.key]).filter((x) => comparable(x, want, d.source === 'live' ? dayFloor(S) : S.minFrames)).map((x) => x.per1k);
    if (xs.length < S.regressionDays) continue;
    const from = round2(median(xs));
    if (!isRise(from, d.per1k, d.target.greenPer1k, S)) continue;
    out.push({
      devKey: dev.key, view: null, from, to: d.per1k, days: xs.length, frames: d.frames,
      why: `${d.short}${d.source === 'lab' ? ' in the lab' : ''}: ${fmtRate(d.per1k)} skips per 1000 frames today against a median of ${fmtRate(from)} on ${xs.length} of the 7 days before.`,
    });
  }
  const scope = dayScope(devices);
  for (const v of views ?? []) {
    for (const dev of config.devices ?? []) {
      const c = v.perDevice?.[dev.key];
      if (!c || !Number.isFinite(c.per1k) || (c.frames ?? 0) < S.minFrames) continue;
      const xs = livePrior.filter((h) => (h.scope ?? 'all') === scope).map((h) => h.views?.[v.view]?.[dev.key])
        .filter((x) => x && sameSkipRule(x.skipRule, c.skipRule) && Number.isFinite(x.per1k) && (x.frames ?? 0) >= S.minFrames)
        .map((x) => x.per1k);
      if (xs.length < S.regressionDaysView) continue;
      const from = round2(median(xs));
      if (!isRise(from, c.per1k, devices[dev.key]?.target?.greenPer1k ?? dev.target?.greenPer1k ?? 0, S)) continue;
      out.push({
        devKey: dev.key, view: v.view, from, to: c.per1k, days: xs.length, frames: c.frames, url: c.url ?? null,
        why: `${dev.short ?? dev.key} in ${v.view}: ${fmtRate(c.per1k)} skips per 1000 frames today against a median of ${fmtRate(from)} on ${xs.length} of the 7 days before.`,
      });
    }
  }
  const order = new Map((config.devices ?? []).map((d, i) => [d.key, i]));
  out.sort((a, b) => (b.to - b.from) - (a.to - a.from) || (order.get(a.devKey) ?? 99) - (order.get(b.devKey) ?? 99));
  return out;
}

// ---------- main's health, the lab against yesterday, the re-check queue ----------

// Main's failing checks from the lab's whole run of them (the mini's LabResult.checks: {failing, total, failingNames,
// prevFailing}, from tools/ratchet.mjs --jobs 4), against the night before: yesterday's count from the lab, else from
// history; the names new since yesterday and those passing again, from history's names. Beside it the ratchet's own
// verdict (AGENTS.md "Working without him": it refuses a new failing check): the failures test/check-baseline.json does
// not name, after the ratchet's second run of them alone; a run not finished or not whole judges nothing (freshCount
// null, what it had found kept as partialFresh). `head` is lib/builds.mjs's mainHead().
export function ratchetOfLab(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.ran === false) return { ran: false, why: r.why ?? null };
  const list = (xs, n) => (Array.isArray(xs) ? xs.slice(0, n) : []);
  return {
    ran: true, complete: r.complete ?? null, whole: r.whole ?? null, sectionsRan: num(r.sectionsRan), sectionsListed: num(r.sectionsListed),
    total: num(r.total), failed: num(r.failed), freshCount: num(r.freshCount), fresh: list(r.fresh, 60), known: num(r.known),
    mendedCount: num(r.mendedCount), goneCount: num(r.goneCount), flakyOnce: list(r.flakyOnce, 40).length,
    baseline: r.baseline && typeof r.baseline === 'object' ? { count: num(r.baseline.count), at: r.baseline.at ?? null, build: r.baseline.build ?? null } : null,
    partialFresh: num(r.partialFresh), why: r.why ?? null,
  };
}
function mainHealth({ labItems, head, history, date, config }) {
  // Only v3's own run of the checks (a night's lab: it carries `night`) counts as Orbiflow's: v2's lab result of the old
  // page (copied in at the cutover) has `checks` but no `night` (review F1).
  const withChecks = labItems.filter((l) => l?.checks && typeof l.checks === 'object' && l.night);
  const oldRun = labItems.some((l) => l?.checks && typeof l.checks === 'object' && !l.night);
  const lab = withChecks.find((l) => labDevKey(l, config) === 'mini' || l.target === 'mini') ?? withChecks[0] ?? null;
  const c = lab?.checks ?? null;
  // the night before's count, from history days of the headline page only (and their `main.page` when kept)
  const key = headlineKey(config);
  const prior = priorDays(history, date, 7, config).filter((d) => Number.isFinite(d?.main?.failing) && (!key || (d.main.page ?? d.page) === key))
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;
  const oldPrior = !prior && key && (history?.days ?? []).some((d) => d && d.date < date && d.page !== key && Number.isFinite(d?.main?.failing));
  const failing = num(c?.failing);
  const names = Array.isArray(c?.failingNames) ? c.failingNames.map(String) : null;
  const prevNamesLab = Array.isArray(c?.prevFailing) ? c.prevFailing.map(String) : Array.isArray(c?.prevFailingNames) ? c.prevFailingNames.map(String) : null;
  const prevNames = prevNamesLab ?? (Array.isArray(prior?.main?.names) ? prior.main.names : null);
  const prevFromLab = num(c?.prevFailing) ?? (prevNamesLab ? prevNamesLab.length : null);
  const prevFailing = prevFromLab ?? num(prior?.main?.failing);
  const prevDate = prevFromLab != null ? null : prior?.date ?? null;
  let why = null;
  if (failing == null) {
    const mini = labItems.find((l) => labDevKey(l, config) === 'mini' || l.target === 'mini');
    const name = primaryPage(config).name ?? 'the page';
    why = (oldRun || oldPrior) && !withChecks.length ? `${name}'s ratchet has not run yet; the last whole run of checks on record is the old page's`
      : !mini ? "the mini's lab did not run" : !mini.reached ? `the mini could not be reached (${mini.why || 'no reason given'})`
        : c?.why ? `the mini's lab ran, but its checks gave no count: ${c.why}` : "the mini's lab ran but reported no checks";
  }
  return {
    head: head && typeof head === 'object' ? { sha: head.sha ?? null, short: head.short ?? (head.sha ? String(head.sha).slice(0, 7) : null),
      commitTs: num(head.commitTs) ?? (typeof head.commitTs === 'string' ? head.commitTs : null), subject: head.subject ?? null } : null,
    failing,
    total: num(c?.total),
    prevFailing,
    prevDate,
    change: failing != null && prevFailing != null ? failing - prevFailing : null,
    newFailures: names && prevNames ? names.filter((n) => !prevNames.includes(n)) : null,
    fixed: names && prevNames ? prevNames.filter((n) => !names.includes(n)) : null,
    failingNames: names,
    build: lab?.build ?? null,
    ranAt: lab?.ranAt ?? null,
    machine: lab?.machine ?? lab?.target ?? null,
    measured: failing != null,
    why,
    ratchet: ratchetOfLab(c?.ratchet ?? lab?.ratchet ?? labItems.find((l) => labDevKey(l, config) === 'mini' || l?.target === 'mini')?.ratchet ?? null),
  };
}

// Each reached lab's costs on the latest day before (within 7) that kept them, for "beside yesterday's": only a lab of
// the same page (history's labs[target].page, else the day's) is compared with, never the old page's (review F1).
function labPrevOf(labItems, history, date, config = null) {
  const out = {};
  const key = headlineKey(config);
  const days = priorDays(history, date, 7, config).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const lab of labItems) {
    if (!lab?.reached || !lab.target) continue;
    const d = days.find((x) => x?.labs?.[lab.target]?.costs && (!key || (x.labs[lab.target].page ?? x.page) === key));
    if (d) out[lab.target] = { date: d.date, build: d.labs[lab.target].build ?? null, costs: d.labs[lab.target].costs };
  }
  return out;
}

const RECHECK_ORDER = { waiting: 0, reopened: 1, 're-seen': 2 };
// The re-check queue (lib/recheck.mjs): waiting first, then reopened, then re-seen; within each, in the order
// recheck.mjs gave (the sort is stable).
function recheckOf(recheck) {
  if (!Array.isArray(recheck)) return null;
  return recheck.filter((r) => r && typeof r === 'object').slice()
    .sort((a, b) => (RECHECK_ORDER[a.status] ?? 3) - (RECHECK_ORDER[b.status] ?? 3));
}
// `waiting` counts the fixes that are live (a build with the fix ran on one of his devices: lib/recheck.mjs liveTs) and
// that an episode can re-see; a fix not live yet (liveTs null) cannot be looked at, and is counted by recheckNotLive; a
// live fix in a view no episode names (`seeable: false`) is counted by recheckUnseeable.
export function recheckCounts(list) {
  const out = { waiting: 0, 're-seen': 0, reopened: 0 };
  for (const r of Array.isArray(list) ? list : []) {
    if (!(r?.status in out)) continue;
    if (r.status === 'waiting' && (r.liveTs === null || r.seeable === false)) continue;
    out[r.status]++;
  }
  return out;
}
export function recheckNotLive(list) {
  return (Array.isArray(list) ? list : []).filter((r) => r?.status === 'waiting' && r.liveTs === null).length;
}
export function recheckUnseeable(list) {
  return (Array.isArray(list) ? list : []).filter((r) => r?.status === 'waiting' && r.liveTs !== null && r.seeable === false).length;
}

/**
 * score({date, agg, notes, labs, history, config, now, builds, head, live, recheck, cells}) -> Summary.
 * The v2 inputs are optional; one left out (null) is said on the page as not computed, never as nothing found:
 *  - builds: lib/builds.mjs resolveBuilds() {<build>: {sha, commitTs, onMain, commitsBehind, hoursBehind, subject, known}}
 *  - head: lib/builds.mjs mainHead() {sha, short, commitTs}
 *  - live: lib/live.mjs liveCopies() [{where, url, build, buildTs, onMain, behindMain, error}]
 *  - recheck: lib/recheck.mjs recheckQueue() [{noteId, noteTs, text, devKey, view, sig, print, fixCommit, fixTs,
 *    liveTs, status, reSeenTs, link}]
 *  - cells: lib/lab/cells.mjs pickCells() [{cell, cls, sig, print, chart, action, canonical, realUrl, devices, notes,
 *    why, cleanNights}]
 * and labs may carry `checks` (the counts of the mini's whole run of the checks, tools/ratchet.mjs --jobs 4, with the
 * ratchet's verdict as `checks.ratchet`) and `load`.
 */
export function score({ date, agg, notes, labs, history, config, now = Date.now, builds = null, head = null, live = null, recheck = null, cells = null, inUse = null,
  ghosts = null, requests = null, night = null, leak = null, reach = null }) {
  const S = settings(config);
  date = date ?? agg?.date;
  // where the store stops, when before the day's end (run.mjs storeReaches): said instead of "no telemetry" (review F2)
  const stops = storeStops(reach, date, config);
  const resolved = builds && typeof builds === 'object' && !Array.isArray(builds) ? builds : null;
  // lib/builds.mjs inUseTable: how far behind the newest live build each use was, at its time (DESIGN-v2 §1)
  const useTable = resolved && inUse && typeof inUse === 'object' && inUse.timeline ? inUse : null;
  const items = noteList(notes).slice().sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  const labItems = labList(labs);
  const labsByDev = {};
  for (const lab of labItems) {
    const k = labDevKey(lab, config);
    if (k && (!labsByDev[k] || labRank(lab) > labRank(labsByDev[k]))) labsByDev[k] = lab;
  }
  const prior = priorDays(history, date, 7, config);
  // The day's scope: attended when telemetry split its devices so; with no device at all, the latest day's before.
  const aggDevs = Object.values(agg?.devices ?? {}).filter((d) => d && typeof d === 'object');
  const scopeToday = aggDevs.some((d) => d.attended && typeof d.attended === 'object') ? 'attended'
    : aggDevs.length ? 'all' : (prior.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0]?.scope ?? 'all');
  const devices = {};
  for (const dev of config.devices ?? []) {
    devices[dev.key] = scoreDevice(dev, { agg, notes: items, lab: labsByDev[dev.key] ?? null, prior, config, resolved, S, scopeToday, inUse: useTable, stops });
  }
  // ghosts beside skips (DESIGN-v3 §7): lib/notes.mjs ghostSummary over seven days of his use of the headline page
  const gs = ghosts && typeof ghosts === 'object' ? ghosts : null;
  if (gs) for (const [k, d] of Object.entries(devices)) d.ghosts = ghostOf(gs.devices?.[k], ghostTargetOf(config, k));
  const views = (Array.isArray(agg?.views) ? agg.views : []).map((v) => {
    const row = gs?.views?.[v?.view];
    if (!row || !v?.perDevice) return v;
    const perDevice = {};
    for (const [k, c] of Object.entries(v.perDevice)) perDevice[k] = row[k] ? { ...c, ghost: ghostOf(row[k], ghostTargetOf(config, k)) } : c;
    for (const [k, g] of Object.entries(row)) if (!perDevice[k]) perDevice[k] = { ghost: ghostOf(g, ghostTargetOf(config, k)) };
    return { ...v, perDevice };
  });

  // the headline page's builds when the aggregate splits them (review N2), else every build
  const liveBuilds = Object.entries(agg?.headBuilds ?? agg?.builds ?? {})
    .filter(([b]) => b && b !== 'null' && b !== 'undefined')
    .map(([b, n]) => [b, Number(n?.episodes ?? n) || 0])
    .sort((a, b) => b[1] - a[1]).map(([b]) => b);
  const tested = {};
  for (const lab of labItems) if (lab.reached && lab.build) tested[lab.build] = (tested[lab.build] ?? 0) + 1;
  const testedBuild = Object.entries(tested).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  const byCategory = {};
  const caught = { yes: 0, partly: 0, no: 0, 'no-telemetry': 0 };
  for (const n of items) {
    byCategory[n.category ?? 'other'] = (byCategory[n.category ?? 'other'] ?? 0) + 1;
    if (n.caught in caught) caught[n.caught]++;
  }
  // a note after the store's reach is no blind spot: nothing is known of it yet (review F2)
  const blindSpots = items
    .filter((n) => PROBLEM.has(n.category) && (n.caught === 'no' || n.caught === 'no-telemetry') && !n.afterReach)
    .map((n) => ({
      noteId: n.id, category: n.category, devKey: n.devKey ?? null, view: n.view ?? null,
      kind: n.caught === 'no' ? 'missed' : 'no-telemetry',
      why: n.why || (n.caught === 'no' ? 'the instruments saw nothing around it' : 'no telemetry episode overlaps it'),
    }));

  const stale = {}, offMain = {};
  for (const [k, d] of Object.entries(devices)) {
    const sh = useShares(d.buildsBySkips);
    // with the in-use table, each episode was judged at its own time; the rows' shares are the fallback
    const u = useTable?.devices?.[k];
    stale[k] = d.source === 'live' ? (u && Number.isFinite(u.stale) ? u.stale : sh.stale) : null;
    offMain[k] = d.source === 'live' ? sh.offMain : null;
  }
  // Notes spoken on a build more than staleHours behind the newest live build then (else behind main), or on one that
  // is not on main.
  const staleNotes = items.filter((n) => n.build)
    .map((n) => ({ noteId: n.id, build: n.build, ...withUse(lagOf(n.build, resolved, S), noteUse(useTable, resolved, n)) }))
    .filter((x) => x.offMain === true || x.stale === true);

  let t = typeof now === 'function' ? now() : now;
  if (t instanceof Date) t = t.getTime();
  // the headline page and the day it began (its `since`): history keeps the page of each day, and the tiles say when
  // the page began while it has no 7-day median yet (review F5)
  const hp = primaryPage(config);
  const headlinePage = { key: hp.key, name: hp.name ?? null, split: pageSplitOf(config),
    began: Number.isFinite(hp.sinceMs) && config?.day ? dayOf(hp.sinceMs, config) : null };
  const loadChecks = [];
  const regressions = findRegressions({ devices, views, prior, attendedWindowMs: agg?.attendedWindowMs, config, S }).filter(r => {
    const d = devices[r.devKey];
    const load = r.view ? views.find(v => v.view === r.view)?.perDevice?.[r.devKey]?.load
      : d.source === 'live' ? d.live?.load : null;
    if (!needsLoadCheck(load, S, rate => isRise(r.from, rate, d.target.greenPer1k, S))) return true;
    loadChecks.push(r);
    return false;
  });
  const summary = {
    date,
    generatedAt: new Date(Number.isFinite(t) ? t : Date.now()).toISOString(),
    headlinePage,
    episodes: agg?.episodes ?? null,
    ...(agg?.attendedWindowMs ? { attendedWindowMs: agg.attendedWindowMs } : {}),
    builds: { live: liveBuilds, tested: testedBuild, resolved, staleHours: S.staleHours, stale, offMain, staleNotes, staleRef: useTable ? 'newest' : 'main' },
    devices,
    views,
    notes: { count: items.length, byCategory, caught, missed: items.filter(isMissed).length,
      detector: items.filter(isDetectorNote).length, requests: items.filter(isRequest).length,
      // notes after the store's reach, and where it stops (review F2)
      afterReach: items.filter((n) => n.afterReach === true).length, storeStops: stops,
      // each note with how far its build was behind the newest live build when he spoke (`useLag`), when measured
      items: useTable ? items.map((n) => { const u = noteUse(useTable, resolved, n); return u ? { ...n, useLag: u } : n; }) : items },
    blindSpots,
    regressions,
    ...(loadChecks.length ? { loadChecks } : {}),
    fixQueue: [],
    excluded: agg?.excluded ?? {},
    // which page each episode of the day was (lib/pages.mjs): {split, head, census: {<page key>: n, unknown: n}}
    pages: agg?.pages ? { split: agg.pages.split ?? null, head: agg.pages.head ?? null, census: agg.pages.census ?? {} } : null,
    labs: labItems,
    labPrev: labPrevOf(labItems, history, date, config),
    recheck: recheckOf(recheck),
    live: Array.isArray(live) ? live.filter((x) => x && typeof x === 'object') : null,
    main: mainHealth({ labItems, head, history, date, config }),
    cells: Array.isArray(cells) ? cells.filter((x) => x && typeof x === 'object') : null,
    // REQUESTS.md of the page's repository (origin/main), by the time he spoke: the fix queue names a note's entry
    requests: typeof requests === 'string' ? requestsIndex(requests) : Array.isArray(requests) ? requests : null,
    // last night's Play at 4x (play4xPanel), and the leak check of the store since its first lab start (leakCheck)
    play4x: play4xPanel(night, config, labsByDev),
    leak: leak && typeof leak === 'object' ? leak : null,
  };
  summary.fixQueue = fixQueue(summary, config);
  return summary;
}

// ---------- ghosts, the night's Play at 4x, the leak check, and what each device needs (DESIGN-v3 §4, §5, §7)

// Ghost targets per device, ghost frames per 1000 frames (his decision 6): config.json devices.<key>.ghostTarget
// [green, red]. Provisional until he sets them: the M5 [0, 2], as its skips ("this is the absolute top hardware, so
// things should always run without any skips there"), every other device [5, 20].
export const GHOST_TARGETS = Object.freeze({ m5: Object.freeze([0, 2]), other: Object.freeze([5, 20]) });
export function ghostTargetOf(config, key) {
  const t = deviceConf(config, key)?.ghostTarget;
  const set = Array.isArray(t) && t.length === 2 && t.every((x) => Number.isFinite(x));
  const [g, r] = set ? t : (GHOST_TARGETS[key] ?? GHOST_TARGETS.other);
  return { greenPer1k: g, redPer1k: r };
}
export const ghostBand = (per1k, t) => (!Number.isFinite(per1k) ? 'gray' : per1k > t.redPer1k ? 'red' : per1k <= t.greenPer1k ? 'green' : 'amber');
const ghostOf = (g, t) => (g && typeof g === 'object' ? {
  per1k: num(g.per1k), read: num(g.read) ?? 0, ghostFrames: num(g.ghostFrames) ?? 0, frames: num(g.frames) ?? 0,
  grade: typeof g.grade === 'string' ? g.grade : null, gradedShare: num(g.gradedShare), target: t, verdict: ghostBand(num(g.per1k), t),
} : null);

// What each device needs before the lab can run on it, and what he could set (DESIGN-v3 §4), from the refusal the
// night wrote: lib/night.mjs writes words only (a refused lab file is {reached: false, why, refused: true}), so they are
// read by their words; a `code`, if a later night writes one, is read first. -> {state, words, set}, set null when
// nothing of his would change it. The two refusals that come before any gate: the device code he has not approved,
// and no attended first run. The words are the page's, which speaks to him ("needs your word").
const LAB_CMD = 'node tools/jerk-daily/run.mjs';
const PHONE_SET = 'keep it on the charger, unlocked, with Chrome in front and Wireless debugging on, and keep the laptop awake; leave a tab other than Orbiflow in front, with nothing playing';
const NEEDS = [
  { state: 'approve', re: /no approved lab commit|labApproved|differs from the approved commit|approved commit \w+ is not in this checkout|approve the lab/i,
    words: () => 'needs your word: approve the lab',
    set: () => `your word on the lab's commit: ${LAB_CMD} --approve-lab prints what you would approve, and writes it with --yes` },
  // the attended run found that Chrome on the phone makes no browser context of the run's own (his decision 10)
  { state: 'decision-10', re: /no browser context|OwnProfile/i, words: () => "needs your word: its Chrome made no browser context of the run's own (decision 10)",
    set: (k) => `approvals.${k}OwnProfile: true in ~/.config/jerk-daily.json lets the run open its tabs in your own Chrome profile (the run clears its address's storage and closes its tabs, but the address stays in your history)` },
  { state: 'attended', re: /not yet tried with you there|attended first run|attended run/i, words: () => 'needs one attended first run',
    set: (k) => `be there once while ${LAB_CMD} --now --device ${k} --attended runs at smoke size, leaving the device untouched for its idle time (${k === 'm5' ? '15' : '10'} minutes)` },
  { state: 'tests', re: /lab's own tests failed|self-?test/i, words: () => "the lab's own tests failed", set: () => null },
  { state: 'not-attached', re: /not attached|no serial|advertising wireless debugging/i, words: () => 'not attached',
    set: (k, why) => (/no serial/i.test(why) ? `its serial in ~/.config/jerk-daily.json (devices.${k}.adbSerial), with Wireless debugging on and paired with the laptop`
      : k === 'pixel10' ? 'turn Wireless debugging on and pair it with the laptop; its serial goes in ~/.config/jerk-daily.json (devices.pixel10.adbSerial)'
        : "keep Wireless debugging on, attached to the laptop's adb") },
  { state: 'lid', re: /\blid\b|clamshell|laptop did not answer/i, words: (k, why) => (/laptop did not answer/i.test(why) ? 'the laptop did not answer (lid shut?)' : 'lid shut'),
    set: () => "leave the laptop's lid open on the charger" },
  { state: 'asleep', re: /display was asleep/i, words: () => 'the display was asleep',
    set: () => 'Lock Screen → Turn display off on power adapter when inactive: Never' },
  { state: 'demand', re: /on demand only/i, words: () => 'on demand only; nights if you set labs.pixel10',
    set: () => `for nights: labs.pixel10: "night" in ~/.config/jerk-daily.json, Stay awake, unlocked on the charger with a tab other than Orbiflow in front, and its attended first run; on demand: ${LAB_CMD} --now --device pixel10` },
  { state: 'off', re: /no lock check|not run at night/i, words: () => 'not run at night: no lock check that fails closed exists yet, and a run would have to open a browser on it',
    set: () => 'Auto-Lock: Never, the iPad unlocked on its charger in a stand, Remote Automation on, and your OK for a run to open a browser on it' },
  // no round ran at all (lib/night.mjs gapWords): the Intel's jobs, not the device (before 'in-use', whose /asleep/
  // would read "the Intel asleep" as the device's state)
  { state: 'jobs', re: /the jobs did not run|no night round ran|no night ran/i, words: (k, why) => why,
    set: () => "the night's jobs installed and loaded on the Intel (tools/jerk-daily/launchd/install.sh, then with --load), and the Intel awake on its charger from 01:00 to 05:30" },
  { state: 'stopped', re: /another tool/i, words: () => 'stopped: another tool was using it', set: () => null },
  { state: 'open-page', re: /Orbiflow page is open/i, words: (k, why) => why, set: () => 'leave a tab other than Orbiflow in front' },
  { state: 'playing', re: /playing|keeping the display awake/i, words: (k, why) => why, set: () => 'nothing playing when you leave it (what keeps it awake is named above; closing it is your call)' },
  { state: 'in-use', re: /in use|used in the last|locked|asleep|screen off|another app|on battery|busy|idle/i, words: (k, why) => why,
    set: (k) => (k === 'm5' ? 'leave it idle, unlocked, on the charger, with the lid open' : PHONE_SET) },
];
const needOf = (state, devKey, why = '') => {
  const n = NEEDS.find((x) => x.state === state);
  return { state, words: n.words(devKey, why), set: n.set(devKey, why) };
};
export function labNeeds(lab, devKey, mode = null) {
  if (devKey === 'mini') return lab && !lab.reached ? { state: 'refused', words: String(lab.why ?? 'not reached'), set: null } : null;
  if (!lab) {
    if (devKey === 'ipad') return needOf('off', devKey);
    if (mode === 'demand' && devKey === 'pixel10') return needOf('demand', devKey);
    return null;
  }
  if (lab.reached) return null;
  const why = String(lab.why ?? '').trim();
  const code = String(lab.code ?? lab.refusal ?? '');
  const hit = NEEDS.find((n) => (code && n.state === code) || n.re.test(code) || n.re.test(why));
  if (!hit) return { state: 'refused', words: why || 'not reached', set: null };
  return { state: hit.state, words: hit.words(devKey, why || hit.state), set: hit.set(devKey, why) };
}

// The night's Play at 4x (DESIGN-v3 §6, §7): the night's lab files (nights/<key>/lab-<device>.json, which run.mjs's lab
// step reads into the day's `labs`) laid out as a panel. Rows: the cells, those his notes named first (with the note's
// time), then the views he used most, then the rotation's prints × charts; columns: the M5, the Pixel 9, the Pixel 10
// and the mini (headless). A cell: ghost frames out of frames, pops, skips (devices only, never the mini's), shutter %,
// ms per frame. A device that was not reached carries its gate's words and what he could set (labNeeds).
// clocks-sweep's last line and its FAIL lines go under it, with the night's record (lib/night.mjs night.json): the
// approved commit and whether main's device code moved on, the self-test, and whether a sign of him ended the night.
//   night: night.json, or {key, labs: {<device>: LabResult}}, or a panel laid out already (returned as it is);
//   labs: {<device>: LabResult} when the night carries none (score's own, from the lab step).
// A lab's Play cells: its `cells` (the mini's, lib/lab/mini.mjs cellOfCase), else those of its scenarios that are Play
// (a source, a play@ cell, act play, or play=1 in the address); a cost trace is never one. Two scenarios of one cell on
// one device (the M5 holds a cell's plain address and his own) are added together.
export const PLAY4X_COLUMNS = Object.freeze(['m5', 'pixel9', 'pixel10', 'mini']);
const SOURCE_ORDER = { named: 0, used: 1, rotation: 2 };
const firstNum = (...xs) => xs.map(num).find((x) => x != null) ?? null;
const isPlayCase = (s) => s && typeof s === 'object' && s.kind !== 'cost' && (s.source in SOURCE_ORDER || /play@/i.test(String(s.cell ?? s.pace ?? ''))
  || /^play\b/i.test(String(s.act ?? '')) || /(?:^|&)play=1(?:&|$)/.test(String(s.hash ?? '')) || s.kind === 'play');
function play4xCell(s, headless) {
  const frames = firstNum(s.frames, s.ghost?.frames);
  const ghostFrames = firstNum(s.ghostFrames, s.ghost?.ghostFrames, s.ghosts);
  const grade = [s.grade, s.ghostGrade, s.ghost?.grade].find((x) => typeof x === 'string' && x) ?? null;
  return {
    frames, ghostFrames,
    ghostPer1k: frames > 0 && ghostFrames != null ? round2((1000 * ghostFrames) / frames) : null,
    pops: firstNum(s.pops, s.ghost?.pops),
    skips: headless ? null : firstNum(s.skips),
    shutterPct: firstNum(s.shutterPct, s.shutterCoveredPct, s.ghost?.shutterCoveredPct),
    msPerFrame: firstNum(s.msPerFrame, s.costP50Ms, s.perf?.p50, s.perf?.medianMs),
    grade,
    status: typeof s.status === 'string' ? s.status : null,
    ...(typeof s.why === 'string' && s.why && s.status && s.status !== 'measured' ? { why: s.why } : {}),
    errors: Array.isArray(s.errors) ? s.errors.map(String) : [],
  };
}
// A second scenario of the same cell on the same device: counts added, shutter share and cost weighted by frames.
function addCell(a, b) {
  const sum = (x, y) => (x == null && y == null ? null : (x ?? 0) + (y ?? 0));
  const fa = a.frames ?? 0, fb = b.frames ?? 0;
  const mean = (x, y) => (x == null ? y : y == null ? x : fa + fb > 0 ? round2((x * fa + y * fb) / (fa + fb)) : x);
  const frames = sum(a.frames, b.frames), ghostFrames = sum(a.ghostFrames, b.ghostFrames);
  return {
    ...a, frames, ghostFrames,
    ghostPer1k: frames > 0 && ghostFrames != null ? round2((1000 * ghostFrames) / frames) : null,
    pops: sum(a.pops, b.pops), skips: a.skips == null && b.skips == null ? null : sum(a.skips, b.skips),
    shutterPct: mean(a.shutterPct, b.shutterPct), msPerFrame: mean(a.msPerFrame, b.msPerFrame),
    grade: [a.grade, b.grade].filter(Boolean).reduce((x, y) => (x == null || (GRADE_RANK[y] ?? -1) > (GRADE_RANK[x] ?? -1) ? y : x), null),
    status: a.status === 'measured' || b.status === 'measured' ? 'measured' : a.status ?? b.status,
    errors: [...a.errors, ...b.errors],
  };
}
const GRADE_RANK = { none: 0, mild: 1, moderate: 2, severe: 3 };
const nightLabsOf = (night) => (night?.labs && typeof night.labs === 'object' ? night.labs
  // the old shape: the labs themselves, keyed by device
  : night && typeof night === 'object' && !night.devices && !night.rounds && PLAY4X_COLUMNS.some((k) => night[k] && typeof night[k] === 'object' && ('reached' in night[k] || 'target' in night[k])) ? night : null);
export function play4xPanel(night, config, labs = null) {
  if (night && typeof night === 'object' && Array.isArray(night.columns) && Array.isArray(night.rows)) return night; // laid out already (a summary's own)
  const n = night && typeof night === 'object' ? night : null;
  const src = nightLabsOf(n) ?? (labs && typeof labs === 'object' && Object.keys(labs).length ? labs : null);
  if (!n && !src) return null;
  const labOf = (k) => (!src ? null : Array.isArray(src) ? src.find((x) => labDevKey(x, config) === k || x?.target === k) ?? null : src[k] ?? null);
  const keys = PLAY4X_COLUMNS.filter((k) => k === 'mini' || deviceConf(config, k));
  const rows = new Map();
  // Two named views of one cell from two of his notes (the same class, print, chart and pace; mini.md item 6) keep a row
  // each: a named scenario goes to the row of its note, else to the cell's row that holds no note yet, else to a row of
  // its own. The same note's view lines up on every machine (playCellsFor gives each the cell's first note); a
  // scenario without a note lines up by cell, and a device's two addresses of one cell are still added together.
  const noteOfRow = new Map();
  const rowIdOf = (cellId, note) => {
    if (!note) return cellId;
    let free = null;
    for (const [id, r] of rows) {
      if (r.key !== cellId) continue;
      const held = noteOfRow.get(id) ?? null;
      if (held === note) return id;
      if (held == null && free == null) free = id;
    }
    return free ?? (rows.has(cellId) ? `${cellId}\u0000${note}` : cellId);
  };
  const columns = keys.map((k) => {
    const lab = labOf(k);
    const dev = deviceConf(config, k);
    const headless = k === 'mini';
    const col = { key: k, label: dev?.label ?? (k === 'mini' ? 'M4 mini' : k), short: dev?.short ?? k, headless, reached: !!lab?.reached,
      ran: !!lab, why: lab && !lab.reached ? String(lab.why ?? 'not reached') : null, needs: labNeeds(lab, k, labMode(k, config)),
      ranAt: lab?.ranAt ?? null, build: lab?.build ?? null, stoppedBy: lab?.stoppedBy ?? null };
    const cases = !lab?.reached ? [] : Array.isArray(lab.cells) ? lab.cells : (Array.isArray(lab.scenarios) ? lab.scenarios : []).filter(isPlayCase);
    col.cells = cases.length;
    for (const s of cases) {
      if (!s || typeof s !== 'object') continue;
      const cellId = String(s.cell ?? s.key ?? s.view ?? s.id ?? '');
      if (!cellId) continue;
      const note = s.named && typeof s.named === 'object' && s.named.noteId != null && s.named.noteId !== '' ? String(s.named.noteId) : null;
      const id = rowIdOf(cellId, note);
      if (note && noteOfRow.get(id) == null) noteOfRow.set(id, note);
      const row = rows.get(id) ?? { key: cellId, view: s.view ?? null, hash: s.hash ?? s.url ?? null, rate: null, source: null, named: null, used: null, cells: {} };
      row.hash = row.hash ?? s.hash ?? s.url ?? null;
      row.rate = row.rate ?? num(s.rate);
      const from = s.source in SOURCE_ORDER ? s.source : s.named ? 'named' : null;
      if (from && (row.source == null || SOURCE_ORDER[from] < (SOURCE_ORDER[row.source] ?? 9))) row.source = from;
      if (s.named && typeof s.named === 'object') row.named = row.named ?? { time: s.named.time ?? null, noteId: s.named.noteId ?? null, devKey: s.named.devKey ?? null };
      if (num(s.rank) != null) row.used = row.used == null ? num(s.rank) : Math.min(row.used, num(s.rank));
      row.view = row.view ?? s.view ?? null;
      const c = play4xCell(s, headless);
      row.cells[k] = row.cells[k] ? addCell(row.cells[k], c) : c;
      rows.set(id, row);
    }
    return col;
  });
  const order = (r) => [SOURCE_ORDER[r.source] ?? 3, r.source === 'named' ? String(r.named?.time ?? '') : '', r.used ?? 1e9];
  const list = [...rows.values()].sort((a, b) => {
    const x = order(a), y = order(b);
    return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2] || String(a.view ?? a.key).localeCompare(String(b.view ?? b.key));
  });
  const mini = labOf('mini');
  const sw = n?.sweep ?? n?.clocksSweep ?? mini?.clocksSweep ?? mini?.sweep ?? null;
  const sweep = sw && typeof sw === 'object'
    ? { line: typeof sw.line === 'string' ? sw.line : typeof sw.last === 'string' ? sw.last : null, fails: (Array.isArray(sw.fails) ? sw.fails : []).map(String), ran: sw.ran !== false,
      ...(Number.isSafeInteger(sw.cases) && sw.cases >= 0 && { cases: sw.cases }),
      ...(Number.isSafeInteger(sw.failed) && sw.failed >= 0 && { failed: sw.failed }),
      ...(sw.timedOut === true && { timedOut: true }),
      ...(typeof sw.why === 'string' && sw.why ? { why: sw.why } : {}) }
    : null;
  const out = { key: n?.key ?? n?.date ?? mini?.night ?? null, columns, rows: list, sweep };
  // the night's record (night.json): what it ran, and what ended it
  const a = n?.approval;
  if (a && typeof a === 'object') out.approval = { ok: a.ok === true, short: a.short ?? null, why: a.ok ? null : a.why ?? null, moved: typeof a.words === 'string' && a.words ? a.words : null };
  if (n?.selftest && typeof n.selftest === 'object') out.selftest = { ok: n.selftest.ok === true, at: n.selftest.at ?? null, fail: num(n.selftest.fail) };
  if (n?.ended && typeof n.ended === 'object') out.ended = { by: n.ended.by ?? null, at: n.ended.at ?? null, why: n.ended.why ?? null };
  return out;
}

// The leak check at 06:05 (DESIGN-v3 §5), on the store synced then: every episode since the night's first lab start.
// A leak: an explicit machine run on any host, or a row whose host is neither github-pages nor spacesheep (a lab copy on 127.0.0.1 could only arrive as
// `local`; a host not given is not trusted either). Listed, not a leak: an episode from a device the lab ran on,
// inside that run's window plus a minute, from github-pages or spacesheep (his own tab flushing as the lab's came to
// the front). `runs`: [{devKey, start, end}] in ms; `firstStart` defaults to the first run's start. -> {firstStart,
// checked, leaks: [{id, ts, devKey, host}], listed: [...], ok}, ok null when no lab copy ran.
const LIVE_HOSTS = new Set(['github-pages', 'spacesheep']);
export function leakCheck({ episodes = [], runs = [], firstStart = null, graceMs = 60_000 } = {}) {
  const rs = (runs || []).filter((r) => r && Number.isFinite(r.start)).map((r) => ({ ...r, end: Number.isFinite(r.end) ? r.end : r.start }));
  const first = Number.isFinite(firstStart) ? firstStart : rs.length ? Math.min(...rs.map((r) => r.start)) : null;
  if (first == null) return { firstStart: null, checked: 0, leaks: [], listed: [], ok: null };
  const leaks = [], listed = [];
  let checked = 0;
  for (const e of episodes || []) {
    if (!e || !Number.isFinite(e.ts) || e.ts < first) continue;
    checked++;
    const row = { id: e.id ?? null, ts: e.ts, devKey: e.devKey ?? null, host: e.host || null };
    if (!isUserEpisode(e) || !LIVE_HOSTS.has(e.host)) { leaks.push(row); continue; }
    if (rs.some((r) => r.devKey && r.devKey === e.devKey && e.ts >= r.start && e.ts <= r.end + graceMs)) listed.push(row);
  }
  return { firstStart: first, checked, leaks, listed, ok: leaks.length === 0 };
}
// The runs of a night, for leakCheck: [{devKey, start, end}] in ms. From night.json (lib/night.mjs): each device's
// run window and the mini's (its firstLabStartAt is the leak check's firstStart). Else from the lab files: each lab
// that ran, by its window, its startedAt and endedAt, or its start and duration; a refusal is no run (its ranAt is the
// time it was refused), nor is a lab that was not reached and gives no window.
const msOf = (x) => (Number.isFinite(x) ? x : typeof x === 'string' && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null);
export function nightRuns(night, config) {
  if (!night || typeof night !== 'object') return [];
  const out = [];
  if (night.devices && typeof night.devices === 'object' && !Array.isArray(night.devices)) {
    for (const [k, d] of Object.entries(night.devices)) {
      const from = msOf(d?.window?.from);
      if (from != null) out.push({ devKey: k, start: from, end: msOf(d.window.to) ?? from });
    }
    const m = msOf(night.mini?.window?.from);
    if (m != null) out.push({ devKey: 'mini', start: m, end: msOf(night.mini.window.to) ?? m });
    if (out.length || !night.labs) return out;
  }
  const labs = night.labs && typeof night.labs === 'object' ? night.labs : night;
  const list = Array.isArray(labs) ? labs : Object.entries(labs).map(([k, v]) => (v && typeof v === 'object' ? { devKey: k, ...v } : null)).filter(Boolean);
  return list.map((l) => {
    if (l.refused === true) return null;
    const start = msOf(l.window?.from ?? l.startedAt ?? l.start ?? (l.reached ? l.ranAt : null));
    const end = msOf(l.window?.to ?? l.endedAt ?? l.end) ?? (start != null && Number.isFinite(l.durationMs) ? start + l.durationMs : start);
    return start == null ? null : { devKey: labDevKey(l, config) ?? l.devKey ?? null, start, end };
  }).filter(Boolean);
}
// The night's first lab start, for leakCheck: night.json's own, else the earliest run.
export const nightFirstStart = (night, config) => msOf(night?.firstLabStartAt) ?? (nightRuns(night, config).reduce((m, r) => (m == null || r.start < m ? r.start : m), null));

// ---------- fix queue ----------

function culpritsLine(live, label) {
  const c = Object.entries(live?.culprits ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!c.length) return null;
  return `What the page blames on the ${label} today: ${c.map(([k, n]) => `${CULPRIT_WORDS[k] ? `${CULPRIT_WORDS[k]} (${k})` : k} ${fmtInt(n)}`).join(', ')}.`;
}
function buildMark(r) {
  const w = lagWords(r);
  // another repository's build says whose, so an agent in this repository does not look for it here
  const repo = r.repoName && !(w && w.includes(r.repoName)) ? ` (${r.repoName})` : '';
  if (r.onMain === false) return `${repo}, ${w}`;
  if (r.stale === true && w) return `${repo}, ${w}`;
  return r.repoName ? ` (${r.repoName})` : '';
}
// The builds the device ran, most counted skips first, each marked when it is not on main or is stale.
function buildsLine(d, label) {
  const rows = (d?.buildsBySkips ?? []).slice(0, 4);
  if (!rows.length) return null;
  const words = rows.map((r) => (r.skips != null && r.frames != null
    ? `${r.build}${buildMark(r)}: ${fmtInt(r.skips)} skips in ${fmtInt(r.frames)} frames (${fmtRate(r.per1k)} per 1000)`
    : `${r.build}${buildMark(r)}: ${fmtInt(r.episodes ?? 0)} episodes`));
  const more = (d.buildsBySkips.length > rows.length) ? `; and ${d.buildsBySkips.length - rows.length} more` : '';
  return `Builds the ${label} ran today, most counted skips first: ${words.join('; ')}${more}.`;
}
function offMainLine(d, label) {
  const o = d?.offMain;
  if (!o) return null;
  const onMain = o.mainPer1k != null
    ? `on main's builds it ran at ${fmtRate(o.mainPer1k)} skips per 1000 frames (${fmtInt(o.mainSkips)} skips in ${fmtInt(o.mainFrames)} frames)`
    : "main's builds drew no frames on it today";
  return `One build that is not on main, ${o.build}${o.subject ? ` ("${o.subject}")` : ''}, holds ${fmtPct(o.share)} of the ${label}'s counted skips today; ${onMain}. Check that main has the problem before you look for its cause.`;
}
// One wording for a device's numbers in one view, so two reasons naming the same view say it once (the queue dedupes
// evidence by its text).
function viewLine(summary, devKey, view, label, fallback = null) {
  const c = viewCell(summary, view, devKey) ?? fallback;
  if (!c || !Number.isFinite(c.per1k)) return null;
  const t = summary.devices?.[devKey]?.target ?? {};
  const skips = Number.isFinite(c.skips) ? c.skips : Math.round((c.per1k * (c.frames ?? 0)) / 1000);
  const pops = Number.isFinite(c.pops) ? `, ${popWords(c)}` : '';
  return `In this view on the ${label} today: ${fmtRate(c.per1k)} skips per 1000 frames (${fmtInt(skips)} skips in ${fmtInt(c.frames)} frames${pops}; target ${t.greenPer1k}, red line ${t.redPer1k}).`;
}
export const targetWords = (t) => (t?.greenPer1k === 0 ? 'no skips at all' : `at most ${t?.greenPer1k} ${t?.greenPer1k === 1 ? 'skip' : 'skips'} per 1000 frames`);

function verdictLine(summary, devKey, label) {
  const d = summary.devices?.[devKey];
  if (!d) return null;
  const t = d.target ?? {};
  const head = { red: 'red', amber: 'amber', green: 'green', gray: 'without data' }[d.verdict] ?? d.verdict;
  const missed = (summary.notes?.items ?? []).filter((n) => n.devKey === devKey && n.category === 'jerk' && n.caught === 'no').length;
  const why = missed ? ` ${missed > 1 ? `${missed} jerk notes` : 'a jerk note'} about it ${missed > 1 ? 'were' : 'was'} missed by the instruments;` : '';
  const how = d.source === 'lab' ? ' in the lab' : d.scope === 'attended' ? ' while you used it' : '';
  return `The ${label} is ${head} today:${why} ${fmtRate(d.per1k)} skips per 1000 frames over ${fmtInt(d.frames)} frames${how} (target ${t.greenPer1k}, red line ${t.redPer1k}).`;
}

const idList = (ids, max = 10) => (ids.length > max ? `${ids.slice(0, max).join(', ')} and ${ids.length - max} more` : ids.join(', '));
const noteById = (summary, id) => (summary.notes?.items ?? []).find((n) => n.id === id) ?? null;
// A note's build in words: "build 7b9d0f3, 15 commits / 9.2 h behind main" (just the build when it is current).
function noteBuildWords(n, summary) {
  if (!n?.build) return null;
  const lag = withUse(lagOf(n.build, summary.builds?.resolved, { staleHours: summary.builds?.staleHours ?? DEFAULTS.staleHours }), n.useLag);
  const w = lag.onMain === false || lag.stale === true ? lagWords(lag) : null;
  return `build ${n.build}${w ? `, ${w}` : ''}`;
}
// A note in the evidence, worded the same wherever it comes from (the queue drops evidence it already has).
const noteLine = (n, summary, config) => {
  const b = noteBuildWords(n, summary);
  return `The note of ${noteWhen(n, config) || 'an unknown time'}${b ? ` (${b})` : ''}: "${n.text ?? ''}"`;
};
const noteWhyLine = (n) => (!n.why ? null : n.caught === 'no' ? `Why the instruments missed it: ${n.why}`
  : n.caught === 'partly' ? `What the instruments caught of it: ${n.why}` : `What the instruments saw: ${n.why}`);

// A note's device in words: one of the five by its names; 'other' (a device outside the five) and none, plainly.
// The device tile describes a family. An individual return can identify
// a different iPad from the one named in the default lab configuration.
const tabletModel = n => n?.devKey === 'ipad' && ['M1', 'M4'].includes(n.devModel) ? n.devModel : null;
export const tabletLabel = n => tabletModel(n) ? tabletModel(n) + ' iPad Pro' : null;
function noteDevice(config, key, n) {
  const dev = deviceConf(config, key);
  if (tabletModel(n)) return { dev, short: 'iPad ' + n.devModel, label: tabletLabel(n) };
  if (dev) return { dev, short: dev.short ?? dev.label ?? key, label: dev.label ?? key };
  if (key === 'other') return { dev: null, short: 'Another device', label: 'a device outside the five' };
  return { dev: null, short: key ? String(key) : 'Unknown device', label: key ? String(key) : 'an unknown device' };
}

// Where a note's view opens: its own address (the re-check queue has the note episode's), else the day's view table.
function noteUrl(n, summary) {
  if (n?.surfaceMixed) return null;
  if (n?.url) return n.url;
  if (n?.source === 'typed') return null;
  const r = (summary.recheck ?? []).find((x) => x?.noteId === n?.id && x.link && sameSurface(x, n));
  if (r) return r.link;
  const cell = viewCell(summary, n?.view, n?.devKey);
  return cell?.url && sameSurface(cell, n) ? cell.url : null;
}

function pressureLabel({ group, peak }) {
  if (peak) return peak + ' CPU pressure';
  if (group === 'pressure') return 'high CPU pressure';
  if (group === 'lower') return 'nominal or fair CPU pressure';
  return 'CPU pressure unknown';
}

export function returnPressure(r) {
  if (r.status !== 're-seen') return '';
  const f = r.followUp?.episodeId != null ? r.followUp : null;
  const first = returnLoad(r, r.reSeenEpisodeId, r.reSeenLoad);
  const selected = f ? returnLoad(r, f.episodeId, f.load) : first;
  if (!selected.group && !first.group) return '';
  function describe(id, load) {
    const where = id != null ? 'Episode ' + id : 'The return visit';
    const extra = load.detail ? ' (' + load.detail + ')' : '';
    if (load.group === 'pressure' || load.group === 'lower') return where + ' had ' + pressureLabel(load) + extra + '.';
    return 'CPU pressure was unknown for ' + (id != null ? 'episode ' + id : 'the return visit') + extra + '.';
  }
  const prefix = f && f.episodeId !== r.reSeenEpisodeId && first.group
    ? describe(r.reSeenEpisodeId, first) + ' ' : '';
  const advice = selected.group === 'pressure' ? ' Repeat at lower pressure before attributing a slowdown to the build.' : '';
  return prefix + describe(f?.episodeId ?? r.reSeenEpisodeId, selected) + advice;
}

function describeReading(m, pressure) {
  const s = m.responseOnly;
  const separate = s ? ` In episode ${s.episodeId} on ${s.build} (${pressure(s)}), ${s.input} response · ` +
    `${dragSubmission(s.ms, s.dispatchMs)}. The trace shows no new movement on that contact. The gesture and display time are unknown.` : '';
  if (m.episodeId == null) return `No matching return measurement for ${m.label} yet.${separate}`;
  const w = m.longestWait;
  const peak = w ? ` Longest observed interval in episode ${w.episodeId} on ${w.build} (${pressure(w)}) · ${w.detail}.` : '';
  const c = m.comparison;
  const other = c ? ` Compare episode ${c.episodeId} on ${c.build} (${pressure(c)}) · ${c.detail}.` : '';
  return `Return measurement for ${m.label} in episode ${m.episodeId} on ${m.build} (${pressure(m)}) · ${m.detail}.${other}${peak}${separate}`;
}

export function returnReading(r, separator = ' ') {
  const m = r.measurement;
  if (!m) return '';
  const rows = [m, ...(m.also || [])];
  const pressure = sample => {
    const load = returnLoad(r, sample.episodeId, sample.load);
    return pressureLabel(load) + (load.detail ? ', ' + load.detail : '');
  };
  return rows.map(row => describeReading(row, pressure)).join(separator) +
    (rows.some(row => row.episodeId != null) ? ' Visual result unverified.' : '');
}

// The original meter verdict belongs to the original episode. A commit
// citing that exact note and an attended return are separate evidence.
// A typed report can name the display fix after a measurement commit.
function linkedChange(n, summary) {
  const r = summary.recheck?.find(r => r?.noteId === n.id && r.devKey === n.devKey && tabletModel(n) === tabletModel(r) &&
    r.fixCommit && sameSurface(r, n) && (!r.browser || !n.browser || r.browser === n.browser) &&
    (!r.view || !n.view || r.view.replaceAll('∗', '*') === n.view.replaceAll('∗', '*')));
  if (!r) return null;
  const lead = `${r.explicitFix ? 'Fix explicitly linked to' : 'First change linked to'} ${n.id} on main · ${r.fixCommit}. `;
  if (r.status === 'reopened') {
    const later = r.reopenedBy?.noteId ? ' in ' + r.reopenedBy.noteId : '';
    return (lead + `A similar complaint followed${later}. Compare both recordings. ` + returnReading(r)).trim();
  }
  if (r.status === 're-seen') {
    const episode = r.reSeenEpisodeId == null ? 'a later visit' : `episode ${r.reSeenEpisodeId}`;
    const build = r.reSeenBuild ? ' on ' + r.reSeenBuild : '';
    const action = r.reSeenAction ? ' (' + r.reSeenAction + ')' : '';
    const pressure = returnPressure(r);
    const measurement = returnReading(r);
    const visit = lead + `Same device and view in ${episode}${build}${action}. ` +
      (pressure ? pressure + ' ' : '') + (measurement ? measurement + ' ' : '');
    if (!r.followUp) return visit + 'Verify the gesture and detector before closing.';
    const f = r.followUp;
    return visit + (f.episodeId == null ? `No matching ${f.action} action recorded yet.` :
      `Check ${f.action} in episode ${f.episodeId} on ${f.build} against the original recording.`);
  }
  if (r.status !== 'waiting') return null;
  if (r.liveTs == null) return lead + 'No recording yet shows a build containing this change.';
  if (r.seeable === false) return lead + 'The recorded view names do not identify this view. Verify it manually.';
  return lead + 'A build containing it has run. No matching return on this device and view yet.';
}

// Use only the selected episode's symptom probes. An agreement row can
// describe a different meter, and a different visit cannot fill a gap.
function originalRow(summary, id) {
  const c = summary.reportCoverage;
  if (!c || c.date !== summary.date) return null;
  return c.rows.find(r => r.id === id) ?? c.queueOnly?.find(r => r.id === id) ?? c.meterRows?.find(r => r.id === id);
}

export function queueReadings(summary, item) {
  const result = [];
  for (const id of item.noteIds ?? []) {
    const n = noteById(summary, id), row = originalRow(summary, id);
    if (!n || !row || (row.episodeId != null && row.episodeId !== n.episodeId) ||
        (row.exit && row.exit.id !== n.episodeId)) continue;
    const saved = row.checks.filter(m => m.detail).map(m => m.label + ' · ' + m.detail);
    const absent = row.checks.filter(m => !m.detail).map(m => m.label);
    const missing = absent.length ? 'No reading for ' + absent.join(', ') : !saved.length ? 'No specific measurement for this report' : '';
    const decisions = (summary.verdicts?.rows ?? []).filter(v => v.date === summary.date && v.id === id && v.outcome &&
      (v.basis === 'explicit' || v.episodeId == null || (row.episodeId != null && v.episodeId === row.episodeId)))
      .map(v => v.meter + ' · ' + v.outcome.replace('-', ' ') + (v.basis === 'explicit' ? ' (reported)' : ''));
    const excluded = row.exit?.excluded;
    const context = excluded ? `${excluded} ${excluded === 1 ? 'skip' : 'skips'} excluded at exit` : '';
    result.push({ id, episodeId: row.episodeId, episodeTs: row.episodeTs, exit: row.exit, build: n.build,
      missing, lines: [row.reason, context, ...decisions, ...saved].filter(Boolean) });
  }
  return result;
}

function measurementLines(summary, item) {
  return queueReadings(summary, item).flatMap(r => [
    `- Original measurements for ${r.id}` + (r.episodeId ? ' · Episode ' + r.episodeId :
      r.exit ? ' · Exit episode ' + r.exit.id + ' for context only' : ''),
    ...[r.missing, ...r.lines].filter(Boolean).map(line => '  - ' + line),
  ]);
}

function measuredMotion(n, summary) {
  // The summary of the solver alone cannot rule out a zoom or viscosity
  // change. Prefer the selected probe when working from the day's archive.
  const row = originalRow(summary, n.id);
  return row ? row.checks.some(m => m.label === 'fixed-camera Jets motion' && m.detail) : hasJetMeasurements(n.jetMotion);
}

function noteCandidate(n, summary, config, kind) {
  const { short, label } = noteDevice(config, n.devKey, n);
  const at = noteClock(n, config);
  const tabs = n.symptoms?.includes('tc-tab-jump');
  const fringe = n.symptoms?.includes('jets-fringe');
  const unfold = n.symptoms?.includes('unfold-seams');
  const pole = n.symptoms?.includes('riemann-pole');
  const ring = n.symptoms?.includes('ring-wrap');
  const release = n.symptoms?.includes('release-turn');
  const discrepancy = n.symptoms?.includes('tc-discrepancy');
  const simulation = n.symptoms?.includes('simulation-speed');
  const what = simulation ? 'slow simulation' : n.category === 'jerk' ? 'jerk' : 'visual fault';
  const linked = linkedChange(n, summary);
  const ev = [noteLine(n, summary, config), linked, noteWhyLine(n)].filter(Boolean);
  const episodes = n.evidenceEpisodes ?? n.episodes ?? [];
  if (episodes.length) ev.push(`Telemetry episodes around the note${n.browser ? ' in ' + n.browser : ''}: ${idList(episodes)}.`);
  const vl = !tabs && !fringe && !unfold && !pole && !ring && !release && !surfaceGroup(n) && !tabletModel(n) && viewLine(summary, n.devKey, n.view, label);
  if (vl) ev.push(vl);
  const where = n.view ? ` in ${displayView(n.view)}` : '';
  return {
    kind, devKey: n.devKey ?? null, view: n.view ?? null,
    ...(tabletModel(n) && { devModel: n.devModel }),
    url: noteUrl(n, summary),
    title: fringe ? `${short} · verify Jets fringing${where} (${at || 'time unknown'})`
      : unfold ? short + ' · verify Unfold seams' + where + ' (' + (at || 'time unknown') + ')'
      : pole ? short + ' · verify Riemann pole coverage' + where + ' (' + (at || 'time unknown') + ')'
      : ring ? `${short} · verify the conformal ring join${where} (${at || 'time unknown'})`
      : release ? `${short} · verify release direction${where} (${at || 'time unknown'})`
      : tabs ? `${short} · verify the Time + Color tab shift${where} (${at || 'time unknown'})`
      : discrepancy ? `${short} · verify Time + Color dye discrepancy${where} (${at || 'time unknown'})`
      : kind === 'timing' ? `${short} · check irregular frame timing${where} (${at || 'time unknown'})`
      : simulation ? `${short} · ${measuredMotion(n, summary) ? 'compare' : 'measure'} fluid motion${where} (${at || 'time unknown'})`
      : linked ? `${short} · verify the ${what} reported at ${at || 'an unknown time'}${where}` : kind === 'detector'
      ? `${short}: make the instrument see the ${what} you noticed at ${at || 'an unknown time'}${where}; you said the meter missed it`
      : `${short}: the ${what} you noticed at ${at || 'an unknown time'}${where}, missed by the instruments`,
    evidence: ev, noteIds: [n.id], episodes: [...episodes], build: n.build ?? null,
  };
}

function viewCandidate(dev, kind, summary, config, S) {
  const d = summary.devices?.[dev.key];
  if (!d) return null;
  const t = d.target ?? dev.target ?? {};
  const label = d.label ?? dev.label, short = d.short ?? dev.short ?? dev.key;
  const word = kind === 'red-view' ? 'red' : 'amber';
  const w = d.source === 'live' ? worstLiveView(d.live, summary, dev.key, S, t.greenPer1k ?? 0) : d.source === 'lab' ? worstLabView(d.lab) : null;
  if (w && w.per1k > (t.greenPer1k ?? 0)) {
    const replay = needsLoadCheck(w.load, S, rate => rate > (t.greenPer1k ?? 0));
    const ev = [
      w.lab
        ? `In the lab (scenario ${w.scenario}) on the ${label}: ${fmtRate(w.per1k)} skips per 1000 frames (${fmtInt(w.skips)} skips in ${fmtInt(w.frames)} frames; target ${t.greenPer1k}, red line ${t.redPer1k}).`
        : viewLine(summary, dev.key, w.view, label, w),
      verdictLine(summary, dev.key, label),
      culpritsLine(d.live, label),
    ].filter(Boolean);
    return {
      kind: replay ? 'load-check' : kind, devKey: dev.key, view: w.view, url: w.url,
      title: replay ? `${short} · ${displayView(w.view)} — repeat under lower CPU pressure` : `${short} is ${word}: its worst view, ${displayView(w.view)}, has ${fmtRate(w.per1k)} skips per 1000 frames`,
      evidence: ev, noteIds: [], episodes: [], build: d.buildsBySkips?.[0]?.build ?? (w.lab ? d.lab?.build ?? null : null),
    };
  }
  // Amber or red by a jerk note alone (a missed one first): the note's view is the place to start.
  const jerks = (summary.notes?.items ?? []).filter((x) => x.devKey === dev.key && x.category === 'jerk' && x.caught !== 'no-telemetry');
  const n = jerks.find((x) => x.caught === 'no') ?? jerks[0];
  if (!n) return null;
  const at = noteClock(n, config);
  return {
    kind, devKey: dev.key, view: n.view ?? null, url: noteUrl(n, summary),
    title: `${short} is ${word}: the jerk you noticed at ${at}${n.view ? ` in ${displayView(n.view)}` : ''}`,
    evidence: [noteLine(n, summary, config), noteWhyLine(n), verdictLine(summary, dev.key, label)].filter(Boolean),
    noteIds: [n.id], episodes: [...(n.evidenceEpisodes ?? n.episodes ?? [])], build: n.build ?? null,
  };
}

function regressionCandidate(r, summary, config, S) {
  const dev = deviceConf(config, r.devKey);
  const d = summary.devices?.[r.devKey];
  const label = d?.label ?? dev?.label ?? r.devKey, short = d?.short ?? dev?.short ?? r.devKey;
  let view = r.view ?? null, url = r.url ?? null;
  if (!view) {
    const w = d?.source === 'lab' ? worstLabView(d.lab) : worstLiveView(d?.live, summary, r.devKey, S, d?.target?.greenPer1k ?? 0);
    view = w?.view ?? null;
    url = w?.url ?? null;
  } else url = url ?? viewCell(summary, view, r.devKey)?.url ?? null;
  const ev = [
    `Got worse${r.view ? ' in this view' : ` on the ${label} over the whole day`}: ${fmtRate(r.to)} skips per 1000 frames today against a median of ${fmtRate(r.from)} on ${r.days} of the 7 days before${r.frames ? ` (${fmtInt(r.frames)} frames today)` : ''}.`,
  ];
  if (!r.view && view) ev.push(`Its worst view today is ${view}: start there.`);
  return {
    kind: 'regression', devKey: r.devKey, view, url,
    title: r.view
      ? `${short}: ${displayView(r.view)} got worse, ${fmtRate(r.to)} skips per 1000 frames against a 7-day median of ${fmtRate(r.from)}`
      : `${short} got worse over the day: ${fmtRate(r.to)} skips per 1000 frames against a 7-day median of ${fmtRate(r.from)}`,
    evidence: ev, noteIds: [], episodes: [], build: d?.buildsBySkips?.[0]?.build ?? null,
  };
}

// A shared surface and print do not link a complaint to unrelated controls or to a different chart.
// Older summaries without a category or chart retain their existing signature/print match.
const sigPrintOf = (view) => {
  const p = String(view ?? '').replace(/∗/g, '*').toLowerCase().split(' · ').map((x) => x.trim());
  return p.length >= 2 ? `${p[0]} · ${p[1]}` : p[0] || '';
};
function earlierFor(it, summary) {
  if (!it.view || !Array.isArray(summary.recheck)) return [];
  const want = sigPrintOf(it.view);
  const chart = it.view.split(' · ')[2];
  const source = noteById(summary, it.noteIds[0]) ?? it;
  const first = Math.min(...it.noteIds.map(id => noteById(summary, id)?.ts).filter(Number.isFinite));
  const browser = source.browser;
  return summary.recheck.filter((r) => {
    if (!r || r.devKey !== it.devKey || it.noteIds.includes(r.noteId) || (r.category && !PROBLEM.has(r.category))) return false;
    if (Number.isFinite(first) && (!Number.isFinite(r.noteTs) || r.noteTs >= first)) return false;
    if (!sameSurface(source, r) || tabletModel(source) !== tabletModel(r)) return false;
    const priorChart = r.chart || r.view?.split(' · ')[2];
    if ((chart && priorChart && chart !== priorChart) || (browser && r.browser && browser !== r.browser)) return false;
    return (r.sig && r.print ? sigPrintOf(`${r.sig} · ${r.print}`) : sigPrintOf(r.view)) === want;
  });
}
// What became of an earlier note's fix, in words that read the same on the page and in a prompt.
export const RECHECK_WORDS = Object.freeze({
  waiting: 'not opened again in that view on that device since',
  're-seen': 'opened again since, with no later note about it',
  reopened: 'a later note named the view again',
});
function earlierLine(r, config) {
  const live = whenText(r.liveTs, config);
  const fix = !r.fixCommit ? '' : live
    ? ` First linked change ${r.fixCommit} has been live since ${live}. Status · ${RECHECK_WORDS[r.status] ?? r.status}.`
    : ` No recording shows a build containing ${r.fixCommit} yet.`;
  return `An earlier note about this view, ${whenText(r.noteTs, config) ?? 'on an earlier day'}: "${r.text ?? ''}" (note ${r.noteId}).${fix}`;
}

// The device class decides how to reproduce it away from his hands.
export function deviceClass(dev, live) {
  const s = `${dev?.label ?? ''} ${live?.label ?? ''} ${dev?.match?.dev ?? ''}`;
  if (/iPad|iPhone|iOS/i.test(s)) return 'ios';
  if (/Pixel|Android/i.test(s)) return 'android';
  return 'desktop';
}
const reEscape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

// His screens as orbiflow names them (tools/lib/devices.mjs: the sizes his devices reported to the telemetry), for the
// replays a prompt names; a size is never written here (orbiflow AGENTS.md: "A size comes from tools/lib/devices.mjs").
// The mini has no entry there: its replays stand at the laptop's size, and say so.
const SCREENS = await (async () => {
  try { return (await import(new URL('../../lib/devices.mjs', import.meta.url).href)).DEVICES ?? null; } catch { return null; }
})();
const SCREEN_OF = Object.freeze({ m5: 'laptop', mini: 'laptop', ipad: 'ipad-chrome', pixel9: 'pixel-9', pixel10: 'pixel-10' });
export function screenOf(devKey, dev = null) {
  const id = dev?.screen ?? SCREEN_OF[devKey] ?? (deviceClass(dev) === 'ios' ? 'ipad-chrome' : deviceClass(dev) === 'android' ? 'pixel-9' : 'laptop');
  const d = (SCREENS ?? []).find((x) => x.id === id);
  return { id, size: d ? `${d.viewport.width}x${d.viewport.height}` : null, engine: d?.engine ?? null };
}
// What he was doing, from his words and then the episode's act: what the lab's watch-only run cannot put in (a drag, a
// pinch, a slider) is said beside its command.
function androidAct(n) {
  const s = `${n?.hints?.act ?? ''} ${(n?.symptoms ?? []).join(' ')}`.toLowerCase();
  if (/fling|flick|coast|throw/.test(s)) return 'a fling';
  if (/drag|scroll|swipe|pan/.test(s)) return 'a drag';
  if (/slide|slider|twist/.test(s)) return 'a slider';
  if (/turn|surface|orbit/.test(s)) return 'a turn of the surface';
  if (/pinch|zoom|two/.test(s)) return 'a pinch';
  return 'play';
}
// Only the mini runs a browser for a fixing session (the Intel never does, and his devices only through the lab).
const ON_MINI = '~/git0/flush-util/run_remote --host mini --';

// How to reproduce it on the device class without touching his devices (DESIGN-v3 §10): a phone only when his own
// message asks for it, through the lab's on-demand run, which keeps every gate; without his word, its address replayed
// at its size on the mini (which devices may run the lab while he is not using them, and when, waits on his word:
// orbiflow QUEUE.md, decision 2); no run on the iPad, its address replayed at its size on the mini, which is Chromium;
// the laptop and the mini headless on the mini (safety review, finding 1).
function reproLine(dev, d, dir, sig, hash, act) {
  const f = sig ? ` --filter ${shq(reEscape(sig))}` : '';
  const h = hash ? shq(hash) : "'<the address after #>'";
  const label = d?.label ?? dev?.label ?? 'that device';
  const play4x = (id) => `${ON_MINI} node ${toolPath(dir, 'jerk-daily', 'lab', 'play4x.mjs')} --device ${id} --hash ${h}`;
  if (!dev) return `${ON_MINI} node ${toolPath(dir, 'perf', 'eval-fleet.mjs')}${f}, headless on the mini (the note names no device of the five: say which device you reproduced it on)`;
  const sc = screenOf(dev.key, dev);
  switch (deviceClass(dev, d?.live)) {
    case 'android':
      return `on the ${label} itself only when he asks for it in his own message: the lab's on-demand run (node ${toolPath(dir, 'jerk-daily', 'run.mjs')} --now --device ${dev.key} --hash ${h}, which keeps every gate and refuses while he is using any of his devices; it runs only the device code he approved, on a phone that has had its attended first run; it is watch only, so it reproduces Play and what moves by itself, never a drag, a pinch or a slider${act && act !== 'play' ? ` (he was doing: ${act})` : ''}; and it records SurfaceFlinger's own record of the screen, the phone's counter outside the page). Without his word, replay the address at the phone's size, headless on the mini: ${play4x(sc.id)}`;
    case 'ios':
      return `no run on the ${label} itself (no lock check that fails closed exists for it, and a run would open a browser on it). Replay the address at its size, headless on the mini: ${play4x(sc.id)}. That is Chromium at the iPad's size: it shows how the page is laid out and moves there, and tells nothing of WebKit's drawing or timing, so say so in your reply`;
    default: {
      const vp = sc.size ? ` --vp ${sc.size}` : '';
      const size = sc.size ? ` (the laptop's size in tools/lib/devices.mjs${dev.key === 'mini' ? ', which has no size for the mini\'s screen' : ''})` : '';
      return `headless on the mini only, never on the ${label} itself: ${ON_MINI} node ${toolPath(dir, 'perf', 'eval-fleet.mjs')}${f}${vp}${size}, or ${play4x(sc.id)}`;
    }
  }
}
// The counter outside the page, per device class (DESIGN-v2 §9: a "meter missed it" note runs with it, and a mismatch
// is a detector bug, not a speed bug). On a phone it is SurfaceFlinger, through the lab's on-demand run, and only when
// his own message asks for it; without his word the outside count waits on it (orbiflow QUEUE.md, decision 2). Nowhere
// else does one exist that a session may run from this prompt (the old page's frame-truth opens a window on his screen).
function outsideCounterLine(dev, d, dir, hash) {
  if (!dev) return 'The note names no device of the five: count from outside the page on the closest device you can reach, and say which.';
  const label = d?.label ?? dev.label;
  if (deviceClass(dev, d?.live) === 'android') {
    return `SurfaceFlinger's own record of the ${label}'s screen, read by the lab's on-demand run (node ${toolPath(dir, 'jerk-daily', 'run.mjs')} --now --device ${dev.key} --hash ${hash ? shq(hash) : "'<the address after #>'"}), holds the page's count against Android's own count of the frames shown, but only when he asks for that run in his own message. Without his word, the count from outside the page waits on it (orbiflow QUEUE.md, decision 2: which of his devices may run the lab while he is not using them, and when): say so in your reply, and do not call the instrument fixed on the page's word alone.`;
  }
  return `The ${label} has no counter outside the page that a session may run from this prompt: say so in your reply, and do not call the instrument fixed on the page's word alone.`;
}

const RULES = 'Rules for his devices: never unlock a device or type a PIN; never wake a sleeping one; never change a setting (no stay-awake, no refresh-rate switch, no developer options, no caffeinate); never read his browser tabs (never /json/list: open a tab of your own and close it); always adb -s <serial>, and remove any adb reverse or forward you added; never activate, hide or focus other apps; a fresh temporary browser profile, never his; serve a local copy of the page, and never pass skiplog=off or device= (both persist in his storage). Never run a tool on his devices yourself, and never the lab\'s on-demand run (run.mjs --now) unless his own message asks for it.';

const clip = (s, n) => { const x = String(s ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

// ---------- REQUESTS.md: where his notes are recorded in the page's repository

// GitHub's anchor for a heading: lower case, letters, digits, spaces, hyphens and underscores kept, spaces to hyphens.
export const githubSlug = (heading) => String(heading ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const two = (n) => String(n).padStart(2, '0');
// REQUESTS.md's entries by the time he spoke ("## Fri 11 Dec 2026, 15:32, spoken: …", "## Fri 11 Dec 2026, 15:13 to
// 15:16, spoken: …"), each with its anchor (repeated headings get -1, -2 as GitHub gives them). Entries with no time
// ("typed in a session") are kept with hm null. -> [{date, hm, rangeTo, heading, slug, spoken}]
export function requestsIndex(text) {
  const out = [];
  const seen = new Map();
  for (const line of String(text ?? '').split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const heading = m[1];
    let slug = githubSlug(heading);
    const k = seen.get(slug) ?? 0;
    seen.set(slug, k + 1);
    if (k) slug = `${slug}-${k}`;
    const d = /^(?:(?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\w*,?\s+)?(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*,?\s+(20\d\d)\b(.*)$/i.exec(heading);
    if (!d) continue;
    const date = `${d[3]}-${two(MON[d[2].slice(0, 3).toLowerCase()])}-${two(+d[1])}`;
    const t = /^,?\s*(\d{1,2}):(\d{2})(?:\s*(?:to|–|-)\s*(\d{1,2}):(\d{2}))?/.exec(d[4]);
    out.push({ date, hm: t ? `${two(+t[1])}:${t[2]}` : null, rangeTo: t?.[3] ? `${two(+t[3])}:${t[4]}` : null, heading, slug, spoken: /\bspoken\b/i.test(heading) });
  }
  return out;
}
const minuteOf = (hm) => (hm ? (+hm.slice(0, 2)) * 60 + (+hm.slice(3, 5)) : null);
// The entry for a note: the same day, at its minute (a minute either side, the reader's stamp and the heading's may
// round apart) or inside a range the heading gives.
export function requestFor(note, index, config) {
  const pt = typeof note?.pt === 'string' && note.pt.length >= 16 ? note.pt : Number.isFinite(note?.ts) && config?.day ? pacific(note.ts, config) : null;
  if (!Array.isArray(index)) return null;
  // An explicit claim ID wins even when the time was rounded or entered on a different day.
  const identified = /^n-\d{4}-\d{6}(?:[a-z]|-\d+)?$/.test(note?.id);
  const ids = e => e.heading?.match(/\bn-\d{4}-\d{6}(?:[a-z]|-\d+)?\b/g) ?? [];
  const exact = identified && index.find(e => ids(e).includes(note.id));
  if (exact) return exact;
  if (note?.source === 'typed') return null;
  if (!pt) return null;
  const date = pt.slice(0, 10), m = minuteOf(pt.slice(11, 16));
  const hits = index.filter((e) => e.date === date && e.hm && (!identified || !ids(e).length) && (e.rangeTo ? m >= minuteOf(e.hm) - 1 && m <= minuteOf(e.rangeTo) + 1 : Math.abs(minuteOf(e.hm) - m) <= 1));
  return hits.sort((a, b) => Math.abs(minuteOf(a.hm) - m) - Math.abs(minuteOf(b.hm) - m))[0] ?? null;
}
// The page's repository on GitHub: the page's `repoUrl`, else read from its GitHub Pages address
// (https://<owner>.github.io/<repo>/ is github.com/<owner>/<repo>).
export function repoUrlOf(page) {
  if (page?.repoUrl) return String(page.repoUrl).replace(/\/+$/, '');
  const m = /^https:\/\/([a-z0-9-]+)\.github\.io\/([^/#?]+)/i.exec(page?.pageUrl ?? '');
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}
export const requestUrl = (page, e) => { const r = repoUrlOf(page); return r && e ? `${r}/blob/main/REQUESTS.md#${e.slug}` : null; };

// The note's time as REQUESTS.md and tools/notes-telemetry.mjs --at write it: "2026-12-11 15:15".
const atOf = (n, config) => (typeof n?.pt === 'string' && n.pt.length >= 16 ? n.pt.slice(0, 16) : Number.isFinite(n?.ts) && config?.day ? pacific(n.ts, config) : null);
const indent = (block, lead = '    ') => String(block).split('\n').map((l) => (l ? `${lead}${l}` : l)).join('\n');

function promptFor(it, rank, summary, config) {
  // the headline page (Orbiflow): where the fix goes, its addresses and its code; the old page is frozen
  const app = primaryPage(config);
  const name = app.name || 'the page';
  const dir = app.repoDir ?? '';
  const repo = repoUrlOf(app);
  const repoName = repo ? repo.replace(/^https:\/\//, '') : `the ${name} repository`;
  const codeAt = dir ? `${dir} in ${repoName}` : repoName;
  const dev = deviceConf(config, it.devKey);
  const device = summary.devices?.[it.devKey];
  const d = tabletModel(it) ? { ...device, label: tabletLabel(it) } : device;
  const label = d?.label ?? noteDevice(config, it.devKey).label;
  const t = d?.target ?? dev?.target ?? {};
  const addr = pageAddress(config, it.url);
  const view = it.view ?? 'not recorded';
  const when = longDate(summary.date);
  const notes = it.noteIds.map((id) => noteById(summary, id)).filter(Boolean);
  const earlier = it.earlier ?? [];
  const kinds = [it.kind, ...it.also];
  const detector = kinds.includes('detector');
  const tabNotes = notes.filter(n => n.symptoms?.includes('tc-tab-jump'));
  const tabsOnly = tabNotes.length > 0 && tabNotes.length === notes.length;
  const fringeNotes = notes.filter(n => n.symptoms?.includes('jets-fringe'));
  const fringeOnly = fringeNotes.length > 0 && fringeNotes.length === notes.length;
  const unfoldNotes = notes.filter(n => n.symptoms?.includes('unfold-seams'));
  const unfoldOnly = unfoldNotes.length > 0 && unfoldNotes.length === notes.length;
  const poleNotes = notes.filter(n => n.symptoms?.includes('riemann-pole'));
  const poleOnly = poleNotes.length > 0 && poleNotes.length === notes.length;
  const ringNotes = notes.filter(n => n.symptoms?.includes('ring-wrap'));
  const ringOnly = ringNotes.length > 0 && ringNotes.length === notes.length;
  const releaseNotes = notes.filter(n => n.symptoms?.includes('release-turn'));
  const releaseOnly = releaseNotes.length > 0 && releaseNotes.length === notes.length;
  const dyeNotes = notes.filter(n => n.symptoms?.includes('tc-discrepancy'));
  const generatorNotes = notes.filter(n => n.symptoms?.includes('generator-visibility'));
  const discrepancy = dyeNotes.length > 0;
  const simulationNotes = notes.filter(n => n.symptoms?.includes('simulation-speed'));
  const simulation = simulationNotes.length > 0;
  const figures = notes.filter(n => n.symptoms?.includes('figure-loss'));
  const cut = notes.filter(n => n.symptoms?.includes('cut-band'));
  const clipped = notes.filter(n => n.symptoms?.includes('clipped'));
  const response = notes.filter(n => n.symptoms?.includes('slow') && n.symptoms.includes('pointer'));
  const specific = new Set([...tabNotes, ...fringeNotes, ...unfoldNotes, ...poleNotes, ...ringNotes, ...releaseNotes, ...simulationNotes, ...dyeNotes, ...generatorNotes, ...figures, ...cut, ...clipped, ...response]);
  const timing = notes.filter(n => (!tabNotes.includes(n) && n.symptoms?.includes('skips')) || (!specific.has(n) &&
    (n.category === 'jerk' || (n.hints?.act === 'play' && n.symptoms?.includes('jumps')))));
  const measured = simulation && simulationNotes.every(n => measuredMotion(n, summary));
  const missed = detector || kinds.includes('missed-note');
  const cat = notes[0]?.category === 'visual' ? 'visual fault' : 'jerk';
  const sig = it.view ? String(it.view).split(' · ')[0] : null;
  const hash = hashOf(it.url);
  const act = androidAct(notes[0]);
  const index = Array.isArray(summary.requests) ? summary.requests : null;
  const primary = dyeNotes[0] ?? simulationNotes[0] ?? generatorNotes[0] ?? notes[0];
  const linked = missed && primary && linkedChange(primary, summary);
  const source = primary?.source === 'typed' ? 'written report' : 'voice note';
  const what = fringeOnly ? `Verify the reported Jets fringing in ${view} on the ${label}. ${linked || ''}`.trim() :
    unfoldOnly ? ('Verify Unfold seams in ' + view + ' on the ' + label + '. ' + (linked || '')).trim() :
    poleOnly ? ('Verify coverage at infinity on the Riemann sphere in ' + view + ' on the ' + label + '. ' + (linked || '')).trim() :
    ringOnly ? `Verify the conformal ring join in ${view} on the ${label}. ${linked || ''}`.trim() :
    releaseOnly ? `Verify the release direction in ${view} on the ${label}. ${linked || ''}`.trim() :
    tabsOnly ? `Verify the Time + Color tab shift in ${view} on the ${label}. ${linked || ''}`.trim() :
    discrepancy ? `Verify the Time + Color dye discrepancy in ${view} on the ${label}. ${linked || ''}`.trim() :
    simulation ? `${measured ? 'Compare' : 'Measure'} the motion of the fluid in ${view} on the ${label}. ${linked || ''}`.trim() :
    linked ? `Verify the reported ${cat} on the ${label} in ${view}. ${linked}` :
    it.kind === 'load-check' ? `Repeat ${view} on the ${label} under lower CPU pressure before calling this a regression.`
    : detector
    ? `Make the instrument see a ${cat} on ${name} that a ${source} says the meter missed: the ${label}, view ${view}. This is a detector item: the page's own count did not show what he saw.`
    : missed ? `Fix a ${cat} on ${name} that a ${source} reported and the instruments missed: the ${label}, view ${view}.`
      : it.kind === 'timing' ? `Check the reported ${cat} in ${view} on the ${label}. Compare the recorded motion and timing with an independent screen recording. The skip count alone cannot settle this.`
      : it.kind === 'red-view' ? `Make the view ${view} smooth on the ${label}: it is the worst view of a device that is red today.`
        : it.kind === 'regression' ? `Find and undo what made the view ${view} worse on the ${label}.`
          : `Bring the view ${view} on the ${label} to its target.`;
  const dayFile = `${config?.data ?? '~/drive.unsynced/artifacts/orbiflow-jerk-daily'}/days/${summary.date}/telemetry.jsonl`;
  const L = [];
  L.push(`${what} ("${TITLE}", ${when}, fix ${rank}.)`, '');
  L.push('Where to work');
  L.push('- Read Discussion in the Orbiflow Hub (https://spacesheep.dev/@yaroslavvb/orbiflow-hub) before starting. Claim the request or join its existing topic, check for overlapping files and device use, and coordinate tests and releases there. Post the result there too. Start every post with <ai> and read it back.');
  L.push(`- In a worktree of your own of ${repoName} (LESSONS.md: several agent sessions push to main within the hour; never in a checkout another session works in). Read AGENTS.md and DESIGN_PRINCIPLES.md before you change anything.`, '');
  L.push('The original complaint');
  if (surfaceLabel(notes[0])) L.push('Surface drawing — ' + surfaceLabel(notes[0]) + '.');
  for (const n of notes) {
    const b = noteBuildWords(n, summary);
    const na = pageAddress(config, noteUrl(n, summary)) ?? addr;
    L.push(`- His note of ${noteWhen(n, config) || 'an unknown time'}, on the ${noteDevice(config, n.devKey, n).label}${b ? `, ${b}` : ''}: "${n.text ?? ''}" (note ${n.id}). His view: ${na ?? 'none recorded'}`);
    const match = originalRow(summary, n.id)?.reason ? 'Selected episode for review' : 'Matching episode';
    if (n.episodeId != null) L.push(`  ${n.possibleTurn ? 'Possible Surface turn' : match}${n.browser ? ' in ' + n.browser : ''} — ${ON_MINI} node ${toolPath(dir, 'repro-episode.mjs')} ${n.episodeId}`);
    const near = n.nearbyEpisode;
    if (n.source === 'typed' && n.inspection?.id && !n.episodeId)
      L.push(`  Unfocused window. Inspect episode ${n.inspection.id} for context only. It cannot establish an attended measurement.`);
    if (near && !n.afterReach && n.episodeId == null && Number.isSafeInteger(near.id) && near.id > 0)
      L.push(`  Nearby only · ${near.sig} · ${near.print} · ${near.chart} · ${near.reason}. Verify the view before using its counts. ${ON_MINI} node ${toolPath(dir, 'repro-episode.mjs')} ${near.id}`);
    const e = index ? requestFor(n, index, config) : null;
    const url = requestUrl(app, e);
    if (e) L.push(`  Its entry in REQUESTS.md: "## ${e.heading}"${url ? ` ${url}` : ''}. Add what you build, and what you did not try, to that entry.`);
    else if (n.source === 'typed') L.push(`  Find the existing written report ${n.id} in REQUESTS.md before editing its entry.`);
    else L.push(`  It is not in REQUESTS.md${index ? '' : ' as far as this queue could read'}: record it there with its telemetry block first (AGENTS.md: record each ask of his, and link every note with its telemetry before you act on it), under "## <day>, ${atOf(n, config)?.slice(11) ?? 'HH:MM'}, spoken: <a few of his words>".`);
    if (n.telemetry) {
      L.push(`  Its telemetry block, made from this dashboard's own store (the block tools/notes-telemetry.mjs prints, without reading the collector):`);
      L.push(indent(n.telemetry));
    }
  }
  for (const r of earlier) {
    L.push(`- ${earlierLine(r, config)} Open ${pageAddress(config, r.link) ?? addr ?? 'the original view if known'}`);
  }
  if (!notes.length && !earlier.length) L.push(`- No note of his names this view: the complaint is this entry of "${TITLE}" (${when}, fix ${rank}), from the telemetry of his use.`);
  L.push('', 'Where');
  L.push(`- Device: ${label}${dev && !tabsOnly && !fringeOnly && !releaseOnly && !unfoldOnly && !poleOnly && !ringOnly ? ` (device key ${dev.key}; target: ${targetWords(t)}, red above ${t.redPer1k})` : ''}.`);
  L.push(`- View: ${view}`);
  L.push(addr ? `- His view, which opens that exact view: ${addr}` : `- His view: none recorded; open ${app.pageUrl ?? 'the page'} and set the view by hand, or replay an episode (below).`);
  L.push(`- Code: ${codeAt} (built to ${app.builtPage ?? 'its docs page'}).`, '');
  L.push('Evidence');
  L.push(...measurementLines(summary, it));
  for (const e of it.evidence) L.push(`- ${e}`);
  L.push('', 'What to do');
  const steps = [];
  const offMain = !tabsOnly && !fringeOnly && !releaseOnly && !unfoldOnly && !poleOnly && !ringOnly && d?.offMain;
  const offWords = offMain ? ` Most of the ${label}'s skips today are on ${offMain.build}, a build that is not on main: first check that main has the problem.` : '';
  if (notes.length) {
    const n = notes[0];
    const at = atOf(n, config);
    steps.push(`Check it is still there. Read the build ${n.telemetry ? 'in the block' : 'he spoke on'} before the complaint (${n.build ? `${n.build}: ` : ''}compare it with git log since; a later commit may have fixed it).${at ? ` For the collector's own record of those minutes, run node ${toolPath(dir, 'notes-telemetry.mjs')} --at "${at}" once. Reuse the result to avoid concurrent reads.` : ''}${offWords}`);
  } else {
    steps.push(`Find the episodes: the day's telemetry is in ${dayFile} (one episode per line); take the lines with devKey "${it.devKey}" and view "${view}", most counted skips first, and compare their build with git log since.${offWords}`);
  }
  // Reuse the episode that supplied the note's browser, build and URL. Older summaries
  // predate episodeId, so preserve their existing replay when there is no selection.
  const first = notes[0];
  const legacy = !first ? it.episodes : first.evidenceEpisodes == null && !first.nearbyEpisode &&
    !Object.hasOwn(first, 'episodeId') ? first.episodes : [];
  const ep = first?.episodeId ?? (legacy?.length ? legacy[Math.floor((legacy.length - 1) / 2)] : null);
  const replayFor = id => `${ON_MINI} node ${toolPath(dir, 'repro-episode.mjs')} ${id ?? '<id of one of those episodes>'} replays that episode headless on the mini (its default; never on the laptop, and never headed)`;
  const replay = first && ep == null ? 'Find a matching episode first. No episode was selected for this note' : replayFor(ep);
  // A merged item may include a separate jerk, slow flow and a delayed
  // color complaint. A replay for one cannot supply evidence for another.
  const matchingReplay = group => {
    const ids = [...new Set(group.map(n => n.episodeId).filter(id => id != null))];
    return ids.length ? ids.map(replayFor).join('. ') : 'Find a matching episode first. No episode was selected for this symptom';
  };
  const gate = `Run focused unit checks. For src/ changes, check affected sections before pushing with node ${toolPath(dir, 'ratchet.mjs')} --filter '<section name>' on the mini. Reuse matching results. Coordinate one shared npm run gate across several changes at the integration checkpoint in Hub Discussion. Commit with a Checks: line listing counts, devices and gaps and an Answers: line naming his note or its REQUESTS.md entry.`;
  const telemetryEnds = `Performance work begins and ends in the telemetry (AGENTS.md): once your build is live and he has used it, set its skips and pops per 1000 frames beside those of the build he spoke on, on the same device and view, and write both numbers in the REQUESTS.md entry. Pops with popRule 2 and pops without it are two different counts: never set them side by side.`;
  if (it.kind === 'load-check') {
    steps.push('Check the same device, browser, build, view and action with nominal or fair CPU pressure observed. A missing pressure reading is unknown. ' + replay + ' for diagnosis only.');
    steps.push('Compare the counted skips per 1000 frames and the sample sizes. System CPU pressure may include this page. Timer lag and long tasks alone cannot identify the cause. Keep any visual fault or user complaint open independently.');
    steps.forEach((s, i) => L.push(`${i + 1}. ${s}`));
    return L.join('\n');
  }
  if (linked || notes.some(n => linkedChange(n, summary))) {
    steps.push('Inspect the linked commit and subsequent changes before editing. Compare the original recording with an attended run of the same gesture, browser, device and view on a build containing the change. A later visit alone cannot verify a detector. If it already covers the case, record the evidence and any remaining uncertainty.');
  }
  if (unfoldNotes.length) steps.push('Restore the same Unfold print, camera, viewport and slider position. Check the expected strokes against the submitted ones and inspect the sampled contrast separately. ' + matchingReplay(unfoldNotes) + '.');
  if (poleNotes.length) steps.push('Restore the recorded print, globe rotation, zoom and viewport. Compare the color range at infinity with the surrounding annulus. Check the image for a gap and keep the same camera when comparing prints. ' + matchingReplay(poleNotes) + '.');
  if (ringNotes.length) steps.push('Restore the same frieze, print, Time + Color settings, camera, zoom and viewport. Compare both sides of the join at six o’clock before bloom and on screen. A repeat that cannot close is a lead. Only the sampled pixels can show a color step. ' + matchingReplay(ringNotes) + '.');
  if (releaseNotes.length) steps.push('Compare the last drag step and the first coast step on the same chart at the reported location. Check the projected angle and both CSS distances against a screen recording. A wheel filter tail cannot establish finger lift. Check motion blur separately. ' + matchingReplay(releaseNotes) + '.');
  if (fringeNotes.length) steps.push('Restore the recorded Jets view, zoom and color settings. Compare the same detail before bloom and on screen. Bright ridges and wider bands can both occur in ordinary flow. Isolate the cause before changing the solver. ' + matchingReplay(fringeNotes) + '.');
  if (tabNotes.length) steps.push('Open Time + Color at the recorded viewport. Switch both ways with and without the Any permutation row. Compare tab positions in CSS pixels before and after each switch. A missing position check leaves that switch unverified. ' + matchingReplay(tabNotes) + '.');
  if (figures.length) steps.push('Track individual figures across the gesture. Compare aligned copies and local figure checks with the same region in successive frames. Colour and sharpness changes alone cannot show a disappearing figure. ' + matchingReplay(figures) + '.');
  if (cut.length) steps.push('Inspect the highlighted band after the cut settles. Compare samples of its joins and handle ends with the selected cut at the reported zoom. ' + matchingReplay(cut) + '.');
  if (clipped.length) steps.push('Inspect the reported pane and edge at the original viewport size. Compare its visible bounds with the measured overflow or gap. ' + matchingReplay(clipped) + '.');
  if (response.length) steps.push('Repeat the reported pointer movement using the same input type. Separate dispatch delay, submission of the changed frame and presentation on screen. A response with no new movement cannot time a new drag. ' + matchingReplay(response) + '.');
  if (specific.size && timing.length) {
    steps.push('Verify the motion report separately. Match each late picture to the relevant gesture and compare with an independent record. ' + matchingReplay(timing) + '.');
  }
  if (timing.some(n => originalRow(summary, n.id)?.checks.some(m => m.label === 'visible skip counter'))) {
    steps.push('Compare the skip total with the visible counter through the gesture. Check whether the bar was hidden and whether its next update was pending or completed. A frame submission cannot confirm when the counter reached the screen.');
  }
  if (generatorNotes.length) {
    steps.push('Compare visible generator marks before, during and after the gesture. ' + matchingReplay(generatorNotes) + '.');
    steps.push('Check whether each mark faced the camera. Keep empty draws separate from unverified samples. A ghost alert cannot show that a mark disappeared.');
  }
  if (discrepancy) {
    steps.push('Restore the Time + Color settings. Compare the same view with the camera still and during the reported gesture. ' + matchingReplay(dyeNotes) + '.');
    steps.push('Compare images of corresponding dye samples at the assigned delay on the Jets clock. Apply the generator’s color permutation to the earlier sample. Keep missing delayed samples unmeasured.');
    steps.push('Check the approximate dye error against those images before changing the solver. Mixed colors can affect the estimate. Frame skips and aggregate errors alone cannot establish a visible discrepancy.');
  }
  if (simulation) {
    steps.push('Restore the view and viscosity. Hold the camera still, then repeat the gesture. ' + matchingReplay(simulationNotes) + '.');
    steps.push(measured
      ? 'Compare the recorded solver and fixed-camera dye rates against a reference run. Check how much time each reading covers. Compare one solver at a time and keep zoom solver readings separate.'
      : 'Record simulated time advanced per wall second and measure dye displacement in CSS pixels per second with the camera fixed. Keep gaps unmeasured and report the zoom solver separately.');
    steps.push('Compare the same print and settings across charts, zoom levels and display sizes. For different sizes use the percentage of the pane’s short edge per second when recorded. Never infer it from the final viewport.');
    steps.push('Report frame skips and input timing separately. Neither establishes the speed of the fluid. Verify the measurement against the images before changing the simulation. ' + gate);
    steps.push(telemetryEnds);
  } else if (unfoldOnly) {
    steps.push('Record the inspected stage, missing and faint strokes, and weak contrast sites. Check occlusion in the picture. An unsampled seam remains unverified. ' + gate);
  } else if (poleOnly) {
    steps.push('Report finite drawing limits and repeated losses of detail separately. One flat sample needs review. An unmeasured pole remains unverified. ' + gate);
  } else if (ringOnly) {
    steps.push('Record the copies per turn, color permutation and time shift. Report usable rows and frames with a repeated step separately. Keep dark or absent samples unmeasured. ' + gate);
  } else if (fringeOnly) {
    steps.push('Record the checked patches, repeated bright ridges and contrast at that scale. Report the wider bands separately, including the profiles checked, matches and longest span in scene texels. Keep missing samples unmeasured. ' + gate);
  } else if (tabsOnly) {
    steps.push('Compare the observed shifts with the recorded checks, warnings and largest displacement. A frame skip or picture pop cannot establish movement of these controls. ' + gate);
  } else if (discrepancy) {
    steps.push('Record the visual evidence and the delayed dye comparisons before and after any fix. ' + gate);
  } else if (generatorNotes.length) {
    steps.push('Record the visible marks alongside the draw counts. Check the intended behavior in DESIGN_PRINCIPLES.md before changing the rendering. ' + gate);
  } else if (specific.size) {
    steps.push('Compare the reported symptom with the matching measurement before and after the fix. Keep missing samples unverified. ' + gate);
    steps.push(telemetryEnds);
  } else if (detector) {
    steps.push(`Count it from outside the page on that device, the way he saw it: ${outsideCounterLine(dev, d, dir, hash)} To compare with what the page counted: ${replay}.`);
    steps.push(`If the miss persists, trace the sync mark in src/vsync.js, the skip log in src/skip-log.js and the fidelity grades in src/fidelity.js and src/page-fidelity.js. Correct the detector in ${codeAt}. Never make a meter less sensitive anywhere to do it. Build with npm run build. ${gate}`);
    steps.push(`Verify: the page's count and the outside count agree on a fresh run of this view; give both numbers before and after. A mismatch that is left is a detector bug, not a speed bug.`);
    steps.push(`If what he saw is also a real ${cat}, fix its cause too (on that device: ${targetWords(t)}, no new pops), or say what is left. ${telemetryEnds}`);
  } else {
    steps.push(`Reproduce: ${replay}; on the device: ${reproLine(dev, d, dir, sig, hash, act)}. If no scenario covers this view, add one with the address's hash. Heavy runs go to the mini, never the Intel.`);
    steps.push(`Find the cause and fix it in ${codeAt}. Build with npm run build. ${gate}`);
    steps.push(`Verify on that device class (${label}): this view with ${targetWords(t)} and no new pops${notes.length ? ', and what the note describes gone' : ''}; give the numbers before and after.${missed ? ' The instruments missed it: add or tune a detector that would have caught it, and show it catching the replayed episode.' : ''} ${telemetryEnds}`);
  }
  if (it.kind !== 'load-check' && notes.some(n =>
    n.category === 'jerk' && replayLoad(n) && (loadGroup(n.loadContext) !== 'lower' || n.machineLoad?.loaded))) {
    steps.push('Before attributing slowness to a build, compare the same action, view, browser, device and build at nominal or fair CPU pressure if available. Missing readings cannot rule out overload. High pressure can include the page itself.');
  }
  const cites = [...notes.map((n) => `Note ${n.id}, ${noteWhen(n, config)}, ${noteDevice(config, n.devKey).short}: "${clip(n.text, 200)}" ${pageAddress(config, noteUrl(n, summary)) ?? addr ?? ''}`.trim()),
    ...earlier.map((r) => `Note ${r.noteId}, ${whenText(r.noteTs, config) ?? ''}: "${clip(r.text, 200)}" ${pageAddress(config, r.link) ?? addr ?? ''}`.trim())];
  steps.push(cites.length
    ? `Cite the note this answers in the commit body (its Answers: line) and in your reply (his rule: a fix always links the original complaint), and end its REQUESTS.md entry with Waiting for his look: the address that opens the fixed view, and the device he spoke from:\n${cites.map((c) => `   ${c}`).join('\n')}\n   This repository is public: quote his words, leaving out anything private in them (a host name, a person's name).`
    : `Cite the complaint in the commit body (its Answers: line) and in your reply (his rule: a fix always links the original complaint): no note named this view, so name this entry of "${TITLE}" (${when}, fix ${rank}) and the page address, and any later note about this view.`);
  steps.forEach((s, i) => L.push(`${i + 1}. ${s}`));
  if (dev) L.push('', RULES);
  return L.join('\n');
}

// Ranked: (1) jerk and visual notes in which he says the meter missed it (detector items), (2) the other jerk and
// visual notes the instruments missed, (3) each red device's worst view, (4) regressions, biggest rise first, (5) each
// amber device's worst view. One item per device and view: a later reason joins the earlier item's evidence instead of
// repeating it. A note of an earlier day about the same device and view (the re-check queue) is named as the original
// complaint.
export function fixQueue(summary, config) {
  const S = settings(config);
  const devs = config?.devices ?? [];
  const order = new Map(devs.map((d, i) => [d.key, i]));
  const ord = (k) => order.get(k) ?? 99;
  const items = [], byKey = new Map();
  // The daily rate still groups by signature, print and chart. The note
  // IDs, addresses and follow-ups must identify the actual drawing.
  const source = c => c.noteIds.length ? noteById(summary, c.noteIds[0]) ?? c : c;
  const add = (c) => {
    if (!c) return;
    const drawing = surfaceGroup(source(c));
    const key = `${c.devKey ?? '?'}|${tabletModel(c) ?? ''}|${c.view ?? ''}|${drawing === 'mixed' ? 'mixed:' + c.noteIds[0] : drawing}`;
    const have = byKey.get(key);
    if (!have) { const it = { ...c, also: [] }; byKey.set(key, it); items.push(it); return; }
    for (const e of c.evidence) if (!have.evidence.includes(e)) have.evidence.push(e);
    for (const id of c.noteIds) if (!have.noteIds.includes(id)) have.noteIds.push(id);
    for (const id of c.episodes) if (!have.episodes.includes(id)) have.episodes.push(id);
    if (c.kind !== have.kind && !have.also.includes(c.kind)) have.also.push(c.kind);
    have.url = have.url ?? c.url;
    have.build = have.build ?? c.build;
  };
  const byNote = (a, b) => (a.category === b.category ? 0 : a.category === 'jerk' ? -1 : 1) || ord(a.devKey) - ord(b.devKey) || (a.ts ?? 0) - (b.ts ?? 0);
  // A note after the store's reach with no device from his words makes no item: its device comes with the store
  // (review F2: "Unknown device: make the instrument see …" is no lead).
  const all = (summary.notes?.items ?? []).filter((n) => !(n.afterReach === true && !n.devKey));
  for (const n of all.filter(isDetectorNote).sort(byNote)) add(noteCandidate(n, summary, config, 'detector'));
  for (const n of all.filter((x) => isMissed(x) && !isDetectorNote(x)).sort(byNote)) add(noteCandidate(n, summary, config, 'missed-note'));
  // Measured ridges, ring joins and camera turns still need visual comparison.
  for (const n of all.filter(x => x.category === 'visual' && x.caught === 'partly' &&
      x.symptoms?.some(k => ['jets-fringe', 'release-turn', 'ring-wrap', 'unfold-seams', 'riemann-pole'].includes(k)) && !isDetectorNote(x)).sort(byNote))
    add(noteCandidate(n, summary, config, 'visual-check'));
  // A partial timing match still needs its own replay when another view
  // on this device is worse. Keep the queue's existing device/view merge.
  for (const n of all.filter(x => x.timingLead && x.caught === 'partly' && !isDetectorNote(x)).sort(byNote))
    add(noteCandidate(n, summary, config, 'timing'));
  for (const d of devs) if (summary.devices?.[d.key]?.verdict === 'red') add(viewCandidate(d, 'red-view', summary, config, S));
  const regs = (summary.regressions ?? []).slice()
    .sort((a, b) => (b.to - b.from) - (a.to - a.from) || ord(a.devKey) - ord(b.devKey));
  for (const r of regs) add(regressionCandidate(r, summary, config, S));
  for (const d of devs) if (summary.devices?.[d.key]?.verdict === 'amber') add(viewCandidate(d, 'amber-view', summary, config, S));
  // Keep an ambiguous rise available even if the device was green overall
  // or no single view reached the frame floor. Never divert a detector note.
  for (const r of summary.loadChecks ?? []) {
    const d = summary.devices[r.devKey];
    const w = !r.view && d?.live?.worstViews?.find(x => x.load?.pressure?.skips || x.load?.external?.skips);
    const view = r.view || w?.view || d?.live?.load?.replay?.view || d?.live?.load?.externalReplay?.view || null;
    const onlyExt = !(d?.live?.load?.pressure?.skips > 0) && (d?.live?.load?.external?.skips > 0);
    add({
      kind: 'load-check', devKey: r.devKey, view, url: r.url ?? w?.url ?? null,
      title: `${d.short}${view ? ' · ' + displayView(view) : ''} — repeat under lower ${onlyExt ? 'machine load' : 'CPU pressure'}`,
      evidence: [r.why, ...(!r.view ? ['Whole device. ' + loadBreakdown(d.live?.load)] : [])],
      noteIds: [], episodes: [], build: d.buildsBySkips?.[0]?.build ?? null,
    });
  }
  // A jerk or visual note about the same device and view is the note the item answers: its words, what the
  // instruments made of it, and its episodes (something to replay) join the item.
  for (const it of items) {
    if (!it.view) continue;
    const same = all.filter((n) => n.devKey === it.devKey && tabletModel(n) === tabletModel(it) && n.view === it.view && sameSurface(source(it), n)
      && PROBLEM.has(n.category) && n.caught !== 'no-telemetry' && !it.noteIds.includes(n.id));
    for (const n of same) {
      it.noteIds.push(n.id);
      for (const e of [noteLine(n, summary, config), linkedChange(n, summary), noteWhyLine(n)])
        if (e && !it.evidence.includes(e)) it.evidence.push(e);
      for (const id of n.evidenceEpisodes ?? n.episodes ?? []) if (!it.episodes.includes(id)) it.episodes.push(id);
      it.build = it.build ?? n.build ?? null;
    }
    it.earlier = earlierFor(it, summary);
    for (const r of it.earlier) { const e = earlierLine(r, config); if (!it.evidence.includes(e)) it.evidence.push(e); }
  }
  for (const it of items) {
    const d = summary.devices?.[it.devKey];
    const load = viewCell(summary, it.view, it.devKey)?.load ?? d?.live?.worstViews?.find(w => w.view === it.view)?.load;
    if (load) it.evidence.push('This view. ' + loadBreakdown(load));
    if (it.kind === 'load-check' || it.also.includes('load-check')) {
      it.evidence.push('High CPU pressure may include the page itself. Check the same view at lower pressure before attributing a change to the build.');
      const replay = load?.replay ?? load?.externalReplay ?? (d?.live?.load?.replay?.view === it.view ? d?.live?.load?.replay : d?.live?.load?.externalReplay?.view === it.view ? d?.live?.load?.externalReplay : null);
      if (it.kind === 'load-check' && replay && !it.noteIds.length) {
        it.episodes.push(replay.id);
        it.url = replay.url || it.url;
        it.build = replay.build || it.build;
        const loadDesc = load?.pressure?.skips || !(load?.external?.skips) ? 'high pressure' : 'machine load';
        it.evidence.push(`Episode ${replay.id}${replay.browser ? ' in ' + replay.browser : ''} recorded ${replay.skips} skips under ${loadDesc}.`);
      }
    }
    for (const id of it.noteIds) {
      const n = noteById(summary, id);
      for (const group of n?.popEvidence ?? []) {
        it.evidence.push(`Note ${id} · Episode ${n.episodeId} · ${group.replay}`);
        if (group.others.length) it.evidence.push(`Other ${group.label} readings for ${id} · ` +
          group.others.map(e => `Episode ${e.id} · ${popSourceText(e, config)}`).join(' / '));
      }
      const other = n?.otherJerk;
      if (other && n.episodeId != null && other.id !== n.episodeId)
        it.evidence.push(`Note ${id} uses episode ${n.episodeId}. ${other.supports ? 'Related scrolling' : 'Other activity excluded from this verdict'} · Episode ${other.id} · ${other.motion} · ${other.why}. ${episodeLoad(other.loadContext)}.`);
      if (n?.presentation) it.evidence.push(`Episode ${n.episodeId}. ${timingEvidence(n.presentation)}`);
      it.evidence.push(...jetNoteEvidence(n));
      const reading = replayLoad(n);
      if (reading) it.evidence.push(`Note ${id} · Episode ${n.episodeId}. ${reading}`);
    }
    for (const e of [buildsLine(d, d?.label ?? it.devKey), offMainLine(d, d?.label ?? it.devKey)]) if (e && !it.evidence.includes(e)) it.evidence.push(e);
  }
  return items.slice(0, S.fixQueueMax).map((it, i) => ({
    rank: i + 1,
    title: it.title + (surfaceLabel(source(it)) ? ' · ' + surfaceLabel(source(it)) : ''),
    devKey: it.devKey,
    ...(tabletModel(it) && { devModel: it.devModel }),
    view: it.view,
    evidence: it.evidence,
    prompt: promptFor({ ...it, earlier: it.earlier ?? [] }, i + 1, summary, config),
    kind: it.kind,
    also: it.also,
    noteIds: it.noteIds,
    earlierNoteIds: (it.earlier ?? []).map((r) => r.noteId),
    episodes: it.episodes,
    url: it.url ?? null,
    address: pageAddress(config, it.url),
    build: it.build ?? null,
  }));
}

// fix-queue.md for the day folder (run.mjs uses it): every item with its evidence and its prompt.
export function fixQueueMarkdown(summary) {
  const L = [`# Fix queue, ${longDate(summary.date)}`, ''];
  if (!summary.fixQueue?.length) L.push('Nothing to fix today.');
  for (const f of summary.fixQueue ?? []) {
    L.push(`## ${f.rank}. ${f.title}`, '');
    L.push(...measurementLines(summary, f));
    for (const e of f.evidence) L.push(`- ${e}`);
    L.push('', '```text', f.prompt, '```', '');
  }
  return `${L.join('\n')}\n`;
}

// ---------- history ----------

// Each day names its headline page (`page`, and `split`), on the day, on main's count and on each lab's costs, so a
// later day compares only with days of the same page (priorDays; review F5).
function historyEntry(summary) {
  const page = summary.headlinePage?.key ?? null;
  const devices = {};
  for (const [k, d] of Object.entries(summary.devices ?? {})) {
    const per1k = Number.isFinite(d.per1k) ? d.per1k : null;
    devices[k] = { per1k, frames: d.frames ?? 0, verdict: d.verdict, source: d.source ?? null, basis: d.basis ?? null, scope: d.scope ?? null, ...skipHistory(d) };
  }
  const views = {};
  for (const v of summary.views ?? []) {
    const row = {};
    for (const [k, c] of Object.entries(v.perDevice ?? {})) {
      if (summary.devices?.[k] && c && (c.frames ?? 0) > 0 && Number.isFinite(c.per1k)) row[k] = { per1k: c.per1k, frames: c.frames, ...skipHistory(c) };
    }
    if (Object.keys(row).length) views[v.view] = row;
  }
  const n = summary.notes ?? {};
  const day = { date: summary.date, ...(page ? { page, split: summary.headlinePage?.split ?? null } : {}), scope: dayScope(summary.devices), devices,
    notes: { count: n.count ?? 0, missed: n.missed ?? (n.items ?? []).filter(isMissed).length }, views };
  if (summary.attendedWindowMs) day.attendedWindowMs = summary.attendedWindowMs;
  const m = summary.main;
  if (m && Number.isFinite(m.failing)) {
    day.main = { failing: m.failing, total: m.total ?? null, build: m.build ?? null, ...(page ? { page } : {}), ...(Array.isArray(m.failingNames) ? { names: m.failingNames.slice(0, HISTORY_NAMES_MAX) } : {}) };
  }
  const labs = {};
  for (const lab of summary.labs ?? []) {
    if (!lab?.reached || !lab.target) continue;
    const costs = {};
    for (const s of lab.scenarios ?? []) if (s?.id && Number.isFinite(s.costP50Ms)) costs[s.id] = { p50: s.costP50Ms, p95: num(s.costP95Ms) };
    if (Object.keys(costs).length) labs[lab.target] = { build: lab.build ?? null, ...(page ? { page } : {}), costs };
  }
  if (Object.keys(labs).length) day.labs = labs;
  if (Array.isArray(summary.recheck)) day.recheck = recheckCounts(summary.recheck);
  return day;
}

// The day's entry replaces any earlier entry for that date (re-runs through the day), sorted, the newest 60 kept. A
// day keeps each device's rate, frames, verdict, source (live or lab), scope (attended or all) and count basis; the
// per-view rates that per-view regressions are measured against; main's failing checks by name; each lab's costs per
// trace (for "beside yesterday's"); and the re-check queue's counts.
export function rollHistory(history, summary, keep = HISTORY_DAYS) {
  const days = (history?.days ?? []).filter((d) => d && d.date && d.date !== summary.date);
  days.push(historyEntry(summary));
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { ...(history ?? {}), days: days.slice(-keep) };
}

// ---------- what it could not see (the page's last section) ----------

export function unseen(summary, config) {
  const devs = Object.entries(summary.devices ?? {});
  const devices = devs.filter(([, d]) => d.source !== 'live').map(([k, d]) => ({
    devKey: k, label: d.label, verdict: d.verdict,
    why: d.source === 'lab' ? 'no telemetry of your use today; scored by the lab alone' : d.why?.replace(/^No data: /, '').replace(/\.$/, '') ?? 'no data',
  }));
  const notes = (summary.notes?.items ?? []).filter((n) => n.caught === 'no-telemetry' && !n.afterReach);
  const afterReach = (summary.notes?.items ?? []).filter((n) => n.afterReach === true).length;
  const labs = [];
  for (const [k, d] of devs) {
    const mode = d.labMode ?? labMode(k, config);
    // the night's words for a device it does not run (DESIGN-v3 §4: the iPad off, the Pixel 10 on demand)
    if (!d.lab) labs.push({ devKey: k, label: d.label, target: null, why: labNeeds(null, k, mode)?.words ?? (mode === 'demand' ? 'on demand only' : 'the lab did not run for it') });
    else if (!d.lab.reached) labs.push({ devKey: k, label: d.label, target: d.lab.target, why: d.lab.why || 'no reason given' });
  }
  for (const lab of summary.labs ?? []) {
    if (!lab.reached && !labDevKey(lab, config)) labs.push({ devKey: null, label: lab.machine ?? lab.target, target: lab.target, why: lab.why || 'no reason given' });
  }
  const excluded = Object.entries(summary.excluded ?? {})
    .filter(([, x]) => x && ((x.episodes ?? 0) > 0 || (x.skips ?? 0) > 0))
    .map(([key, x]) => ({ key, why: x.label ?? key, episodes: x.episodes ?? 0, frames: x.frames ?? 0, skips: x.skips ?? 0,
      devices: x.devices ?? {} }))
    .sort((a, b) => b.skips - a.skips || b.episodes - a.episodes || (a.key < b.key ? -1 : 1));
  // What was not computed today (a v2 input left out, or its step failed): said, never shown as nothing found.
  const missing = [];
  if (summary.recheck == null) missing.push('the re-check queue');
  if (summary.live == null) missing.push('the live copies');
  if (summary.builds && summary.builds.resolved == null) missing.push('which builds are on main');
  if (summary.cells == null) missing.push('the cells');
  if (!summary.main?.head) missing.push("main's head");
  return { devices, notes, labs, excluded, missing, afterReach, storeStops: summary.notes?.storeStops ?? null };
}
