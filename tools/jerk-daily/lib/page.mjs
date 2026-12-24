// The dashboard he reads each morning (CONTRACT.md, "lib/page.mjs", and DESIGN-v2 §6): one self-contained HTML file,
// inline CSS and SVG, the day's data inline, nothing loaded from anywhere (spacesheep's content origin allows only
// itself), light and dark, readable at 390 px. Every section has data-ss-id; radii are 8 px or less; no card has a
// stripe on one side; colour never says anything alone (each verdict is also a word or a number, and each mark also
// has a shape).
import { replaceRequestedView, reportTestFiles } from './typed-reports.mjs';
import { episodeLoad, loadBreakdown, deviceLoadDetails, replayLoad, loadGroup } from './load-context.mjs';
import { timingEvidence } from './presentation.mjs';
import { jetNoteEvidence } from './jet-motion.mjs';
import { verdictTable } from './verdict-table.mjs';
import { panSummary } from './pan-drift.mjs';
import { homedir } from 'node:os';
import { addDays, dayBounds, pacific, TITLE } from './day.mjs';
import { pagesOf, primaryPage } from './pages.mjs';
import {
  fmtRate, fmtInt, fmtPct, fmtHours, shortDate, longDate, displayView, pageAddress, noteState, noteClock, unseen,
  labTotals, labCost, labDevKey, labMode, settings, rate, targetWords, fmtMs, lagOf, lagWords, leftRunningWords, BASIS_WORDS, withUse,
  recheckCounts, recheckNotLive, recheckUnseeable, whenText, isDetectorNote, costChange, costChanges, tabletLabel, returnPressure, returnReading,
  isRequest, labNeeds, ghostBand, ghostTargetOf, requestFor, requestUrl, sameSkipRule, popSourceText, POPS_CHANGED, popWords, queueReadings,
} from './score.mjs';
import { withPace, rateOf, FAST } from './lab/cells.mjs';

// a count the lab measured, else a dash (a cost-only trace counts no pops and no frames: never print them as 0)
const cnt = (x) => (Number.isFinite(x) ? fmtInt(x) : '–');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// sheep refuses a page that names one of its recording words (flush-util's dreams_sheep_copy TERMS, read Fri 11 Dec
// 2026), and run.mjs never overrides that. His words reach the page through the notes, the re-check queue, the fix
// prompts and the embedded data, so before rendering every string of the day's data has such a word, with the rest
// of its word, replaced by "[…]" ("transcri" only warns there, and goes too). sheep also refuses its NDA mark, a
// private host name that stays out of this public repository: put its pattern in ~/.config/jerk-daily.json as
// {"refuse": ["<regex>"]} (loadConfig hands it over as config.private.refuse) and it is elided the same way. Only
// the published page is masked: summary.json and fix-queue.md keep his words. If sheep's list grows, the publish step
// fails with sheep's own words, and the new term belongs here.
const REFUSED = 'recording|transcri|diariz|\\.m4a|hi-q|screenpipe|\\btapes?\\b(?!-out)|-flush\\b|speaker_gate|recorder';
// A home folder (this machine's, then any user's on a Mac or Linux) is said as ~ before anything else: an error that
// names a path (sheep not found, a git error naming the jobs' clone) reaches the page and its embedded data, and the
// publish scan would then refuse the day's page (lib/publish.mjs).
const HOME_DIR = homedir();
const ANY_HOME = /\/(?:Users|home)\/[^/\s'"`<>]+/g;
const homeless = (t) => (HOME_DIR && HOME_DIR !== '/' ? String(t).split(HOME_DIR).join('~') : String(t)).replace(ANY_HOME, '~');
const maskers = new Map();
function masker(config) {
  const extra = (Array.isArray(config?.private?.refuse) ? config.private.refuse : []).filter((x) => typeof x === 'string' && x);
  const key = extra.join('\n');
  if (!maskers.has(key)) {
    const terms = [REFUSED, ...extra.map((x) => `(?:${x})`)].join('|');
    const word = new RegExp(`[\\p{L}\\p{N}_-]*(?:${terms})[\\p{L}\\p{N}_-]*`, 'giu');
    const bare = new RegExp(terms, 'giu');
    maskers.set(key, (t) => homeless(t).replace(word, '[…]').replace(bare, '[…]'));
  }
  return maskers.get(key);
}
export const REFUSED_TERMS = new RegExp(REFUSED, 'gi');
export const maskText = (s, config = null) => masker(config)(s);
export function maskRefused(v, config = null) {
  const mask = masker(config);
  const walk = (x) => {
    if (typeof x === 'string') return mask(x);
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [mask(k), walk(y)]));
    return x;
  };
  return walk(v);
}

// The steps of the run that make the page's data, and the ones of them that failed (run.mjs puts its record in
// summary.run). A failed step must show: an empty list of notes would otherwise read as "he said nothing". Every step
// makes data except the page and the publish.
const NOT_DATA = new Set(['page', 'publish']);
function failedSteps(summary) {
  const f = summary?.run?.failures;
  return Array.isArray(f) ? f.filter((x) => x && x.step && !NOT_DATA.has(x.step)) : [];
}
const failureOf = (summary, ...steps) => failedSteps(summary).find((f) => steps.includes(f.step)) ?? null;
const safeId = (s) => String(s ?? '').replace(/[^A-Za-z0-9_-]+/g, '-');
const plural = (n, one, many = `${one}s`) => `${fmtInt(n)} ${n === 1 ? one : many}`;
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
function listWords(xs) {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

// Verdict colours, checked with the dataviz validator (all pairs, protan and deutan): Okabe and Ito's bluish green,
// orange and vermillion on the light surface; on the dark surface their steps moved into the dark band
// (#1dad92, #ce8e31, #c9332f: worst pair CVD ΔE 11.4, normal vision 19.4).
const PALETTE = {
  light: { page: '#f9f9f9', surface: '#ffffff', ink: '#191919', ink2: '#666666', grid: '#e7e7e7', axis: '#c2c2c2',
    border: 'rgba(11,11,11,0.10)', good: '#009E73', warn: '#E69F00', bad: '#D55E00', none: '#8a8a8a', spark: '#8a8a8a', chip: '#efefef' },
  dark: { page: '#0b0b0b', surface: '#191919', ink: '#efefef', ink2: '#9c9c9c', grid: '#303030', axis: '#474747',
    border: 'rgba(255,255,255,0.10)', good: '#1dad92', warn: '#ce8e31', bad: '#c9332f', none: '#7a7a7a', spark: '#8f8f8f', chip: '#2a2a2a' },
};
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v * t + y[i] * (1 - t)).toString(16).padStart(2, '0')).join('')}`;
}
function vars(p, washT, tileT) {
  const v = { ...p };
  for (const k of ['good', 'warn', 'bad']) { v[`${k}-wash`] = mix(p[k], p.surface, washT); v[`${k}-tile`] = mix(p[k], p.surface, tileT); }
  v['none-tile'] = p.surface;
  return Object.entries(v).map(([k, x]) => `--${k}:${x}`).join(';');
}

const TOKEN = { green: 'good', amber: 'warn', red: 'bad', gray: 'none' };
const VERDICT_WORD = { green: 'green', amber: 'amber', red: 'red', gray: 'no data' };
const CATEGORY_WORD = { jerk: 'jerk', visual: 'visual', ui: 'interface', math: 'mathematics', feature: 'feature request', other: 'other' };
const STATE = {
  caught: { v: 'green', word: 'caught', why: 'How it was caught' },
  partly: { v: 'amber', word: 'partly caught', why: 'What was caught' },
  missed: { v: 'red', word: 'missed', why: 'Why it was missed' },
  'not-measured': { v: 'gray', word: 'not measured', why: 'Not measured' },
  'no-telemetry': { v: 'gray', word: 'no match', why: 'Why the match is uncertain' },
  // after the store's reach: what came later is not judged yet (review F2)
  'not-yet': { v: 'gray', word: 'not judged yet', why: 'Not judged yet' },
  unknown: { v: 'gray', word: 'unknown', why: 'Why' },
  // a feature note that asks for a test to be built (his 16:12 note of Fri 11 Dec 2026): neither caught nor missed
  request: { v: 'gray', word: 'a request for a test', why: 'Why it is neither caught nor missed' },
};
const RECHECK_STATE = {
  waiting: { v: 'amber', word: 'waiting' },
  reopened: { v: 'red', word: 'reopened' },
  're-seen': { v: 'gray', word: 'revisited' },
};
const BASIS_SHORT = { handover: 'at hand-over', shown: 'as shown', mixed: 'mixed count' };
const WHERE_NAME = { pages: 'GitHub Pages', spacesheep: 'spacesheep' };
// Which host each live copy is, said beside it (the device tiles split his use by the same two hosts).
const WHERE_HOST = { pages: 'github.io', spacesheep: 'spacesheep.dev, framed' };
const HOST_NAME = { pages: 'Pages', spacesheep: 'spacesheep' };
// How the lab reaches each device (lib/score.mjs LAB_MODE, as the night runs it: DESIGN-v3 §4)
const MODE_WORDS = { nightly: 'every night at 00:20, headless: cost per frame, ghosts and pops', window: 'at night when every gate lets it, cell by cell',
  demand: 'not at night unless you set it' };

// A shape per verdict, so it reads without colour: a circle with a tick, a triangle with "!", a square with a cross,
// a hollow circle with a dash.
function icon(v, size = 16) {
  const a = `class="ic" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" focusable="false"`;
  switch (v) {
    case 'green':
      return `<svg ${a}><circle cx="8" cy="8" r="7" class="f-good"/><path d="M4.6 8.3l2.3 2.3 4.5-4.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'amber':
      return `<svg ${a}><path d="M8 1.3l7 13.2H1z" class="f-warn"/><path d="M8 5.9v4" stroke="#0b0b0b" stroke-width="1.9" stroke-linecap="round"/><circle cx="8" cy="12.3" r="1.05" fill="#0b0b0b"/></svg>`;
    case 'red':
      return `<svg ${a}><rect x="1.5" y="1.5" width="13" height="13" rx="2" class="f-bad"/><path d="M5.3 5.3l5.4 5.4M10.7 5.3l-5.4 5.4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`;
    default:
      return `<svg ${a}><circle cx="8" cy="8" r="6.2" fill="none" class="s-none" stroke-width="1.6"/><path d="M5.2 8h5.6" class="s-none" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  }
}
const band = (per1k, t) => (!Number.isFinite(per1k) ? 'gray' : per1k > (t?.redPer1k ?? Infinity) ? 'red' : per1k <= (t?.greenPer1k ?? 0) ? 'green' : 'amber');
// A share of his use on old builds: none is green, under half amber, half or more red (always with its number).
const shareBand = (x) => (!Number.isFinite(x) ? 'gray' : x === 0 ? 'green' : x < 0.5 ? 'amber' : 'red');

function deviceOrder(summary, config) {
  const keys = (config?.devices ?? []).map((d) => d.key).filter((k) => summary.devices?.[k]);
  for (const k of Object.keys(summary.devices ?? {})) if (!keys.includes(k)) keys.push(k);
  return keys.map((key) => {
    const d = summary.devices[key], c = (config?.devices ?? []).find((x) => x.key === key) ?? {};
    return { key, d, short: d.short ?? c.short ?? key, label: d.label ?? c.label ?? key, target: d.target ?? c.target ?? {} };
  });
}
const devLabel = (summary, config, key) => summary.devices?.[key]?.label ?? (config?.devices ?? []).find((d) => d.key === key)?.label
  ?? (key === 'other' ? 'another device, not one of the five' : key ? `${key} device` : 'device unknown');
const devShort = (summary, config, key) => summary.devices?.[key]?.short ?? (config?.devices ?? []).find((d) => d.key === key)?.short
  ?? (key === 'other' ? 'other device' : key ? String(key) : 'device');

// A time as he reads it: "14:05" on the day itself, "Fri 11 Dec 00:37" on another date.
function when(x, summary, config) {
  let s = null;
  if (Number.isFinite(x)) s = pacific(x, config);
  else if (typeof x === 'string' && /^\d{4}-\d\d-\d\dT/.test(x) && Number.isFinite(Date.parse(x))) s = pacific(Date.parse(x), config);
  else if (typeof x === 'string' && /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(x)) s = x.slice(0, 16);
  if (!s) return null;
  const [date, hm] = s.split(' ');
  return date === summary.date ? hm : `${shortDate(date)} ${hm}`;
}
const lagFor = (build, summary) => lagOf(build, summary.builds?.resolved, { staleHours: summary.builds?.staleHours ?? 2 });

// The arrow against the 7-day median: up is more skips, so worse.
export function trendDirection(d) {
  const tr = d?.trend ?? {};
  if (!Number.isFinite(d?.per1k) || !Number.isFinite(tr.median7)) return null;
  const delta = Number.isFinite(tr.delta) ? tr.delta : d.per1k - tr.median7;
  if (Math.abs(delta) < Math.max(0.1, 0.1 * tr.median7)) return 'steady';
  return delta > 0 ? 'worse' : 'better';
}
function skipUnits(d) {
  if (d.source !== 'live' || d.skipRule == null) return '';
  if (d.skipRule === 'mixed') return 'Both counting rules were in use. Compare the run rates in the trend table.';
  if (d.skipRule === 1) return 'Counts runs of late frames.';
  if (d.skipRule !== 2) return 'Counting rule unknown.';
  const r = d.runSeries;
  return 'Counts missed pictures.' + (r?.per1k == null ? '' :
    ` The old count gives ${fmtRate(r.per1k)} runs per 1000 frames${r.omitted ? ` over ${fmtInt(r.frames)} comparable frames` : ''}.`);
}

function trendText(d, summary = null) {
  const tr = d?.trend ?? {};
  const dir = trendDirection(d);
  if (!Number.isFinite(d?.per1k)) return Number.isFinite(tr.median7) ? `no rate today (7-day median ${fmtRate(tr.median7)})` : 'no rate today';
  // a headline page that began within the week (its history days alone count: review F5) says when it began
  const hp = summary?.headlinePage;
  if (!dir) return hp?.began && hp.name && summary?.date && hp.began <= summary.date && hp.began > addDays(summary.date, -7) ? `${hp.name} began on ${shortDate(hp.began)}: no 7-day median yet` : 'no 7-day median yet';
  const m = fmtRate(tr.median7);
  if (dir === 'worse' && d.source === 'live' && d.live?.load?.pressure?.skips > 0) return `Raw rate above the 7-day median of ${m}`;
  if (dir === 'steady') return `<span class="arrow" aria-hidden="true">→</span> steady: 7-day median ${m}`;
  return `<span class="arrow" aria-hidden="true">${dir === 'worse' ? '↑' : '↓'}</span> ${dir} than the 7-day median of ${m}`;
}
const firstWords = (why) => String(why || 'no reason given').split(/[;,(]|:(?!\d)/)[0].trim();
// What the lab needs before it can run on the device (lib/score.mjs labNeeds, DESIGN-v3 §4): the night's refusal in
// the page's words ("needs your word: approve the lab", "needs one attended first run", "not attached", "lid shut"),
// else the gate's own words; and what he could set, when anything of his would change it.
const needsOf = (key, d) => labNeeds(d?.lab ?? null, key, d?.labMode ?? null);
const ownWords = (needs, lab) => needs && needs.state !== 'refused' && needs.words !== String(lab?.why ?? '').trim();
function labState(d, summary, key = null) {
  const lab = d.lab, mode = d.labMode;
  const needs = needsOf(key, d);
  if (!lab) return needs ? `lab: ${esc(needs.words)}` : mode === 'demand' ? 'lab: on demand only' : mode === 'nightly' ? 'lab: not run last night' : 'lab: not run today';
  if (!lab.reached) return ownWords(needs, lab) ? `lab: ${esc(needs.words)}` : `lab: not reached (${esc(firstWords(lab.why))})`;
  const t = mode === 'nightly' ? null : labTotals(lab);
  // a run he asked for (run.mjs --now, lib/night.mjs nowLabOfDay) is his day's, not the night's: said so
  const own = lab.onDemand ? ' (on demand)' : '';
  if (t) {
    return t.skips === 0
      ? `lab${own}: no skips in ${plural(t.scenarios, 'scenario')}`
      : `lab${own}: ${fmtRate(t.per1k)} skips per 1000 frames in ${plural(t.scenarios, 'scenario')}`;
  }
  const c = labCost(lab);
  if (!c) return `lab${own}: reached, nothing measured`;
  const ch = costChanges(lab, summary.labPrev?.[lab.target]);
  const vs = ch.compared ? `; against the night before: ${[ch.slower ? `${fmtInt(ch.slower)} slower` : null, ch.faster ? `${fmtInt(ch.faster)} faster` : null,
    ch.same ? `${fmtInt(ch.same)} the same` : null].filter(Boolean).join(', ')}` : '; no night before to compare with';
  return `lab${own}: ${fmtMs(c.p50)} ms a frame (median of ${plural(c.traces, 'trace')})${vs}`;
}
function lastSeenText(key, d, summary, history, config) {
  const w = when(d?.live?.lastSeen ?? d?.live?.lastTs, summary, config);
  if (w) return `last seen ${w}`;
  const prev = (history?.days ?? []).filter((h) => h.date < summary.date && (h.devices?.[key]?.frames ?? 0) > 0
    && (h.devices[key].source ?? h.devices[key].basis) !== 'lab').map((h) => h.date).sort().pop();
  return prev ? `last seen ${shortDate(prev)}` : 'no telemetry in the days on record';
}
function otherWindowText(ow) {
  if (!ow || !Number.isFinite(ow.share) || !(ow.share > 0)) return null;
  const share = ow.share > 1 ? ow.share / 100 : ow.share;
  const parts = [];
  if (Number.isFinite(ow.per1kWith)) parts.push(`${fmtRate(ow.per1kWith)} per 1000 then`);
  if (Number.isFinite(ow.per1kAlone)) parts.push(`${fmtRate(ow.per1kAlone)} alone`);
  return `another window of the page drew during ${fmtPct(share)} of these frames${parts.length ? `: ${parts.join(', ')}` : ''}`;
}

// The builds the device ran, most counted skips first, each marked when it is not on main or is stale; and, when one
// build that is not on main holds most of the skips, the rate on main's builds.
// What a stale build was behind: the newest build live when he used it (lib/builds.mjs inUseTable), else main's head.
const staleAgainst = (summary) => (summary.builds?.staleRef === 'newest' ? 'the newest build live when you used it' : 'main');

function tileBuilds(d, summary) {
  const rows = (d.buildsBySkips ?? []).filter((r) => r && r.build);
  if (!rows.length) return '';
  const top = rows.slice(0, 3);
  const li = top.map((r) => {
    const tags = [];
    if (r.offMain === true) tags.push(`<span class="tag" title="${esc(r.known === false ? 'git does not know this commit' : r.subject ? `“${r.subject}”` : 'main does not hold this commit')}">${icon('red', 11)}not on main</span>`);
    if (r.rebasedAs) tags.push(`<span class="tag">rebased onto main as ${esc(String(r.rebasedAs).slice(0, 7))}</span>`);
    if (r.repoName) tags.push(`<span class="tag" title="${esc(`a build of the ${r.repoName} repository, judged against its own main`)}">${esc(r.repoName)}</span>`);
    if (r.stale === true) tags.push(r.ref === 'newest'
      ? `<span class="tag" title="${esc(`${lagWords(r) ?? ''}, when you last ran it`)}">${icon('amber', 11)}${esc(fmtHours(r.hoursBehind))} behind the newest then</span>`
      : `<span class="tag">${icon('amber', 11)}${esc(fmtHours(r.hoursBehind))} behind main</span>`);
    const tag = tags.join('');
    const nums = r.skips != null ? `${plural(r.skips, 'skip')}${(r.frames ?? 0) > 0 ? ` · ${fmtRate(r.per1k)} per 1000` : ''}` : plural(r.episodes ?? 0, 'episode');
    return `<li><code>${esc(r.build)}</code>${tag}<span class="bn">${nums}</span></li>`;
  }).join('');
  const more = rows.length > top.length ? `<li class="gray">and ${plural(rows.length - top.length, 'more build')}</li>` : '';
  const o = d.offMain;
  const off = o ? `<p class="offmain">${esc(o.build)}, not on main, holds ${esc(fmtPct(o.share))} of the skips; on main's builds: ${o.mainPer1k != null ? `${fmtRate(o.mainPer1k)} per 1000 over ${fmtInt(o.mainFrames)} frames` : 'no frames'}.</p>` : '';
  const unknown = summary.builds?.resolved == null ? '<p class="gray">Which of them are on main is not known today.</p>' : '';
  return `<div class="tbuilds"><div class="bh">Builds, most skips first</div><ul>${li}${more}</ul>${off}${unknown}</div>`;
}

// "Pages 16.6 · spacesheep 65.6 per 1000" when both copies drew at least config.hostSplit.minFrames (600) attended
// frames that day, with the study of why spacesheep skips more under it when it did skip more that day (its address is
// private: ~/.config/jerk-daily.json {"hostSplit": {"study": {"url", "label"}}}, config.private.hostSplit.study). The
// score stays over both hosts.
function hostSplitLine(d, config, summary = {}) {
  const b = d?.byHost;
  if (!b || d.source !== 'live') return '';
  const min = Number(config?.hostSplit?.minFrames ?? 600);
  const both = ['pages', 'spacesheep'].every((h) => (b[h]?.frames ?? 0) >= min && Number.isFinite(b[h]?.per1k));
  if (!both) return '';
  // the headline page's two copies ("Orbiflow · Pages 16.6 · spacesheep 65.6") when another page is scored beside it
  const who = pagesOf(config).length > 1 && summary?.pages?.split !== 'one' ? `${esc(primaryPage(config).short)} · ` : '';
  const parts = ['pages', 'spacesheep'].map((h, i) => `${i ? '' : who}${HOST_NAME[h]} <b>${esc(fmtRate(b[h].per1k))}</b>`);
  const title = ['pages', 'spacesheep'].map((h) => `${HOST_NAME[h]}: ${fmtInt(b[h].skips)} skips in ${fmtInt(b[h].frames)} frames`).join('; ');
  // The two hosts often ran different builds that day: say so, or give the same build on both, which compares the
  // hosts alone (telemetry.mjs hostsOut).
  const short = (x) => {
    const repo = summary?.builds?.resolved ? lagFor(x, summary).repoName : null;
    return `${repo ? `${esc(repo)} ` : ''}${esc(String(x).slice(0, 7))}`;
  };
  const same = Array.isArray(b.sameBuild) ? b.sameBuild.find((x) => Number.isFinite(x?.pages?.per1k) && Number.isFinite(x?.spacesheep?.per1k)) : null;
  const tp = b.pages?.topBuild?.build, ts = b.spacesheep?.topBuild?.build;
  const note = same ? `<div class="hnote">the same build, ${short(same.build)}: ${HOST_NAME.pages} ${esc(fmtRate(same.pages.per1k))} · ${HOST_NAME.spacesheep} ${esc(fmtRate(same.spacesheep.per1k))}</div>`
    : tp && ts && tp !== ts ? `<div class="hnote">not the same build: mostly ${short(tp)} on ${HOST_NAME.pages}, ${short(ts)} on ${HOST_NAME.spacesheep}</div>` : '';
  const study = config?.private?.hostSplit?.study ?? config?.hostSplit?.study;
  const link = study?.url && b.spacesheep.per1k > b.pages.per1k ? `<div class="hstudy"><a href="${esc(study.url)}" target="_blank" rel="noopener">${esc(study.label || 'Why the hosts differ')}</a></div>` : '';
  return `<div class="hosts" title="${esc(title)}">${parts.join(' · ')} per 1000</div>\n${note}${link}`;
}

// The other pages' smaller rows (DESIGN-v3 §2: the old page, frozen but still open, while it was used on the device in
// the last 7 days): its attended rate by copy, never in the tile's score. "<short name>: Pages 12.0 · spacesheep 40.1
// per 1000 while you used it (3,210 frames)"; "<short name>: 1,200 frames seen, none while you used it"; "<short name>:
// not opened today; last Thu 10 Dec 17:40" (the short name is the page's own, config.app.pages.<key>.short).
function pageRowLines(d, config) {
  const rows = Array.isArray(d?.pageRows) ? d.pageRows : [];
  return rows.map((r) => {
    const name = esc(r.short ?? r.name ?? r.key);
    const att = r.attended?.frames ?? 0;
    let body;
    if (att > 0) {
      const hosts = ['pages', 'spacesheep'].filter((h) => (r.byHost?.[h]?.frames ?? 0) > 0 && Number.isFinite(r.byHost[h].per1k))
        .map((h) => `${HOST_NAME[h]} <b>${esc(fmtRate(r.byHost[h].per1k))}</b>`);
      body = `${hosts.length ? hosts.join(' · ') : `<b>${esc(fmtRate(r.per1k))}</b>`} per 1000 while you used it (${esc(fmtInt(att))} frames)`;
    } else if ((r.frames ?? 0) > 0) {
      body = `${esc(fmtInt(r.frames))} frames seen, none while you used it`;
    } else if ((r.episodes ?? 0) > 0) {
      body = 'opened today, no frames counted';
    } else {
      const last = Number.isFinite(r.recentTs) && config?.day ? pacific(r.recentTs, config) : null;
      body = `not opened today${last ? `; last ${esc(`${shortDate(last.slice(0, 10))} ${last.slice(11, 16)}`)}` : ''}`;
    }
    const title = `${r.name ?? r.short ?? r.key}: scored apart, never in this tile's number`;
    return `<div class="pagerow" title="${esc(title)}">${name}: ${body}</div>`;
  }).join('\n');
}

// The ghosts beside the skips (DESIGN-v3 §7): the page meter's ghost frames per 1000 frames of the headline page while
// he used the device in the last 7 days (lib/notes.mjs ghostSummary, scored by lib/score.mjs against the device's
// ghost target), with the worst grade the meter gave. Gray, saying why, when no count was read.
function ghostLine(d, config) {
  const g = d?.ghosts;
  if (!g || typeof g !== 'object') return '';
  const t = g.target ?? {};
  const v = g.verdict ?? 'gray';
  const who = `${primaryPage(config).short ?? 'the page'}, your use, 7 days`;
  const read = num(g.read) ?? 0, frames = num(g.frames) ?? 0;
  let main, sub;
  if (Number.isFinite(g.per1k)) {
    main = `ghosts <b>${esc(fmtRate(g.per1k))}</b> per 1000 frames`;
    sub = `${fmtInt(g.ghostFrames)} in ${fmtInt(read)} frames${g.grade ? `, worst grade ${g.grade}` : ''}`;
  } else if (read > 0) {
    main = 'ghosts: too few frames to judge';
    sub = `${fmtInt(read)} frames with a ghost count`;
  } else if (frames > 0) {
    main = 'ghosts: not counted';
    sub = `${fmtInt(frames)} frames, none with the meter's ghost count`;
  } else {
    main = 'ghosts: not used in 7 days';
    sub = null;
  }
  const share = Number.isFinite(g.gradedShare) && read + frames > 0 ? `; ${fmtPct(g.gradedShare)} of ghosting grades were moderate or severe` : '';
  const tip = `ghost frames per 1000 frames, the page meter's own count (${who})${share}`;
  return `<div class="ghosts" title="${esc(tip)}">${icon(v, 13)}<span>${main}</span></div>
<div class="gnote">ghost target ${esc(t.greenPer1k)} · red above ${esc(t.redPer1k)} · ${esc([who, sub].filter(Boolean).join(': '))}</div>
`;
}

// Hardware / browser breakdown when a tile spans more than one variant (M4 vs M1 vs Split View iPad; Chrome vs Safari on M5).
function modelSplitLine(d) {
  const m = d?.byModel;
  if (!m || typeof m !== 'object' || d.source !== 'live') return '';
  const entries = Object.entries(m).filter(([, x]) => x && (x.frames ?? 0) > 0 && Number.isFinite(x.per1k));
  if (!entries.length) return '';
  const notable = entries.length > 1 || entries.some(([k]) => k === 'M1' || k === 'Split View' || k === 'Safari');
  if (!notable) return '';
  const parts = entries.map(([k, x]) => `${esc(k)} <b>${esc(fmtRate(x.per1k))}</b>`);
  const title = entries.map(([k, x]) => `${k}: ${fmtInt(x.skips)} skips in ${fmtInt(x.frames)} frames (${plural(x.episodes, 'episode')})`).join('; ');
  return `<div class="models" title="${esc(title)}">${parts.join(' · ')} per 1000</div>\n`;
}

// Attended slowness / stall / WebKit-late / onset signals beside skip rate (surfaces zero-skip slowness).
function slownessFact(d) {
  const s = d?.slowness;
  if (!s || typeof s !== 'object' || d.source !== 'live') return null;
  const parts = [];
  if (s.presentation?.pairs && (s.presentation.held || s.presentation.lost)) {
    const t = s.presentation;
    parts.push(`${fmtInt(t.held)} held, ${fmtInt(t.lost)} lost in ${fmtInt(t.pairs)} browser pairs`);
  }
  if (Number.isFinite(s.slowFramesPer1k) && s.slowFramesPer1k > 0) parts.push(`${fmtRate(s.slowFramesPer1k)} slow/1k`);
  if ((s.zeroSkipSlowEpisodes ?? 0) > 0) parts.push(`${fmtInt(s.zeroSkipSlowEpisodes)} zero-skip slow ${s.zeroSkipSlowEpisodes === 1 ? 'ep' : 'eps'}`);
  if (Number.isFinite(s.min1sFps) && s.min1sFps > 0 && s.min1sFps < 50) parts.push(`min ${fmtRate(s.min1sFps)} fps`);
  if (Number.isFinite(s.maxStallMs) && s.maxStallMs >= 250) parts.push(`stall ${fmtMs(s.maxStallMs)} ms`);
  if (Number.isFinite(s.worstIntervalMs) && s.worstIntervalMs >= 40) parts.push(`gap ${fmtMs(s.worstIntervalMs)} ms`);
  if (Number.isFinite(s.maxWorkMs) && s.maxWorkMs >= 40) parts.push(`work ${fmtMs(s.maxWorkMs)} ms`);
  if (Number.isFinite(s.maxShownLatencyMs) && s.maxShownLatencyMs >= 50) parts.push(`shown lag ${fmtMs(s.maxShownLatencyMs)} ms`);
  if ((s.webkitBegunLate ?? 0) > 0) parts.push(`WebKit late ${fmtInt(s.webkitBegunLate)}`);
  if ((s.onsetSkips ?? 0) > 0) parts.push(`onset ${fmtInt(s.onsetSkips)}`);
  if (!parts.length) return null;
  return `slowness: ${parts.slice(0, 5).join(' · ')}`;
}

function pressureFacts(load, repeat) {
  if (!load) return esc(loadBreakdown(load));
  const rows = [['Serious or critical', load.pressure], ['Nominal or fair', load.lower], ['Unknown', load.unknown], ['External load', load.external]]
    .filter(([, b]) => b?.episodes)
    .map(([name, b]) => `<div><dt>${name}</dt><dd><strong>${b.per1k == null ? '–' : esc(b.per1k)}</strong></dd>
<dd>${fmtInt(b.skips)} skips in ${fmtInt(b.frames)} frames</dd></div>`).join('');
  return `<div class="cpu" role="group" aria-label="${esc(loadBreakdown(load))}">
<b>CPU pressure${load.cpuPeak ? ' peaked at ' + esc(load.cpuPeak) : ' unknown'}</b>
${repeat ? '<p>Repeat at lower load to see if the slowdown persists.</p>' : ''}
<span>Skips per 1,000 frames</span>
<dl>${rows}</dl>
${deviceLoadDetails(load).map(s => `<div>${esc(s)}</div>`).join('')}</div>`;
}

function tile(o, summary, history, config) {
  const { key, d, short, label, target: t } = o;
  const v = d.verdict ?? 'gray';
  const live = d.live;
  const unit = d.source === 'lab' ? 'skips per 1000 frames, in the lab' : d.scope === 'attended' ? 'skips per 1000 frames while you used it' : 'skips per 1000 frames';
  const seen = (d.unattended?.frames ?? 0) > 0 ? d.unattended.frames : (live?.frames ?? 0);
  const frames = d.source === 'live'
    ? `${fmtInt(d.frames)} frames ${d.scope === 'attended' ? 'while you used it' : 'seen'}${d.attended?.episodes ? ` in ${plural(d.attended.episodes, 'episode')}` : ''}`
    : seen > 0 ? `${fmtInt(seen)} frames seen, none while you used it` : 'no frames seen today';
  const left = leftRunningWords(d.unattended);
  // "of these frames": the frames the tile counts (its attended ones when it scores attended frames)
  const ow = otherWindowText(d.scope === 'attended' ? (d.otherWindow?.attended ?? d.otherWindow) : d.otherWindow);
  const needs = needsOf(key, d);
  const q = d.scope === 'attended' && d.source === 'live' && live?.attendedQuality;
  const quality = q && (q.gradedEpisodes
    ? `${fmtInt(q.blurryEpisodes)} blurry · ${fmtInt(q.softEpisodes)} soft out of ${plural(q.gradedEpisodes, 'graded episode')} during use`
    : 'No sharpness grades during use');
  const slowFact = slownessFact(d);
  const facts = [esc(skipUnits(d)), trendText(d, summary), esc(frames),
    d.source === 'live' && pressureFacts(live?.load, summary.loadChecks?.some(r => r.devKey === key)),
    live?.panDrift && esc(panSummary(live.panDrift)),
    slowFact && esc(slowFact), quality && esc(quality), ow && esc(ow), labState(d, summary, key),
    needs?.set ? `<b>What you could set:</b> ${esc(needs.set)}` : null,
    esc(lastSeenText(key, d, summary, history, config))].filter(Boolean);
  return `<article class="tile v-${v}" data-ss-id="tile-${safeId(key)}" aria-label="${esc(`${label}: ${VERDICT_WORD[v]}`)}">
<div class="tname"><b>${esc(short)}</b><span>${esc(label)}</span></div>
<div class="verdict">${icon(v, 18)}<b>${VERDICT_WORD[v]}</b></div>
<div class="big">${Number.isFinite(d.per1k) ? fmtRate(d.per1k) : '–'}<span class="unit">${unit}</span></div>
<div class="target">target ${esc(t.greenPer1k)} · red above ${esc(t.redPer1k)}</div>
${ghostLine(d, config)}${modelSplitLine(d)}${hostSplitLine(d, config, summary)}${pageRowLines(d, config) ? `${pageRowLines(d, config)}\n` : ''}${d.basis && BASIS_WORDS[d.basis] ? `<div class="basis">${esc(BASIS_WORDS[d.basis])}</div>\n` : ''}${left ? `<div class="left">${esc(left)}</div>\n` : ''}<ul class="facts">${facts.map((f) => `<li>${f}</li>`).join('')}</ul>
${tileBuilds(d, summary)}
<p class="why">${esc(d.why)}</p>
</article>`;
}

// ---------- waiting for your look ----------

function recheckItem(r, summary, config) {
  const st = r.status === 'waiting' && r.liveTs != null && r.seeable === false ? { v: 'gray', word: 'cannot be re-seen' }
    : RECHECK_STATE[r.status] ?? { v: 'gray', word: r.status ?? 'unknown' };
  const view = r.view ? displayView(r.view) : [r.sig, r.print].filter(Boolean).map(displayView).join(' · ') || 'view unknown';
  const fixAt = whenText(r.fixTs, config);
  const fix = r.fixCommit
    ? `${r.explicitFix ? 'linked fix' : 'first linked change'} <code>${esc(r.fixCommit)}</code>${r.fixSubject ? ` “${esc(r.fixSubject)}”` : ''}${fixAt ? `, ${esc(fixAt)}` : ''}`
    : 'fix not named';
  const live = whenText(r.liveTs, config);
  const seenAt = whenText(r.reSeenTs, config);
  const reopenAt = whenText(r.reopenedBy?.pt ?? r.reopenedBy?.ts, config);
  // Older summaries called a build with no recorded visit undeployed.
  const status = r.why ? displayView(r.why).replace(
    'the fix is not live yet: no episode on any device ran a build that holds it',
    'No recorded visit used a build with this change')
    : r.status === 're-seen' ? `opened again${seenAt ? ` ${seenAt}` : ''}, with no later note`
      : r.status === 'reopened' ? `a later note${reopenAt ? ` (${reopenAt})` : ''} named the view again`
        : r.status === 'waiting' ? live ? `First recorded use ${live}. No return on this device in this view yet`
          : 'No recorded visit used a build with this change' : null;
  const addr = pageAddress(config, r.link);
  const dev = tabletLabel(r) ?? devShort(summary, config, r.devKey);
  const pressure = returnPressure(r);
  return `<li class="recheck" data-ss-id="recheck-${safeId(r.noteId)}">
<div class="note-head"><span class="chip st-${st.v}">${icon(st.v, 14)}${esc(st.word)}</span><span class="time">${esc(whenText(r.notePt ?? r.noteTs, config) ?? '–')}</span><span class="meta">${esc(dev)} · ${esc(view)}</span></div>
<blockquote>${reportQuote(r, config)}</blockquote>
<div class="meta">${fix}${status ? ` · ${esc(status)}` : ''}${pressure ? '<br>' + esc(pressure) : ''}</div>
${r.measurement ? `<p class="return-reading">${esc(returnReading(r, '\n')).replaceAll('\n', '<br>')}</p>` : ''}
${addr ? `<div class="meta"><a href="${esc(addr)}" target="_blank" rel="noopener">open this view${r.devKey && r.devKey !== 'other' ? ` (on the ${esc(dev)}, to re-check it there)` : ''}</a></div>` : ''}
</li>`;
}

function recheckSection(summary, config) {
  const list = summary.recheck;
  const lost = failureOf(summary, 'recheck');
  if (!Array.isArray(list)) return `<p class="empty">${lost ? `The re-check queue could not be made today: ${esc(lost.error || 'no reason given')}.` : 'The re-check queue was not made today.'}</p>`;
  if (!list.length) return '<p class="empty">Nothing waits for your look: no fix of the last 14 days answers a note of yours in a view you can open again.</p>';
  const c = recheckCounts(list);
  const notLive = recheckNotLive(list);
  const unseeable = recheckUnseeable(list);
  const chips = [['waiting', 'waiting'], ['reopened', 'reopened'], ['re-seen', 'revisited']]
    .map(([s, w]) => `<span class="chip st-${RECHECK_STATE[s].v}">${icon(RECHECK_STATE[s].v, 14)}${fmtInt(c[s])} ${w}</span>`).join('')
    + (notLive ? `<span class="chip st-gray">${icon('gray', 14)}${fmtInt(notLive)} without a recorded visit</span>` : '')
    + (unseeable ? `<span class="chip st-gray">${icon('gray', 14)}${fmtInt(unseeable)} cannot be re-seen</span>` : '');
  return `<p class="lede">These changes address notes from the last 14 days. Waiting means the change is live and the tracker has yet to see a return on the same device and view. Revisited means the tracker saw the view again. The gesture and result can still be unknown. A similar later complaint reopens the issue. A build counts as live once one of your devices has used it. If no episode identifies the view, only you can verify the change.</p>
<div class="chips" data-ss-id="recheck-counts">${chips}</div>
${recheckLists(list, summary, config)}`;
}

// Open: what was reopened, then the newest RECHECK_OPEN live fixes still waiting. Folded: older waiting fixes, those not
// live yet, and those re-seen (on 10 Dec the full list was 54 items, 17,000 px at 390 px wide).
const RECHECK_OPEN = 8;
function recheckLists(list, summary, config) {
  const byNew = (a, b) => (num(b.noteTs) ?? 0) - (num(a.noteTs) ?? 0);
  const reopened = list.filter((r) => r.status === 'reopened').sort(byNew);
  const seen = list.filter((r) => r.status === 're-seen').sort(byNew);
  const rest = list.filter((r) => r.status !== 'reopened' && r.status !== 're-seen');
  const waiting = rest.filter((r) => r.liveTs != null && r.seeable !== false).sort(byNew);
  const unseeable = rest.filter((r) => r.liveTs != null && r.seeable === false).sort(byNew);
  const notLive = rest.filter((r) => r.liveTs == null).sort(byNew);
  const ol = (xs) => `<ol class="notes">${xs.map((r) => recheckItem(r, summary, config)).join('\n')}</ol>`;
  const fold = (xs, words) => (xs.length ? `<details class="more"><summary>${esc(words)}</summary>${ol(xs)}</details>` : '');
  const open = [...reopened, ...waiting.slice(0, RECHECK_OPEN)];
  return [open.length ? ol(open) : '<p class="empty">No live fix waits for your look.</p>',
    fold(waiting.slice(RECHECK_OPEN), `${plural(waiting.length - RECHECK_OPEN, 'older fix', 'older fixes')} waiting`),
    fold(notLive, `${plural(notLive.length, 'fix', 'fixes')} without a recorded visit`),
    fold(unseeable, `${plural(unseeable.length, 'fix', 'fixes')} no episode can re-see (the view's name is not one the page reports)`),
    fold(seen, `${plural(seen.length, 'view', 'views')} revisited`)].filter(Boolean).join('\n');
}

// ---------- what you noticed ----------

// Link the inspector by recording ID. Build and time just narrow the
// surrounding list. Never put the note, device or session in this URL.
function episodeLink(id, ts, build, config) {
  if (!Number.isSafeInteger(id) || id <= 0) return '';
  const label = 'Episode ' + id;
  if (!Number.isSafeInteger(ts) || ts <= 0 || !config.telemetry?.base) return label;
  const url = new URL('/', config.telemetry.base);
  if (url.protocol !== 'https:') return label;
  url.searchParams.set('episode', id);
  url.searchParams.set('around', ts);
  url.searchParams.set('padSec', 30);
  if (/^[a-f0-9]{7,40}$/i.test(build)) url.searchParams.set('buildId', build);
  return `<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

function nearbyNote(n, config) {
  const e = n.nearbyEpisode;
  if (!e || n.afterReach || n.episodeId != null) return '';
  const delta = Math.round((e.ts - n.ts) / 1000);
  const when = delta ? Math.abs(delta) + ' s ' + (delta < 0 ? 'before' : 'after') : 'same second';
  const view = displayView([e.sig, e.print, e.chart].join(' · '));
  const details = [when, view, e.browser, e.act, 'build ' + e.build, e.reason].filter(Boolean);
  return `<p class="note-why"><b>Nearby only</b> · ${episodeLink(e.id, e.ts, e.build, config)} · ${details.map(esc).join(' · ')}. Excluded from the meter verdict.</p>`;
}

function otherGesture(n, config) {
  const e = n.otherJerk;
  if (!e || n.episodeId == null || e.id === n.episodeId) return '';
  const link = episodeLink(e.id, e.ts, e.build, config);
  const label = e.supports ? 'Related scrolling' : 'Other activity';
  return link ? `<p class="note-why"><b>${label}</b> · ${link} · ${esc(e.motion)} · ${esc(e.why)}. ${esc(episodeLoad(e.loadContext))}.${e.supports ? '' : ' Excluded from this verdict.'}</p>` : '';
}

function popReadings(n, config) {
  return (n.popEvidence ?? []).map(group => {
    const replay = `<p class="note-why"><b>Replay</b> · ${esc(group.replay)}</p>`;
    if (!group.others.length) return replay;
    const rows = group.others.map(e =>
      `<p class="note-why">${episodeLink(e.id, e.ts, e.build, config)} · ${esc(popSourceText(e, config))}</p>`);
    const heading = `${plural(rows.length, 'other episode')} with ${group.label} evidence`;
    return replay + `<details class="note-why"><summary>${esc(heading)}</summary>${rows.join('')}</details>`;
  }).join('');
}

// Keep the original quote in the archive. Long view hashes make a short
// report hard to read on a phone. Link only to a configured Orbiflow host.
function reportQuote(n, config) {
  const text = maskText(n.text, config);
  if (n.source !== 'typed') return esc(text);
  return replaceRequestedView(text, ({ url, hash }, label) => {
    const zoom = Number(new URLSearchParams(hash.slice(1)).get('z'));
    const title = (label || 'this view') + (Number.isFinite(zoom) && zoom > 0 ? ' at ×' + zoom : '');
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`;
  }, esc);
}

// A citation belongs to the report, independently of the availability
// of a device, an episode, or a matching visit after the change.
function typedChangeLink(n, fix, config) {
  if (n.source !== 'typed' || fix?.noteId !== n.id || fix?.source !== 'typed' ||
      !Number.isSafeInteger(fix.fixTs) || !Number.isSafeInteger(n.ts) ||
      fix.fixTs < n.ts || !/^[a-f0-9]{40}$/.test(fix.fixSha)) return '';
  const files = reportTestFiles(fix.tests);
  const links = files.map(path => '<a href="https://github.com/yaroslavvb/orbiflow/blob/' + fix.fixSha +
    '/' + path + '" target="_blank" rel="noopener noreferrer">' + esc(path) + '</a>');
  const tests = links.length > 1 ? '<details class="more"><summary>Tests changed in this commit (' + links.length +
    ')</summary><div class="meta">' + links.join('<br>') + '</div></details>' :
    links.length ? '<div class="meta">Test changed in this commit · ' + links[0] + '</div>' : '';
  return '<div class="meta">Linked change <a href="https://github.com/yaroslavvb/orbiflow/commit/' +
    fix.fixSha + '" target="_blank" rel="noopener noreferrer">' + fix.fixSha.slice(0, 8) + '</a> · ' +
    esc(maskText(fix.fixSubject, config)) + '</div>' + tests;
}

function noteItem(n, summary, config) {
  const st = STATE[noteState(n)] ?? STATE.unknown;
  const lag = n.build ? withUse(lagFor(n.build, summary), n.useLag) : null;
  const lw = lag ? lagWords(lag) : null;
  const meta = [
    n.source === 'typed' ? 'Typed report' : null,
    CATEGORY_WORD[n.category] ?? n.category ?? 'other',
    tabletLabel(n) ?? devLabel(summary, config, n.devKey),
    n.view ? displayView(n.view) : 'view unknown',
    n.build ? `build ${n.build}${lw ? `, ${lw}${lag.stale === true ? ' (stale)' : ''}` : ''}` : 'build unknown',
    n.episodes?.length ? plural(n.episodes.length, 'episode') + ' in the time window' : null,
    timingEvidence(n.presentation),
    ...jetNoteEvidence(n),
  ].filter(Boolean);
  const meter = isDetectorNote(n) ? `<span class="chip">${icon('gray', 14)}you said the meter missed it</span>` : '';
  const selected = episodeLink(n.episodeId, n.episodeTs ?? n.ts, n.build, config);
  const inspect = n.source === 'typed' && n.inspection && !selected &&
    episodeLink(n.inspection.id, n.inspection.ts, n.inspection.build, config);
  const pressure = replayLoad(n);
  // its entry in the page's REQUESTS.md (orbiflow's AGENTS.md: every note of his is recorded there), when it was read
  const entry = Array.isArray(summary.requests) ? requestFor(n, summary.requests, config) : null;
  const url = entry ? requestUrl(primaryPage(config), entry) : null;
  const rec = url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">its entry in REQUESTS.md</a>`
    : Array.isArray(summary.requests) && summary.requests.length ? ' · not in REQUESTS.md yet' : '';
  return `<li class="note" data-ss-id="note-${safeId(n.id)}">
<div class="note-head" id="report-${safeId(n.id)}"><span class="time">${esc(noteClock(n, config) || '–')}</span><span class="chip st-${st.v}">${icon(st.v, 14)}${st.word}</span>${meter}</div>
<blockquote>${reportQuote(n, config)}</blockquote>
<div class="meta">${meta.map(esc).join(' · ')}${selected ? ' · ' + selected : ''}${pressure ? ' · ' + esc(pressure) : ''}${rec}</div>
${typedChangeLink(n, summary.typedChanges?.find(c => c.noteId === n.id), config)}${popReadings(n, config)}
${n.why ? `<p class="note-why"><b>${st.why}:</b> ${esc(n.why)}</p>` : ''}
${inspect ? `<p class="note-why">For inspection only · ${inspect}. Excluded from attended scores.</p>` : ''}${otherGesture(n, config)}
${nearbyNote(n, config)}
</li>`;
}

function visualAlertsSection(summary, config) {
  const a = summary.visualAlerts;
  if (!a || a.date !== summary.date) return '';
  const devices = new Set();
  for (const totals of [a, a.withCounters, a.atExit, a.inspection]) {
    for (const group of totals?.groups ?? []) for (const row of group.rows) devices.add(row.device);
  }
  const filters = '<div id="visual-filters" hidden><label>Device<select id="visual-device">' +
    '<option value="">All devices</option>' + [...devices].sort().map(k =>
      `<option value="${esc(k)}">${esc(devShort(summary, config, k))}</option>`).join('') +
    '</select></label><label>CPU pressure<select id="visual-load"><option value="">All readings</option>' +
    '<option value="pressure">Serious or critical</option><option value="lower">Nominal or fair</option>' +
    '<option value="unknown">Unknown</option></select></label></div>';
  const category = (title, totals, which) => !totals ? '' :
    `<details class="visual-scope"><summary><strong>${title}</strong>` +
    `<span aria-live="polite">${fmtInt(totals.flagged)} of ${plural(totals.checked, 'episode')} with detector alerts</span></summary>` +
    (totals === a.atExit ? '<p class="meta">These episodes include input and drawn frames. A tab switch or navigation can affect the final samples. Skip totals include any skips excluded from the score at exit.</p>' : '') +
    visualBreakdown(totals, summary, config, which) + '</details>';
  return section('visual-alerts', 'Visual warnings',
    '<p class="lede">' + POPS_CHANGED + '</p>' +
    '<p class="lede">A picture fault can also trigger a pop. Each episode counts once, using the original counters. Filters apply to listed episodes only. CPU pressure can coincide with a fault without explaining it.</p>' +
    (devices.size ? filters : '') +
    category('Zero skips and pops', a, 'with both counters at zero') +
    category('With skips or pops', a.withCounters, 'with skips or pops') +
    category('Page hidden or closed', a.atExit, 'ending on hide or navigation') +
    (a.inspection ? '<details class="visual-scope"><summary><strong>For inspection only</strong>' +
      `<span aria-live="polite">${plural(a.inspection.listed, 'episode')}</span></summary>` +
      '<p class="meta">The window received input without focus, or the page closed or hid before a frame was drawn. These episodes stay outside the totals and verdicts above.</p>' +
      visualBreakdown(a.inspection, summary, config) + '</details>' : ''));
}

function visualBreakdown(a, summary, config, which) {
  const groups = (match, heading) => {
    const list = a.groups.filter(match);
    if (!list.length) return '';
    return `<div class="visual-category"><h3>${heading}</h3>` + list.map(g => {
      const rows = g.rows.map(e => {
        const fields = [when(e.ts, summary, config), devShort(summary, config, e.device), displayView(e.view),
          e.skips != null && plural(e.skips, 'skip'), e.excludedAtExit > 0 && fmtInt(e.excludedAtExit) + ' excluded at exit',
          e.pops != null && popWords(e), e.detail];
        const cpu = loadGroup({ v: 1, cpuStatus: 'observed', cpuPeak: e.pressure });
        return `<li data-id="${esc(e.id)}" data-dev="${esc(e.device)}" data-cpu="${cpu}">` +
          `${episodeLink(e.id, e.ts, e.build, config)} · ${fields.filter(Boolean).map(esc).join(' · ')}` +
          ` · <span>CPU pressure ${esc(e.pressure || 'unknown')}</span></li>`;
      });
      return `<details class="visual-group"${g.alert ? ' data-alert' : ''}><summary>${esc(g.label)} · <span>${plural(g.rows.length, 'episode')}</span></summary>` +
        `<ul>${rows.join('')}</ul></details>`;
    }).join('') + '</div>';
  };
  if (a === summary.visualAlerts.inspection) return groups(() => true, 'Episodes to inspect');
  if (!a.checked) return '<p class="empty">No attended episodes with both counters at zero.</p>';
  const lead = `<p class="lede">Of ${plural(a.checked, 'attended episode')} ${which}, ` +
    `<strong>${fmtInt(a.flagged)} had a visual alert</strong> and ${fmtInt(a.measuredOnly)} more had measurements to inspect. ` +
    (a.timingOnly ? `Browser timing alone identified ${plural(a.timingOnly, 'additional episode')} for review. ` : '') +
    'An episode can appear under several checks.</p>';
  const gaps = a.omitted ? `<p class="meta">Alert history was shortened in ${plural(a.omitted, 'episode')}.</p>` : '';
  return '<div class="visual-totals">' + lead + gaps + '</div>' + groups(g => g.alert, 'Detector alerts') +
    groups(g => !g.alert && !g.timing, 'Measurements without a matching alert') +
    groups(g => g.timing, 'Browser timing to review') +
    (a.groups.length ? '<p class="meta">These checks identify episodes to review. They cannot confirm what appeared on screen or what caused it.</p>' : '');
}

function measurementText(checks) {
  const missing = checks.filter(m => !m.detail).map(m => m.label);
  const saved = checks.filter(m => m.detail).map(m =>
    `<p class="note-why"><b>${esc(m.label)}</b> · ${esc(m.detail)}</p>`).join('');
  const gap = missing.length ? 'Missing ' + listWords(missing) : !saved ? 'No telemetry check for this report' : '';
  return (gap ? '<p class="note-why"><b>' + esc(gap) + '</b></p>' : '') + saved;
}

export function coverageSection(summary, config) {
  const c = summary.reportCoverage;
  if (!c?.total || c.date !== summary.date) return '';
  const notes = new Map(summary.notes.items.map(n => [n.id, n]));
  const meters = new Map();
  for (const v of summary.verdicts?.rows ?? []) {
    if (v.date !== c.date || !v.meter || !v.outcome) continue;
    if (!meters.has(v.id)) meters.set(v.id, []);
    meters.get(v.id).push(v);
  }
  const list = rows => '<ol class="notes">' + rows.map(row => {
    const n = notes.get(row.id);
    const device = tabletLabel(n) ?? devLabel(summary, config, n.devKey);
    const meta = [device + (n.inferred ? ' (inferred)' : ''), n.browser, n.view && displayView(n.view)].filter(Boolean);
    const link = episodeLink(row.episodeId, row.episodeTs, n.build, config);
    const context = link ? link + ' · CPU pressure ' + esc(row.cpuPeak || 'unknown') : esc(row.reason || 'No matching episode');
    const results = (meters.get(row.id) ?? []).map(v =>
      esc(v.meter) + ' · ' + esc(v.outcome.replace(/-/g, ' ')) + (v.basis === 'explicit' ? ' (reported)' : ''));
    return `<li class="note"><div class="note-head"><a href="#report-${safeId(n.id)}">Note at ${esc(noteClock(n, config) || 'unknown time')}</a>${row.covered ? '<span class="chip">Also in the meter table</span>' : ''}</div>
<div class="meta">${meta.map(esc).join(' · ')} · ${context}</div>
${results.length ? '<div class="meta">' + results.join(' &nbsp; / &nbsp; ') + '</div>' : ''}
${measurementText(row.checks)}</li>`;
  }).join('') + '</ol>';
  const reports = c.rows.filter(r => r.reported);
  const other = c.rows.filter(r => !r.reported);
  // Reports outside the shortlist still need a link to their checks.
  // Highlight any unknown result even if another meter did respond.
  const extra = [...(c.queueOnly ?? []), ...(c.meterRows ?? [])].filter(r => notes.has(r.id));
  const all = [...c.rows, ...extra];
  const measured = all.filter(r => r.checks.some(m => m.detail));
  const full = measured.filter(r => r.checks.every(m => m.detail)).length;
  // A previously saved day may have recorded checks only for the shortlist.
  // Do not turn those absent report entries into failed measurements.
  const counts = all.length === c.total && new Set(all.map(r => r.id)).size === c.total
    ? `<p class="lede"><b>Original readings</b> · ${plural(full, 'report')} had readings for every listed check, ${fmtInt(measured.length - full)} had some and ${fmtInt(c.total - measured.length)} had none.</p>` : '';
  const unknown = r => meters.get(r.id)?.some(v => v.outcome === 'unknown');
  const uncertain = extra.filter(unknown);
  const rest = extra.filter(r => !unknown(r));
  const group = (rows, label) => rows.length
    ? '<details class="more"><summary>' + plural(rows.length, 'report') + label + '</summary>' + list(rows) + '</details>' : '';
  return `<h3>Report coverage on ${esc(shortDate(c.date))}</h3>
<p class="lede">${c.represented} of ${plural(c.total, 'visual or motion report')} had a row for skips, pops, ghosts or blur. ${c.unscored} had no row. Each report counts once here. A saved measurement alone cannot establish what appeared on screen.</p>
${counts}
${reports.length ? '<h3>' + plural(reports.length, 'reported miss', 'reported misses') + ' without a matching meter verdict</h3>' + list(reports) : ''}
${group(uncertain, ' with an unknown meter result')}
${other.length ? '<details class="more"><summary>' + plural(other.length, reports.length ? 'other report' : 'report') + ' outside the meter table</summary>' + list(other) + '</details>' : ''}
${group(rest, ' with meter results and original checks')}`;
}

function notesSection(summary, config) {
  const all = summary.notes?.items ?? [];
  const lost = failureOf(summary, 'notes');
  if (!all.length) return lost ? `<p class="empty">The notes could not be read today: ${esc(lost.error || 'no reason given')}.</p>` : '<p class="empty">No notes about the page today.</p>';
  // a request for a test to be built (DESIGN-v3 §7) is neither caught nor missed: listed apart, under the notes
  const items = all.filter((n) => !isRequest(n));
  const requests = all.filter(isRequest);
  const counts = {};
  for (const n of items) { const s = noteState(n); counts[s] = (counts[s] ?? 0) + 1; }
  const say = { missed: 'missed by the instruments', 'no-telemetry': 'without a matching episode', 'not-yet': "after the store's reach, not judged yet" };
  const words = Object.entries(STATE).filter(([s]) => counts[s]).map(([s, x]) => `${counts[s]} ${say[s] ?? x.word}`);
  const det = items.filter(isDetectorNote).length;
  const head = items.length ? `${plural(items.length, 'note')} about the page: ${esc(listWords(words))}${det ? `; in ${plural(det, 'note')} you said the meter missed it` : ''}.` : 'No note about a fault in the page today.';
  const asks = requests.length ? ` ${plural(requests.length, 'request')} for a test to be built ${requests.length > 1 ? 'are' : 'is'} listed apart, under the notes: what a request names is what to look for, not a fault you saw, so it is neither caught nor missed.` : '';
  const stops = storeStopsWords(summary);
  return `${stops ? `<p class="lede store-stops">${icon('amber', 12)} ${esc(stops)}</p>\n` : ''}<p class="lede">${head}${asks} A jerk or visual note counts as missed when the telemetry around it shows nothing of the kind; nothing measures interface, mathematics or feature notes. Each note says the build you spoke on and how far it was behind ${esc(staleAgainst(summary))}.</p>
${items.length ? noteLists(items, summary, config) : ''}${requests.length ? `${items.length ? '\n' : ''}<h3>Requests for a test</h3><ol class="notes" data-ss-id="requests">${requests.map((n) => noteItem(n, summary, config)).join('\n')}</ol>` : ''}`;
}

// Jerk, visual and unknown notes open; notes no instrument measures (interface, mathematics, features) folded under
// their count, in the same order.
function noteLists(items, summary, config) {
  const ol = (xs) => `<ol class="notes">${xs.map((n) => noteItem(n, summary, config)).join('\n')}</ol>`;
  const quiet = items.filter((n) => noteState(n) === 'not-measured');
  const open = items.filter((n) => noteState(n) !== 'not-measured');
  if (!quiet.length || !open.length) return ol(items);
  return `${ol(open)}\n<details class="more"><summary>${esc(plural(quiet.length, 'note'))} no instrument measures (interface, mathematics, features)</summary>${ol(quiet)}</details>`;
}

// ---------- views × devices ----------

function gridSection(summary, config) {
  const devs = deviceOrder(summary, config);
  const minFrames = settings(config).minFrames;
  const regressed = new Set((summary.regressions ?? []).filter((r) => r.view).map((r) => `${r.devKey}|${r.view}`));
  const rows = (summary.views ?? []).filter((v) => devs.some((o) => (v.perDevice?.[o.key]?.frames ?? 0) > 0));
  const lost = failureOf(summary, 'telemetry', 'store');
  if (!rows.length) return lost ? `<p class="empty">The telemetry could not be read today: ${esc(lost.error || 'no reason given')}.</p>` : '<p class="empty">No views with data today.</p>';
  const anyGhost = rows.some((v) => devs.some((o) => v.perDevice?.[o.key]?.ghost));
  const head = `<tr><th scope="col" class="vcol">View</th>${devs.map((o) => `<th scope="col"><span class="colname">${esc(o.short)}</span><span class="coltarget">target ${esc(o.target.greenPer1k)}</span>${o.d.basis && BASIS_SHORT[o.d.basis] ? `<span class="coltarget">${esc(BASIS_SHORT[o.d.basis])}</span>` : ''}${anyGhost ? `<span class="coltarget">ghost target ${esc(ghostTargetOf(config, o.key).greenPer1k)}</span>` : ''}</th>`).join('')}</tr>`;
  // the ghosts under the skips (DESIGN-v3 §7): that view on that device over the last 7 days of his use
  const ghostOfCell = (g, o, view) => {
    if (!g || !Number.isFinite(g.per1k)) return '';
    const tip = `${o.short} · ${displayView(view)}: ${fmtRate(g.per1k)} ghosts per 1000 frames while you used it in the last 7 days (${fmtInt(g.ghostFrames)} in ${fmtInt(g.read)} frames${g.grade ? `, worst grade ${g.grade}` : ''}), against a ghost target of ${g.target?.greenPer1k ?? '–'}`;
    return `<span class="gcell" title="${esc(tip)}">${icon(g.verdict ?? 'gray', 9)}${fmtRate(g.per1k)} ghosts</span>`;
  };
  const body = rows.map((v) => {
    const cells = devs.map((o) => {
      const c = v.perDevice?.[o.key];
      const gx = ghostOfCell(c?.ghost, o, v.view);
      if (!c || !((c.frames ?? 0) > 0) || !Number.isFinite(c.per1k)) return `<td class="c-none">no data${gx}</td>`;
      const addr = pageAddress(config, c.url);
      const cs = c.slowness;
      const slowTip = cs ? [
        Number.isFinite(cs.slowFramesPer1k) && cs.slowFramesPer1k > 0 ? `${fmtRate(cs.slowFramesPer1k)} slow/1k` : null,
        Number.isFinite(cs.worstIntervalMs) && cs.worstIntervalMs >= 40 ? `gap ${fmtMs(cs.worstIntervalMs)} ms` : null,
        Number.isFinite(cs.maxWorkMs) && cs.maxWorkMs >= 40 ? `work ${fmtMs(cs.maxWorkMs)} ms` : null,
        Number.isFinite(cs.maxStallMs) && cs.maxStallMs >= 250 ? `stall ${fmtMs(cs.maxStallMs)} ms` : null,
        (cs.webkitBegunLate ?? 0) > 0 ? `WebKit late ${fmtInt(cs.webkitBegunLate)}` : null,
        (cs.onsetSkips ?? 0) > 0 ? `onset ${fmtInt(cs.onsetSkips)}` : null,
      ].filter(Boolean).join(', ') : '';
      const tip = `${o.short} · ${displayView(v.view)}: ${fmtRate(c.per1k)} skips per 1000 frames (${plural(c.skips ?? 0, 'skip')} in ${fmtInt(c.frames)} frames${Number.isFinite(c.pops) ? `, ${popWords(c)}` : ''}${slowTip ? `; ${slowTip}` : ''}). ${loadBreakdown(c.load)}.${c.panDrift ? ' ' + panSummary(c.panDrift) + '.' : ''}${addr ? ' Opens this view.' : ''}`;
      const few = c.frames < minFrames;
      const lvl = few ? 'gray' : band(c.per1k, o.target);
      const up = !few && regressed.has(`${o.key}|${v.view}`) ? '<span class="up" title="worse than its 7-day median">↑</span>' : '';
      const inner = `${few ? '' : icon(lvl, 11)}${fmtRate(c.per1k)}${up}${few ? '<span class="few">few frames</span>' : ''}`;
      const content = addr ? `<a href="${esc(addr)}" target="_blank" rel="noopener" title="${esc(tip)}">${inner}</a>` : `<span title="${esc(tip)}">${inner}</span>`;
      const sx = (c.skips ?? 0) === 0 && (cs?.zeroSkipSlowEpisodes ?? 0) > 0 ? `<span class="scell" title="${esc(slowTip || 'zero-skip slowness')}">slow</span>` : '';
      const cpu = c.load?.pressure?.episodes ? `<span class="scell" title="${esc(loadBreakdown(c.load))}">CPU pressure</span>`
        : c.load?.external?.episodes ? `<span class="scell" title="${esc(loadBreakdown(c.load))}">machine load</span>` : '';
      const pan = c.panDrift?.alertedEpisodes ? `<span class="scell" title="${esc(panSummary(c.panDrift))}">pan drift</span>` : '';
      return `<td class="c-${few ? 'few' : lvl}">${content}${cpu}${pan}${sx}${gx}</td>`;
    }).join('');
    return `<tr><th scope="row" class="vcol"><span class="vname">${esc(displayView(v.view))}</span><span class="vframes">${fmtInt(v.frames)} frames</span></th>${cells}</tr>`;
  }).join('\n');
  const ghostWords = anyGhost ? ` Under a number, the ghosts: the page meter's ghost frames per 1000 frames in that view on that device while you used it over the last 7 days, marked against the device's ghost target (under its name).` : '';
  return `<p class="lede">The views you used most today (rows) on each device (columns). Each number is skips per 1000 frames in that view on that device while you used it, marked against that device's own target: ${icon('green', 12)} within it, ${icon('amber', 12)} above it, ${icon('red', 12)} over the red line. Devices count skips on different bases (under each name), so read a row device by device, never as a ranking. A gray number had under ${fmtInt(minFrames)} frames, too few to judge; ↑ marks a view worse than its 7-day median. Each number opens that view on the live page.${ghostWords}</p>
<div class="scroll"><table class="grid"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

// ---------- cells ----------

function cellsSection(summary, config) {
  const cells = summary.cells;
  const lost = failureOf(summary, 'cells');
  if (!Array.isArray(cells)) return `<p class="empty">${lost ? `The cells could not be picked today: ${esc(lost.error || 'no reason given')}.` : 'The cells were not picked today.'}</p>`;
  if (!cells.length) return '<p class="empty">No cells today.</p>';
  const devs = deviceOrder(summary, config);
  const minFrames = settings(config).minFrames;
  const head = `<tr><th scope="col">#</th><th scope="col" class="vcol">Cell</th>${devs.map((o) => `<th scope="col"><span class="colname">${esc(o.short)}</span><span class="coltarget">target ${esc(o.target.greenPer1k)}</span></th>`).join('')}<th scope="col">Notes</th><th scope="col">Clean nights</th></tr>`;
  const row = (c, i) => {
    const name = c.cell ?? [c.cls, c.print, c.chart, c.action].filter(Boolean).join(' · ');
    const real = pageAddress(config, c.realUrl), canon = pageAddress(config, c.canonical);
    const links = [real ? `<a href="${esc(real)}" target="_blank" rel="noopener">your view</a>` : null,
      canon ? `<a href="${esc(canon)}" target="_blank" rel="noopener">plain view</a>` : null].filter(Boolean).join(' · ');
    const devCells = devs.map((o) => {
      const x = c.devices?.[o.key];
      if (!x || !((x.frames ?? 0) > 0)) return '<td class="c-none">no data</td>';
      const r = Number.isFinite(x.per1k) ? x.per1k : rate(x.skips, x.frames);
      const few = x.frames < minFrames;
      const lvl = few ? 'gray' : band(r, o.target);
      const tip = `${o.short} · ${name}: ${fmtRate(r)} skips per 1000 frames while you used it (${plural(x.skips ?? 0, 'skip')} in ${fmtInt(x.frames)} frames)`;
      return `<td class="c-${few ? 'few' : lvl}"><span title="${esc(tip)}">${few ? '' : icon(lvl, 11)}${fmtRate(r)}${few ? '<span class="few">few frames</span>' : ''}</span></td>`;
    }).join('');
    const notes = Array.isArray(c.notes) ? c.notes.length : num(c.notes) ?? 0;
    return `<tr><td>${i + 1}</td><th scope="row" class="vcol"><span class="vname">${esc(displayView(name))}</span>${c.sig ? `<span class="vframes">signature ${esc(displayView(c.sig))}</span>` : ''}${c.why ? `<span class="vframes">${esc(c.why)}</span>` : ''}${links ? `<span class="vlinks">${links}</span>` : ''}</th>${devCells}<td>${fmtInt(notes)}</td><td>${Number.isFinite(c.cleanNights) ? fmtInt(c.cleanNights) : '–'}</td></tr>`;
  };
  // The first CELLS_OPEN rows open; the rest (carried cells, mostly) folded under their count, in a table of their own
  // (on 10 Dec there were 98 cells, 15,900 px at 390 px wide).
  const table = (xs, from) => `<div class="scroll"><table class="grid cells"><thead>${head}</thead><tbody>${xs.map((c, i) => row(c, from + i)).join('\n')}</tbody></table></div>`;
  const more = cells.length > CELLS_OPEN ? `<details class="more"><summary>${esc(plural(cells.length - CELLS_OPEN, 'more cell'))}, ranked lower</summary>${table(cells.slice(CELLS_OPEN), CELLS_OPEN)}</details>` : '';
  return `<p class="lede">The cells the lab runs, ranked. A cell is a class of orbifold (spherical, flat, hyperbolic, with cusps, with funnels), a print, a chart and an action; under its name, the exact signature it is kept with. Each number is a device's skips per 1000 frames while you used it in that cell, marked against that device's own target. "Your view" opens your worst episode's address in the cell, with its zoom and lengths; "plain view" the cell's plain address. A cell joins when it held 1 % of a device's skips or drew a visual note, and drops out after 3 clean nights.</p>
${table(cells.slice(0, CELLS_OPEN), 0)}${more}`;
}
const CELLS_OPEN = 12;

// ---------- fix queue ----------

function fixItem(f, summary, config) {
  const addr = f.address ?? pageAddress(config, f.url);
  const notes = (f.noteIds ?? []).map((id) => (summary.notes?.items ?? []).find((n) => n.id === id)).filter(Boolean);
  const earlier = (f.earlierNoteIds ?? []).map((id) => (summary.recheck ?? []).find((r) => r?.noteId === id)).filter(Boolean);
  const answers = [notes.length ? `answers your ${notes.length > 1 ? 'notes' : 'note'} at ${esc(listWords(notes.map((n) => noteClock(n, config))))}` : null,
    earlier.length ? `and your earlier ${earlier.length > 1 ? 'notes' : 'note'} of ${esc(listWords(earlier.map((r) => whenText(r.noteTs, config) ?? 'an earlier day')))}` : null].filter(Boolean).join(' ');
  const kind = f.kind === 'load-check' ? '<span class="chip">repeat at lower load</span>'
    : f.kind === 'detector' ? `<span class="chip">${icon('gray', 14)}detector: make the instrument see it</span>` : '';
  const originals = queueReadings(summary, f).map(r => {
    const n = notes.find(n => n.id === r.id);
    const link = r.exit ? 'Exit only · ' + episodeLink(r.exit.id, r.exit.ts, r.build, config)
      : episodeLink(r.episodeId, r.episodeTs, r.build, config);
    const heading = `<a href="#report-${safeId(r.id)}">Note at ${esc(noteClock(n, config) || r.id)}</a>`;
    const details = r.lines.map(line => `<li>${esc(line)}</li>`).join('');
    return `<div class="fix-readings">${heading}${link ? ' · ' + link : ''}` +
      (r.missing ? `<div><b>${esc(r.missing)}</b></div>` : '') +
      (details ? `<ul class="evidence">${details}</ul>` : '') + '</div>';
  }).join('');
  return `<li class="fix" data-ss-id="fix-${f.rank}">
<div class="fix-head"><span class="rank" aria-label="rank ${f.rank}">${f.rank}</span><b>${esc(f.title)}</b></div>
<div class="meta">${kind}${esc(tabletLabel(f) ?? devLabel(summary, config, f.devKey))} · ${esc(f.view ? displayView(f.view) : 'view unknown')}${addr ? ` · <a href="${esc(addr)}" target="_blank" rel="noopener">open this view</a>` : ''}${answers ? ` · ${answers}` : ''}</div>
${originals ? '<h4>Original measurements</h4>' + originals : ''}<ul class="evidence">${(f.evidence ?? []).map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
<div class="fix-actions"><button type="button" class="copy" data-copy="prompt-${f.rank}">Copy prompt</button><span class="copy-status" role="status" aria-live="polite"></span></div>
<details><summary>Show the prompt</summary><pre class="prompt" id="prompt-${f.rank}">${esc(f.prompt)}</pre></details>
</li>`;
}

// An update before the next daily run can show a newly reported issue
// without recomputing yesterday's rates from part of a day. Only the
// verified report can show its own measurements, never a raw episode.
export function recentSection(rows, summary, config, incomplete = false) {
  if (!rows?.length && !incomplete) return '';
  const { toMs } = dayBounds(summary.date, config);
  const seen = new Set(summary.notes?.items?.map(n => n.id));
  const items = [];
  for (const n of rows ?? []) {
    const voice = n.source === 'voice' && /^n-\d{4}-\d{6}[b-z]?$/.test(n.id);
    const typed = n.source === 'typed' && /^n-\d{4}-\d{6}-\d+$/.test(n.id);
    if ((!voice && !typed) || !Number.isSafeInteger(n.ts) || n.ts < toMs || seen.has(n.id)) continue;
    seen.add(n.id);
    const pointer = n.inspection ?? { id: n.episodeId, ts: n.episodeTs, build: n.build };
    const link = typed && n.pin && n.pin.id === pointer.id && n.pin.build === pointer.build &&
      episodeLink(pointer.id, pointer.ts, pointer.build, config);
    const r = n.reading;
    const measured = link && !n.inspection && r && r.episodeId === pointer.id &&
      r.episodeTs === pointer.ts && r.build === pointer.build && r.checks?.length;
    const status = voice ? 'Awaiting daily episode matching' : !link ? 'No verified episode yet' : n.inspection
      ? 'Unfocused window · for inspection only' : measured
      ? 'CPU pressure ' + esc(r.cpuPeak || 'unknown') + ' · Awaiting the daily check'
      : 'Episode linked · awaiting the daily check';
    const change = typedChangeLink(n, n.recheck, config);
    const pending = n.pendingChecks && (!link || n.inspection)
      ? '<p class="note-why">' + (n.pendingChecks.length
        ? 'Still needed · ' + esc(maskText(listWords(n.pendingChecks), config)) : 'No telemetry check for this report') + '</p>' : '';
    items.push(`<li class="note" id="report-${safeId(n.id)}"><div class="note-head"><span class="time">${esc(pacific(n.ts, config))} Pacific</span><span class="chip">${voice ? 'Spoken' : 'Typed'} report</span></div>
<blockquote>${reportQuote(n, config)}</blockquote>
<div class="meta">${link ? link + ' · ' : ''}${status}</div>${measured ? measurementText(r.checks) : pending}${change}</li>`);
  }
  const warning = incomplete ? '<p class="alert">Some recent reports or their supporting evidence could not be read.</p>' : '';
  const list = items.length ? '<ul class="notes">' + items.join('') + '</ul>' : '';
  return list || warning ? '<h3>Reports since the daily cutoff</h3>' + warning + list +
    '<h3>Ranked fixes for ' + esc(shortDate(summary.date)) + '</h3>' : '';
}

function fixSection(summary, config) {
  const q = summary.fixQueue ?? [];
  if (!q.length) return '<p class="empty">Nothing to fix today.</p>';
  return `<p class="lede">Ranked: a jerk or visual fault where you said the meter missed it (a detector to fix, checked with a counter outside the page), then one the instruments missed, then a red device's worst view, a view that got worse, and an amber device's worst view. The builds in each are listed most skips first. Each prompt holds what an agent session needs to act alone, and names the note it answers, to cite in the commit.</p>
<ol class="fixes">${q.map((f) => fixItem(f, summary, config)).join('\n')}</ol>`;
}

// ---------- builds and copies ----------

// A live copy against main's head (lib/live.mjs): at the head green; behind it amber, red when it is more than the
// stale hours behind or not main's code at all; gray when it could not be read. Always in words too. Each page's copies
// are judged against that page's own main (lib/builds.mjs resolveBuilds: a build of another page's repository carries
// its repoName).
function copyItem(c, summary, config) {
  // "Orbiflow · GitHub Pages" when the config names more than one page (lib/live.mjs gives pageName only then)
  const name = `${c.pageName ? `${c.pageName} · ` : ''}${WHERE_NAME[c.where] ?? c.where ?? 'A copy'}`;
  const head = summary.main?.head;
  const lag = c.build ? lagFor(c.build, summary) : null;
  const behindObj = c.behindMain && typeof c.behindMain === 'object' ? c.behindMain : null;
  const commits = num(behindObj ? behindObj.commits : c.behindMain) ?? lag?.commitsBehind ?? null;
  const hours = num(behindObj ? behindObj.hours : c.hoursBehind) ?? lag?.hoursBehind ?? null;
  const page = num(c.pageBehindMain) ?? lag?.pageCommitsBehind ?? null;
  const rebasedAs = c.rebasedAs ?? lag?.rebasedAs ?? null;
  const staleHours = summary.builds?.staleHours ?? 2;
  const isHead = c.build && head && (head.short === c.build || String(head.sha ?? '').startsWith(String(c.build)));
  const behindWords = () => `${plural(commits, 'commit')}${hours != null ? ` / ${fmtHours(hours)}` : ''} behind main${page != null ? ` (${fmtInt(page)} of them on the page)` : ''}`;
  let v, status;
  if (c.error && !c.build) { v = 'gray'; status = `could not be read: ${c.error}`; }
  else if (!c.build) { v = 'gray'; status = 'its build could not be read'; }
  else if (c.known === false || lag?.known === false) { v = 'red'; status = 'a build git does not know: not on main'; }
  else if (c.onMain === false && !rebasedAs) { v = 'red'; status = `not on main${commits ? `, ${behindWords()}` : ''}`; }
  else if (isHead || commits === 0) { v = 'green'; status = rebasedAs ? `main's head, built before its rebase (main's ${String(rebasedAs).slice(0, 7)})` : "main's head"; }
  else if (commits != null) {
    v = hours != null && hours > staleHours ? 'red' : 'amber';
    status = `${rebasedAs ? `built before a rebase (main's ${String(rebasedAs).slice(0, 7)}), ` : ''}${behindWords()}`;
  } else { v = 'gray'; status = 'how far behind main is not known'; }
  if (c.error && c.build) status += `; ${c.error}`;
  const built = c.buildTs ? when(c.buildTs, summary, config) : null;
  const serves = !c.build ? '' : ` serves <code>${esc(c.build)}</code>${built ? ` (built ${esc(built)})` : ''}:`;
  const host = WHERE_HOST[c.where] ? ` <span class="gray">(${esc(WHERE_HOST[c.where])})</span>` : '';
  return `<li>${icon(v, 14)} <b>${esc(name)}</b>${host}${serves} ${esc(status)}.${c.url ? ` <a href="${esc(c.url)}" target="_blank" rel="noopener">open it</a>` : ''}</li>`;
}

function buildsSection(summary, config) {
  const b = summary.builds ?? {};
  const head = summary.main?.head;
  const lost = failureOf(summary, 'builds', 'live');
  const hours = b.staleHours ?? 2;
  const parts = [];
  parts.push(head?.short || head?.sha
    ? `<p class="lede">Main's head is <code>${esc(head.short ?? String(head.sha).slice(0, 7))}</code>${head.commitTs != null && when(head.commitTs, summary, config) ? `, committed ${esc(when(head.commitTs, summary, config))}` : ''}${head.subject ? ` (“${esc(head.subject)}”)` : ''}. A build is stale when it is more than ${esc(hours)} hours behind ${esc(staleAgainst(summary))}.</p>`
    : `<p class="lede">Main's head is not known today${lost ? `: ${esc(lost.error || 'no reason given')}` : ''}. A build is stale when it is more than ${esc(hours)} hours behind ${esc(staleAgainst(summary))}.</p>`);
  const copies = summary.live;
  parts.push(`<h3>The copies you open</h3>${!Array.isArray(copies)
    ? `<p class="empty">The live copies were not read today${failureOf(summary, 'live') ? `: ${esc(failureOf(summary, 'live').error || 'no reason given')}` : ''}.</p>`
    : copies.length ? `<ul class="copies" data-ss-id="copies">${copies.map((c) => copyItem(c, summary, config)).join('')}</ul>` : '<p class="empty">No copy was read.</p>'}`);

  const devs = deviceOrder(summary, config);
  const resolvedKnown = b.resolved != null;
  const rows = devs.map((o) => {
    const d = o.d;
    if (d.source !== 'live') return `<tr><th scope="row">${esc(o.short)}</th><td class="c-none" colspan="3">no use today</td></tr>`;
    const cell = (x) => (!Number.isFinite(x) ? '<td class="c-none">not known</td>' : `<td class="c-${shareBand(x)}">${icon(shareBand(x), 11)}${esc(fmtPct(x))}</td>`);
    return `<tr><th scope="row">${esc(o.short)}</th><td>${fmtInt(d.frames)}</td>${cell(b.stale?.[o.key])}${cell(b.offMain?.[o.key])}</tr>`;
  }).join('');
  parts.push(`<h3>Your use on old builds</h3>${resolvedKnown ? '' : '<p class="gray">Which builds are on main is not known today, so these shares are not either.</p>'}
<div class="scroll" data-ss-id="stale-use"><table class="days"><thead><tr><th scope="col">Device</th><th scope="col">Frames while you used it</th><th scope="col">On builds more than ${esc(hours)} h behind ${summary.builds?.staleRef === 'newest' ? 'the newest then' : 'main'}</th><th scope="col">On builds not on main</th></tr></thead><tbody>${rows}</tbody></table></div>`);

  const notes = (b.staleNotes ?? []).map((x) => ({ x, n: (summary.notes?.items ?? []).find((n) => n.id === x.noteId) })).filter(({ n }) => n);
  parts.push(`<h3>Notes you spoke on old builds</h3>${!resolvedKnown ? '<p class="empty">Not known today.</p>'
    : notes.length ? `<ul class="plain" data-ss-id="stale-notes">${notes.map(({ x, n }) => `<li><b>${esc(noteClock(n, config) || '–')}</b> ${esc(devShort(summary, config, n.devKey))} · ${esc(n.view ? displayView(n.view) : 'view unknown')} · build <code>${esc(x.build)}</code>, ${esc(lagWords(x) ?? 'not on main')}</li>`).join('')}</ul>`
      : `<p class="empty">None: every note of the day was spoken on a build of main at most ${esc(hours)} hours old.</p>`}`);
  return parts.join('\n');
}

// ---------- main's health ----------

function namesList(names, max = 12) {
  const shown = names.slice(0, max).map((n) => `<li><code>${esc(n)}</code></li>`).join('');
  const rest = names.length > max ? `<details><summary>and ${fmtInt(names.length - max)} more</summary><ul class="names">${names.slice(max).map((n) => `<li><code>${esc(n)}</code></li>`).join('')}</ul></details>` : '';
  return `<ul class="names">${shown}</ul>${rest}`;
}

const MAIN_LEDE = `<p class="lede">The page's own checks: the ratchet's whole run (tools/ratchet.mjs --jobs 4) on origin/main's head, by the mini each night. New failures are those test/check-baseline.json does not name, after the ratchet runs them once more alone; the count against the night before is beside it.</p>`;

// The ratchet's verdict (lib/score.mjs ratchetOfLab): its new failures by name, or why it judged nothing.
function ratchetBlock(r) {
  if (!r) return '';
  if (r.ran === false) return `<p class="gray">${icon('gray', 14)} The ratchet did not run: ${esc(r.why || 'no reason given')}.</p>`;
  if (r.freshCount == null) {
    const sofar = Number.isFinite(r.partialFresh) ? ` (it had found ${plural(r.partialFresh, 'new failure')} so far)` : '';
    return `<p class="gray">${icon('gray', 14)} The ratchet judged nothing: ${esc(r.why || 'its run did not finish')}${sofar}.</p>`;
  }
  const base = r.baseline?.count != null ? ` (${fmtInt(r.baseline.count)} named there${r.baseline.build ? `, recorded at build ${esc(r.baseline.build)}` : ''})` : '';
  const part = r.whole === false ? `; not a whole run: ${r.sectionsRan != null && r.sectionsListed != null ? `${fmtInt(r.sectionsRan)} of ${fmtInt(r.sectionsListed)} sections ran` : 'some sections did not run'}, so what is mended or gone is not said` : '';
  const out = [`<p class="mainline">${icon(r.freshCount === 0 ? 'green' : 'red', 16)} <b>${r.freshCount === 0 ? 'No new failure' : plural(r.freshCount, 'new failure')}</b> against test/check-baseline.json${base}${part}.</p>`];
  if (r.fresh?.length) out.push(namesList(r.fresh.map((f) => (f?.section ? `${f.section} › ${f.what}` : String(f?.what ?? f)))));
  const more = [
    r.mendedCount ? `${plural(r.mendedCount, 'check')} the baseline names ${r.mendedCount === 1 ? 'passes' : 'pass'} now (the baseline can drop ${r.mendedCount === 1 ? 'it' : 'them'})` : null,
    r.goneCount ? `${plural(r.goneCount, 'check')} the baseline names no longer ${r.goneCount === 1 ? 'exists' : 'exist'}` : null,
    r.flakyOnce ? `${plural(r.flakyOnce, 'failure')} passed when run again alone (not counted)` : null,
  ].filter(Boolean);
  if (more.length) out.push(`<p>${esc(more.join('; '))}.</p>`);
  return out.join('\n');
}

function mainSection(summary, config) {
  const m = summary.main;
  const lost = failureOf(summary, 'lab', 'main');
  if (!m || !m.measured) {
    const why = m?.why ?? "the mini's lab did not run";
    return `${MAIN_LEDE}\n<p class="gray">${icon('gray', 14)} Not measured today: ${esc(why)}${lost ? ` (the ${esc(lost.step)} step failed: ${esc(lost.error || 'no reason given')})` : ''}.</p>`;
  }
  const before = m.prevDate ? shortDate(m.prevDate) : 'the night before';
  let v, change;
  if (m.failing === 0) { v = 'green'; change = 'every check passes'; }
  else if (m.change == null) { v = 'amber'; change = 'no count from the night before to compare with'; }
  else if (m.change > 0) { v = 'red'; change = `${fmtInt(m.change)} more than ${before} (${fmtInt(m.prevFailing)})`; }
  else if (m.change < 0) { v = 'green'; change = `${fmtInt(-m.change)} fewer than ${before} (${fmtInt(m.prevFailing)})`; }
  else { v = 'amber'; change = `as many as ${before}`; }
  const ran = when(m.ranAt, summary, config);
  const where = [m.build ? `build ${m.build}` : null, m.machine ? `on the ${m.machine === 'mini' ? 'mini' : m.machine}` : null, ran ? `ran ${ran}` : null].filter(Boolean).join(', ');
  const parts = [`<p class="mainline">${icon(v, 16)} <b>${fmtInt(m.failing)}${Number.isFinite(m.total) ? ` of ${fmtInt(m.total)}` : ''} ${m.failing === 1 ? 'check fails' : 'checks fail'} on main</b>${where ? ` (${esc(where)})` : ''}: ${esc(change)}.</p>`];
  const rb = ratchetBlock(m.ratchet);
  if (rb) parts.push(rb);
  if (Array.isArray(m.newFailures)) {
    parts.push(m.newFailures.length ? `<h3>New since ${esc(before)} (${fmtInt(m.newFailures.length)})</h3>${namesList(m.newFailures)}` : `<p>No check fails that passed ${esc(before)}.</p>`);
    if (m.fixed?.length) parts.push(`<h3>Passing again (${fmtInt(m.fixed.length)})</h3>${namesList(m.fixed)}`);
  } else if (m.failing > 0) {
    parts.push(`<p class="gray">Which of them are new is not known: ${esc(before)} kept no names.</p>`);
  }
  if (Array.isArray(m.failingNames) && m.failingNames.length) {
    parts.push(`<details><summary>All ${plural(m.failingNames.length, 'failing check')}</summary><ul class="names">${m.failingNames.map((n) => `<li><code>${esc(n)}</code></li>`).join('')}</ul></details>`);
  }
  return `${MAIN_LEDE}\n${parts.join('\n')}`;
}

// ---------- Play at 4x ----------

// Last night's lab at four times the speed (DESIGN-v3 §6, §7; lib/score.mjs play4xPanel): a row per cell, the views his
// notes named first (with the note's time), then those he used most, then the night's slice of the rotation over the
// prints and charts; a column per machine. A cell: ghost frames out of frames, pops, skips (the devices only), the share
// of moving frames under the shutter, ms a frame. A machine not reached says the gate's words and what he could set.
// Under it: clocks-sweep's last line and its FAIL lines, the night's record, and the leak check (DESIGN-v3 §5).
const BAND_RANK = { gray: 0, green: 1, amber: 2, red: 3 };
const worstBand = (bands) => bands.reduce((w, b) => (BAND_RANK[b] > BAND_RANK[w] ? b : w), 'gray');
const pctText = (x) => `${Math.round(x)} %`;
const nightRange = (key) => (key && /^\d{4}-\d\d-\d\d$/.test(key) ? `the night to ${shortDate(key)}` : 'last night');

function p4Cell(c, col, row, config) {
  if (!c) return `<td class="c-none">${col.reached ? 'not in its run' : '–'}</td>`;
  if (!((c.frames ?? 0) > 0)) {
    const st = c.status && c.status !== 'measured' ? c.status : 'nothing counted';
    return `<td class="c-none">${esc(st)}${c.why ? `<span class="few">${esc(c.why)}</span>` : ''}</td>`;
  }
  const t = ghostTargetOf(config, col.key);
  const v = ghostBand(c.ghostPer1k, t);
  const counts = [plural(c.pops ?? 0, 'pop'), col.headless ? null : Number.isFinite(c.skips) ? plural(c.skips, 'skip') : 'skips not read'].filter(Boolean);
  const how = [Number.isFinite(c.shutterPct) ? `shutter ${pctText(c.shutterPct)}` : null, Number.isFinite(c.msPerFrame) ? `${fmtMs(c.msPerFrame)} ms` : null].filter(Boolean);
  const errs = (c.errors ?? []).length;
  const tip = `${col.short} · ${displayView(row.view ?? row.key)} at ×${paceText(rowPace(row))}: ${fmtInt(c.ghostFrames ?? 0)} ghost frames in ${fmtInt(c.frames)} frames`
    + `${Number.isFinite(c.ghostPer1k) ? ` (${fmtRate(c.ghostPer1k)} per 1000, ghost target ${t.greenPer1k}, red above ${t.redPer1k})` : ''}${c.grade ? `, worst grade ${c.grade}` : ''}`
    + `; ${counts.join(', ')}${Number.isFinite(c.shutterPct) ? `; the shutter on ${pctText(c.shutterPct)} of moving frames` : ''}${Number.isFinite(c.msPerFrame) ? `; ${fmtMs(c.msPerFrame)} ms a frame, median` : ''}`
    + `${errs ? `; ${c.errors.slice(0, 3).join('; ')}` : ''}`;
  return `<td class="c-${v}" title="${esc(tip)}"><span class="p4l">${icon(v, 11)}<b>${cnt(c.ghostFrames)}</b>&nbsp;/ ${cnt(c.frames)}</span><span class="p4l">${esc(counts.join(' · '))}</span>${how.length ? `<span class="p4l">${esc(how.join(' · '))}</span>` : ''}${errs ? `<span class="few">${esc(plural(errs, 'error'))}</span>` : ''}</td>`;
}

function p4Column(col, panel, summary, config) {
  const name = `<b>${esc(col.label)}</b>`;
  if (col.reached) {
    const t = ghostTargetOf(config, col.key);
    const bands = panel.rows.map((r) => r.cells?.[col.key]).filter((c) => c && (c.frames ?? 0) > 0).map((c) => ghostBand(c.ghostPer1k, t));
    const ran = when(col.ranAt, summary, config);
    const bits = [ran ? `ran ${ran}` : 'ran', col.build ? `build ${col.build}` : null, Number.isFinite(col.cells) ? plural(col.cells, 'cell') : null,
      col.headless ? 'headless, so no skips' : null,
      col.stoppedBy ? `stopped by ${col.stoppedBy === 'you' ? 'you' : col.stoppedBy === 'another-tool' ? 'another tool' : col.stoppedBy}` : null].filter(Boolean);
    return `<li>${icon(worstBand(bands), 14)} ${name}: ${esc(bits.join(' · '))}</li>`;
  }
  const n = col.needs;
  const own = n && n.state !== 'refused' && n.words !== col.why;
  const words = own ? n.words : col.why ?? n?.words ?? 'no run last night';
  const gate = own && col.why ? ` <span class="gray">(the gate: ${esc(col.why)})</span>` : '';
  const set = n?.set ? `<span class="set"><b>What you could set:</b> ${esc(n.set)}</span>` : '';
  return `<li>${icon('gray', 14)} ${name}: ${esc(words)}${gate}${set}</li>`;
}

function p4Table(panel, summary, config) {
  const cols = panel.columns;
  const head = `<tr><th scope="col" class="vcol">Cell</th>${cols.map((c) => `<th scope="col"><span class="colname">${esc(c.short)}</span><span class="coltarget">${esc(c.headless ? 'headless' : c.reached ? 'reached' : 'not reached')}</span><span class="coltarget">ghost target ${esc(ghostTargetOf(config, c.key).greenPer1k)}</span></th>`).join('')}</tr>`;
  const body = panel.rows.map((r) => {
    const pace = rowPace(r);
    const addr = r.hash ? pageAddress(config, withPace(r.hash, pace)) : null;
    const src = r.source === 'named' ? `named in your note${r.named?.time ? ` at ${r.named.time}` : ''}${r.named?.devKey ? ` (${devShort(summary, config, r.named.devKey)})` : ''}`
      : r.source === 'used' ? `one you used most${Number.isFinite(r.used) ? ` (#${r.used})` : ''}` : r.source === 'rotation' ? "the night's rotation" : null;
    const th = `<th scope="row" class="vcol"><span class="vname">${esc(displayView(r.view ?? r.key))}</span>${src ? `<span class="vframes">${esc(src)}</span>` : ''}${addr ? `<span class="vlinks"><a href="${esc(addr)}" target="_blank" rel="noopener">open it at ×${esc(paceText(pace))}</a></span>` : ''}</th>`;
    return `<tr>${th}${cols.map((c) => p4Cell(r.cells?.[c.key], c, r, config)).join('')}</tr>`;
  }).join('\n');
  return `<div class="scroll"><table class="grid p4"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}

// The pace a row ran at: its own, else its address's, else ×4 (a rotation case's address names none: lab/play4x.mjs).
// The link plays the view at it. Written as the address writes it, with a true minus sign for the other way.
const rowPace = (r) => num(r?.rate) ?? (r?.hash ? rateOf(r.hash) : null) ?? FAST;
const paceText = (r) => String(Math.round(Number(r) * 100) / 100).replace('-', '−');

function sweepLines(sw) {
  if (!sw) return '';
  const fails = sw.fails ?? [];
  // Older summaries kept just the last line. No details, no selected
  // cases and an interrupted run are three different situations.
  const footer = /^(\d+) of (\d+) cases as they should be(?:; (\d+) FAILED)?/.exec(sw.line || '');
  const failed = Math.max(fails.length, sw.failed ?? 0, footer ? +footer[2] - +footer[1] : 0, Number(footer?.[3]) || 0);
  const missing = failed - fails.length;
  const empty = sw.cases === 0 || footer?.[2] === '0';
  const endedEarly = !sw.ran || !sw.line || sw.timedOut;
  const color = failed ? 'red' : endedEarly || empty || !footer ? 'gray' : 'green';
  const status = sw.line ? `<b>${esc(sw.line)}</b>` : esc(sw.why || 'it gave no last line') + '.';
  const notes = [
    sw.timedOut && sw.line && 'Run timed out',
    empty && !failed && 'No cases measured',
    missing && `Failure details missing for ${plural(missing, 'case')}`,
  ].filter(Boolean).map(esc).join(' · ');
  const list = fails.map(f => {
    const [headline, ...context] = f.split(' | ');
    const measured = /^FAIL ([\w.#*-]+): (.+)$/.exec(headline);
    if (measured && context.length) {
      return `<li class="sweep-case"><details><summary><code>${esc(measured[1])}</code> · ${esc(measured[2])}</summary>` +
        context.map(line => `<div>${esc(line)}</div>`).join('') + '</details></li>';
    }
    const clipped = f.endsWith('…') && f.includes(': at rest ') && !f.includes(' — ');
    return `<li><code>${esc(f)}</code>${clipped ? ' Failure reason missing from this saved record.' : ''}</li>`;
  }).join('');
  return `<p class="sweep${color === 'gray' ? ' gray' : ''}">${icon(color, 14)} clocks-sweep on the mini: ${status}` +
    (notes ? ' · ' + notes : '') + (fails.length ? `; ${esc(plural(fails.length, 'FAIL line'))}:` : '') +
    '</p>' + (list ? `<ul class="fails" data-ss-id="sweep-fails">${list}</ul>` : '');
}

// The night's record (lib/night.mjs night.json): main's device code moved on from the commit he approved, the lab's own
// tests failed, or a sign of him ended the night.
function nightRecord(panel, summary, config) {
  const out = [];
  if (panel.approval?.ok && panel.approval.moved) out.push(`${icon('gray', 14)} ${esc(panel.approval.moved)}. What runs on your devices waits for your word on main's (node tools/jerk-daily/run.mjs --approve-lab prints it).`);
  if (panel.selftest && !panel.selftest.ok) out.push(`${icon('red', 14)} The lab's own tests failed${when(panel.selftest.at, summary, config) ? ` at ${esc(when(panel.selftest.at, summary, config))}` : ''}${Number.isFinite(panel.selftest.fail) ? ` (${esc(plural(panel.selftest.fail, 'failing test'))})` : ''}: no device ran after that.`);
  if (panel.ended) out.push(`${icon('gray', 14)} The night ended${when(panel.ended.at, summary, config) ? ` at ${esc(when(panel.ended.at, summary, config))}` : ''}: ${esc(panel.ended.why || 'a sign of you')}.`);
  return out.map((x) => `<p class="nightrec">${x}</p>`).join('');
}

// The leak check (DESIGN-v3 §5, lib/score.mjs leakCheck): "lab copies sent nothing tonight", or the leaking ids in red.
function leakLine(summary, config) {
  const l = summary.leak;
  if (!l || typeof l !== 'object') return `<p class="leak gray">${icon('gray', 14)} The leak check was not made today.</p>`;
  if (l.ok == null) return `<p class="leak gray">${icon('gray', 14)} No lab copy ran last night: nothing could leak.</p>`;
  const since = when(l.firstStart, summary, config);
  const byDev = new Map();
  for (const x of l.listed ?? []) byDev.set(x.devKey ?? null, [...(byDev.get(x.devKey ?? null) ?? []), x]);
  const listed = [...byDev].map(([k, xs]) => `${plural(xs.length, 'episode')} from your own tabs on the ${devShort(summary, config, k)} inside its run, from GitHub Pages or spacesheep (listed, not a leak): ${xs.map((x) => x.id ?? '?').join(', ')}`);
  // how far it read (run.mjs leakOf: to 06:00 of the night's morning, or as far as the store reached)
  const to = Number.isFinite(l.through) ? when(l.through, summary, config) : null;
  const among = `${plural(l.checked ?? 0, 'episode')} the store holds since the night's first lab start${since ? ` at ${since}` : ''}${to ? `, read to ${to}` : ''}`;
  if (l.ok) return `<p class="leak ok">${icon('green', 14)} <b>Lab copies sent nothing tonight</b>: 0 episodes from lab copies among the ${esc(among)}.${listed.length ? ` ${esc(listed.join('; '))}.` : ''}</p>`;
  const leaks = l.leaks ?? [];
  const hosts = [...new Set(leaks.map((x) => x.host || 'none given'))];
  return `<p class="leak bad">${icon('red', 14)} <b>${esc(plural(leaks.length, 'episode'))} from lab copies reached the collector: ${esc(leaks.map((x) => x.id ?? '?').join(', '))}</b>, among the ${esc(among)}: ${leaks.length > 1 ? 'their hosts are' : 'its host is'} neither GitHub Pages nor spacesheep (${esc(hosts.join(', '))}). A lab copy must send nothing: find the scenario that sent it before the next night.${listed.length ? ` ${esc(listed.join('; '))}.` : ''}</p>`;
}

function play4xSection(summary, config) {
  const p = summary.play4x;
  const lost = failureOf(summary, 'lab');
  const tail = leakLine(summary, config);
  if (!p || !Array.isArray(p.columns)) {
    return `<p class="empty">${lost ? `The night's lab could not be read today: ${esc(lost.error || 'no reason given')}.` : "No night's lab was read today, so there is no Play at 4x to show."}</p>\n${tail}`;
  }
  const lede = `<p class="lede">${esc(cap1(nightRange(p.key)))}: Play at four times the speed in each cell, on the latest Orbiflow served locally with its telemetry off: on the laptop and the Pixels when every gate let them, and headless on the mini. Each cell: ghost frames out of the frames counted (the page meter's own count, marked against that machine's ghost target), pops, skips (not from the mini, whose display is not a real 60 Hz screen), the share of moving frames under the shutter, and the median ms a frame. Rows: the views your notes named first, with the note's time, then the views you used most, then the night's slice of the rotation over every print and chart. Each view opens on the live page at ×4.</p>`;
  const cols = `<ul class="p4cols" data-ss-id="play4x-machines">${p.columns.map((c) => p4Column(c, p, summary, config)).join('')}</ul>`;
  const table = p.rows.length ? p4Table(p, summary, config) : '<p class="empty">No Play cell was measured last night.</p>';
  return [lede, cols, table, sweepLines(p.sweep), nightRecord(p, summary, config), tail].filter(Boolean).join('\n');
}
const cap1 = (x) => String(x).charAt(0).toUpperCase() + String(x).slice(1);

// ---------- lab ----------

// A scenario lasts a few seconds (about 180 frames), too short to mark alone: under minFrames its rate is a plain
// gray number, as in the grid; the machine's total is marked in the block's heading.
function labTable(lab, t, minFrames) {
  const rows = (lab.scenarios ?? []).map((s) => {
    const r = Number.isFinite(s.skips) ? rate(s.skips, s.frames) : null;
    const few = !((s.frames ?? 0) >= minFrames);
    const lvl = few ? 'few' : band(r, t);
    const cell = !Number.isFinite(r) ? '<td class="c-none">–</td>' : few ? `<td class="c-few">${fmtRate(r)}</td>` : `<td class="c-${lvl}">${icon(lvl, 11)}${fmtRate(r)}</td>`;
    const notes = [...(s.errors ?? []).map((e) => `error: ${typeof e === 'string' ? e : JSON.stringify(e)}`), s.note].filter(Boolean).join('; ');
    return `<tr><th scope="row">${esc(s.id)}</th><td>${esc(s.view ? displayView(s.view) : '')}</td><td>${esc(s.act ?? '')}</td><td>${cnt(s.frames)}</td><td>${cnt(s.skips)}</td>${cell}<td>${Number.isFinite(s.costP50Ms) ? s.costP50Ms.toFixed(1) : '–'} · ${Number.isFinite(s.costP95Ms) ? s.costP95Ms.toFixed(1) : '–'}</td><td>${cnt(s.pops)}</td><td class="lnote">${esc(notes)}</td></tr>`;
  }).join('');
  return `<div class="scroll"><table class="labt"><thead><tr><th scope="col">Scenario</th><th scope="col">View</th><th scope="col">Action</th><th scope="col">Frames</th><th scope="col">Skips</th><th scope="col">Skips per 1000 frames</th><th scope="col">Frame cost in ms, median · slowest 5%</th><th scope="col">Pops</th><th scope="col">Errors and notes</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// The cost per frame of each trace beside the night before's. A change under 5 % is the same; slower is amber (red
// from 25 %), faster green; each with its number and a word.
function costTable(lab, prev) {
  const before = prev?.costs ?? {};
  const rows = (lab.scenarios ?? []).map((s) => {
    const p = before[s.id];
    const now = Number.isFinite(s.costP50Ms) ? s.costP50Ms : null;
    const then = Number.isFinite(p?.p50) ? p.p50 : null;
    let change = '<td class="c-none">–</td>';
    const c = costChange(now, then);
    if (c) {
      const lvl = c.word === 'same' ? null : c.word === 'faster' ? 'green' : c.ratio >= 0.25 ? 'red' : 'amber';
      const text = `${c.word === 'same' ? '' : `${c.deltaMs > 0 ? '+' : '−'}${Math.abs(c.deltaMs).toFixed(1)} ms `}${c.word}`;
      change = lvl ? `<td class="c-${lvl}">${icon(lvl, 11)}${esc(text)}</td>` : `<td>${esc(text)}</td>`;
    }
    const pair = (a, b) => `${fmtMs(a)} · ${fmtMs(b)}`;
    const notes = [...(s.errors ?? []).map((e) => `error: ${typeof e === 'string' ? e : JSON.stringify(e)}`), s.note].filter(Boolean).join('; ');
    return `<tr><th scope="row">${esc(s.id)}</th><td>${esc(s.view ? displayView(s.view) : '')}</td><td>${esc(s.act ?? '')}</td><td>${pair(s.costP50Ms, s.costP95Ms)}</td><td>${p ? pair(p.p50, p.p95) : '–'}</td>${change}<td>${cnt(s.pops)}</td><td class="lnote">${esc(notes)}</td></tr>`;
  }).join('');
  return `<div class="scroll"><table class="labt"><thead><tr><th scope="col">Trace</th><th scope="col">View</th><th scope="col">Action</th><th scope="col">Cost per frame in ms, median · slowest 5%</th><th scope="col">${prev?.date ? `${esc(shortDate(prev.date))}` : 'The night before'}</th><th scope="col">Change</th><th scope="col">Pops</th><th scope="col">Errors and notes</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function loadWords(load) {
  if (!load || typeof load !== 'object') return null;
  const one = (x) => (Array.isArray(x) ? num(x[0]) : num(x));
  const a = one(load.before), b = one(load.after);
  return a == null && b == null ? null : `load ${a == null ? '–' : a.toFixed(1)} → ${b == null ? '–' : b.toFixed(1)}`;
}
function gateWords(gate) {
  const f = gate?.facts;
  if (!f) return null;
  if (Array.isArray(f)) return f.map(String).join('; ');
  if (typeof f === 'object') return Object.entries(f).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('; ');
  return String(f);
}

// The mode in words for a device (the iPad is never run at night, whatever its mode says: DESIGN-v3 §4).
const modeWords = (key, mode) => (key === 'ipad' ? 'never at night' : key === 'pixel10' && mode === 'demand' ? 'on demand only, unless you set labs.pixel10' : MODE_WORDS[mode]);
const setLine = (needs) => (needs?.set ? `<p class="set"><b>What you could set:</b> ${esc(needs.set)}</p>` : '');

function labBlock(o, summary, config) {
  const { key, d, label, target } = o;
  const lab = d.lab, mode = d.labMode ?? labMode(key, config);
  const id = `lab-${safeId(key)}`;
  const heading = (mark, facts) => `<h3>${mark} ${esc(label)} <span class="sub">· ${esc([modeWords(key, mode), ...facts].filter(Boolean).join(' · '))}</span></h3>`;
  const needs = labNeeds(lab ?? null, key, mode);
  if (!lab) {
    const why = needs?.words ? needs.words : mode === 'nightly' ? 'not run: the lab did not run last night' : 'not run: the lab did not run for it today';
    return `<div class="labblock off" data-ss-id="${id}">${heading(icon('gray', 14), [])}<p class="gray">${icon('gray', 14)} ${esc(why)}.</p>${setLine(needs)}</div>`;
  }
  if (!lab.reached) {
    const g = gateWords(lab.gate);
    // what it needs in the page's own words, then the gate's, quoted (as the Play at 4x column writes them)
    const said = ownWords(needs, lab) ? `${needs.words}${lab.why ? ` (the gate: ${lab.why})` : ''}` : lab.why || 'no reason given';
    return `<div class="labblock off" data-ss-id="${id}">${heading(icon('gray', 14), [])}<p class="gray">${icon('gray', 14)} not reached: ${esc(said)}</p>${g ? `<p class="gray">What the gate saw: ${esc(g)}</p>` : ''}${setLine(needs)}</div>`;
  }
  const ran = when(lab.ranAt, summary, config);
  const base = [lab.onDemand ? 'on demand, not the night\'s' : null, lab.machine && lab.machine !== label ? lab.machine : null, lab.build ? `build ${lab.build}` : null, ran ? `ran ${ran}` : null, loadWords(lab.load)];
  const tot = mode === 'nightly' ? null : labTotals(lab);
  if (!tot) {
    const c = labCost(lab), prev = summary.labPrev?.[lab.target] ?? null;
    const facts = [...base, c ? `${fmtMs(c.p50)} ms a frame, median of ${plural(c.traces, 'trace')}` : 'nothing measured'];
    return `<div class="labblock" data-ss-id="${id}">${heading(icon('gray', 14), facts)}${(lab.scenarios ?? []).length ? costTable(lab, prev) : '<p class="gray">No traces.</p>'}</div>`;
  }
  const facts = [...base, tot.skips === 0 ? `no skips in ${fmtInt(tot.frames)} frames`
    : `${fmtRate(tot.per1k)} skips per 1000 frames (${plural(tot.skips, 'skip')} in ${fmtInt(tot.frames)} frames)`];
  return `<div class="labblock" data-ss-id="${id}">${heading(icon(band(tot.per1k, target), 14), facts)}${labTable(lab, target, settings(config).minFrames)}</div>`;
}

function labSection(summary, config) {
  const devs = deviceOrder(summary, config);
  const blocks = devs.map((o) => labBlock(o, summary, config));
  for (const lab of summary.labs ?? []) {
    if (!labDevKey(lab, config)) {
      const name = lab.machine ?? lab.target ?? 'lab';
      blocks.push(labBlock({ key: lab.target ?? name, d: { lab, labMode: null }, label: name, target: {} }, summary, config));
    }
  }
  const lost = failureOf(summary, 'lab');
  return `<p class="lede">Each machine's run of the night, in full. The mini every night at 00:20, headless: the cost per frame of each trace beside the night before's (a headless skip count is noise, so it gives none). The laptop and the Pixel 9 at night, between 01:15 and 04:45, when every gate lets them: cell by cell, or gray with the gate's words and what you could set. The Pixel 10 on demand only, unless you set labs.pixel10; the iPad never at night, since no lock check that fails closed exists for it. Every run serves a local copy of the latest Orbiflow with its telemetry off, never the live one. A machine not reached is gray, never zero.${lost ? ` The lab step failed today: ${esc(lost.error || 'no reason given')}.` : ''}</p>${blocks.join('\n')}`;
}

// ---------- trend ----------

const DAYS = 14;
function pointsFor(key, summary, history, dates) {
  const byDate = new Map((history?.days ?? []).map((h) => [h.date, h]));
  return dates.map((date) => {
    if (date === summary.date) {
      const d = summary.devices?.[key];
      return d ? { per1k: Number.isFinite(d.per1k) ? d.per1k : null, frames: d.frames ?? 0, verdict: d.verdict, source: d.source, scope: d.scope, skipRule: d.skipRule, runSeries: d.runSeries } : null;
    }
    const day = byDate.get(date);
    const x = day?.devices?.[key];
    if (!x) return null;
    const source = x.source ?? (x.basis === 'lab' || x.basis === 'live' ? x.basis : null);
    const oldWindow = x.scope === 'attended' && day.attendedWindowMs !== summary.attendedWindowMs
      ? (day.attendedWindowMs ?? 300000) / 1000 : null;
    const oldRule = source !== 'lab' && !sameSkipRule(x.skipRule, summary.devices?.[key]?.skipRule);
    return { per1k: Number.isFinite(x.per1k) ? x.per1k : null, frames: x.frames ?? 0, verdict: x.verdict ?? 'gray', source, oldWindow, oldRule, skipRule: x.skipRule, runSeries: x.runSeries, scope: x.scope ?? (source === 'live' ? 'all' : null) };
  });
}

function spark(points, dates, t, short) {
  const W = 280, H = 56, L = 4, R = 62, T = 8, B = 8;
  const pw = W - L - R, ph = H - T - B;
  const vals = points.map((p) => p?.per1k).filter(Number.isFinite);
  const g = t.greenPer1k ?? 0;
  const yMax = Math.max(...vals, g * 1.5, 1) * 1.1;
  const x = (i) => L + (i * pw) / Math.max(1, points.length - 1);
  const y = (v) => T + ph - (Math.min(Math.max(v, 0), yMax) / yMax) * ph;
  const f1 = (n) => n.toFixed(1);
  const segs = [];
  let cur = [];
  points.forEach((p, i) => {
    if (Number.isFinite(p?.per1k)) cur.push([x(i), y(p.per1k)]);
    else { if (cur.length) segs.push(cur); cur = []; }
  });
  if (cur.length) segs.push(cur);
  const lines = segs.filter((s) => s.length > 1).map((s) => `<polyline class="ln" points="${s.map(([a, b]) => `${f1(a)},${f1(b)}`).join(' ')}"/>`).join('');
  const dots = segs.filter((s) => s.length === 1).map(([[a, b]]) => `<circle class="dot" cx="${f1(a)}" cy="${f1(b)}" r="2.2"/>`).join('');
  const ty = y(g);
  const base = g > 0 ? `<line class="base" x1="${L}" x2="${L + pw}" y1="${f1(y(0))}" y2="${f1(y(0))}"/>` : '';
  const ref = `<line class="target" x1="${L}" x2="${L + pw}" y1="${f1(ty)}" y2="${f1(ty)}"/><text class="reflabel" x="${L + pw + 8}" y="${f1(Math.min(H - 2, Math.max(9, ty + 3.5)))}">target ${esc(g)}</text>`;
  const last = points[points.length - 1];
  const now = Number.isFinite(last?.per1k) ? `<circle class="now f-${TOKEN[last.verdict] ?? 'none'}" cx="${f1(x(points.length - 1))}" cy="${f1(y(last.per1k))}" r="4.5"/>` : '';
  const step = pw / Math.max(1, points.length - 1);
  const how = (p) => (p.source === 'lab' ? ' in the lab' : p.scope === 'attended' ? ' while you used it' : p.scope === 'all' ? ', every episode' : '');
  const hits = points.map((p, i) => {
    const tip = Number.isFinite(p?.per1k)
      ? `${shortDate(dates[i])}: ${fmtRate(p.per1k)} skips per 1000 frames over ${fmtInt(p.frames)} frames${how(p)} (${VERDICT_WORD[p.verdict] ?? p.verdict})`
      : `${shortDate(dates[i])}: no data`;
    return `<rect class="hit" x="${f1(x(i) - step / 2)}" y="0" width="${f1(step)}" height="${H}"><title>${esc(tip)}</title></rect>`;
  }).join('');
  const seen = points.filter((p) => Number.isFinite(p?.per1k));
  const aria = seen.length
    ? `${short}: skips per 1000 frames on ${seen.length} of the last ${points.length} days, from ${fmtRate(seen[0].per1k)} to ${fmtRate(seen[seen.length - 1].per1k)}; target ${g}`
    : `${short}: no data in the last ${points.length} days`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${base}${ref}${lines}${dots}${now}${hits}</svg>`;
}

function trendSection(summary, history, config) {
  const devs = deviceOrder(summary, config);
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(summary.date, i - (DAYS - 1)));
  const rows = devs.map((o) => {
    const pts = pointsFor(o.key, summary, history, dates).map((p) => p?.oldWindow || p?.oldRule ? null : p);
    const d = o.d;
    return `<div class="trow" data-ss-id="trend-${safeId(o.key)}">
<div class="tname"><b>${esc(o.short)}</b><span>target ${esc(o.target.greenPer1k)} · red above ${esc(o.target.redPer1k)}</span></div>
${spark(pts, dates, o.target, o.short)}
<div class="tnow">${icon(d.verdict ?? 'gray', 14)}<b>${Number.isFinite(d.per1k) ? fmtRate(d.per1k) : 'no data'}</b> today<span>7-day median ${Number.isFinite(d.trend?.median7) ? fmtRate(d.trend.median7) : '–'}</span></div>
</div>`;
  }).join('\n');
  const table = `<details class="tableview"><summary>Show as a table</summary><div class="scroll"><table class="days"><thead><tr><th scope="col">Day</th>${devs.map((o) => `<th scope="col">${esc(o.short)}</th>`).join('')}</tr></thead><tbody>${
    dates.slice().reverse().map((date) => `<tr><th scope="row">${esc(shortDate(date))}</th>${devs.map((o) => {
      const p = pointsFor(o.key, summary, history, [date])[0];
      if (!Number.isFinite(p?.per1k)) return '<td class="c-none">no data</td>';
      const tag = p.oldWindow ? ` <span class="few">${esc(p.oldWindow)} s window</span>` : p.source === 'lab' ? ' <span class="few">lab</span>' : p.scope === 'all' ? ' <span class="few">every episode</span>' : '';
      const unit = p.skipRule === 1 ? 'runs' : p.skipRule === 2 ? 'pictures' : p.skipRule === 'mixed' ? 'mixed' : 'unit unknown';
      const runs = p.runSeries;
      const old = unit !== 'runs' && runs?.per1k != null ? ` · ${fmtRate(runs.per1k)} runs${runs.omitted ? ` over ${fmtInt(runs.frames)} frames` : ''}` : '';
      const label = p.source === 'lab' ? '' : ` <span class="few">${unit}${old}</span>`;
      return `<td class="c-${p.verdict ?? 'gray'}">${icon(p.verdict ?? 'gray', 11)}${fmtRate(p.per1k)}${label}${tag}</td>`;
    }).join('')}</tr>`).join('')
  }</tbody></table></div></details>`;
  return `<p class="lede">Skips per 1000 frames each day for the last ${DAYS} days, while you used the device; the dashed line is the device's target and the dot is today, marked as on the tiles. The table labels days that counted every episode. Earlier interaction windows appear only in the table. The 7-day median also leaves out days with less than a minute of drawing during use. Hover a day for its numbers, or open the table.</p>
<p class="lede">On 13 December 2026, build <code>8d8a255</code> changed the count from runs of late frames to missed pictures. One run can cost several pictures. The graph and median use matching counting rules. The table also gives runs per 1000 frames where recorded. That rate leaves out episodes where hiding the tab made the number of visible runs uncertain.</p>
<div class="trend">${rows}</div>${table}`;
}

// ---------- what it could not see ----------

function unseenSection(summary, config) {
  const u = unseen(summary, config);
  const parts = [];
  const failed = failedSteps(summary);
  if (failed.length) {
    parts.push(`<h3>Steps that failed</h3><ul>${failed.map((f) => `<li>${icon('red', 14)}<b>${esc(f.step)}</b>: ${esc(f.error || 'no reason given')}</li>`).join('')}</ul>`);
  }
  if (u.missing?.length) {
    parts.push(`<h3>Not computed today</h3><ul><li>${icon('gray', 14)}${esc(listWords(u.missing))}: the section that shows ${u.missing.length > 1 ? 'each' : 'it'} says so.</li></ul>`);
  }
  if (u.devices.length) {
    parts.push(`<h3>Devices not scored from your use</h3><ul>${u.devices.map((d) => `<li>${icon('gray', 14)}<b>${esc(d.label)}</b>: ${esc(d.why)}</li>`).join('')}</ul>`);
  }
  if (u.afterReach > 0) {
    parts.push(`<h3>Notes after the store's reach</h3><ul><li>${icon('gray', 14)}${esc(plural(u.afterReach, 'note'))} came after the store's reach${u.storeStops ? ` (${esc(u.storeStops)})` : ''}: not judged yet, and judged on the run after the store syncs.</li></ul>`);
  }
  if (u.notes.length) {
    parts.push(`<h3>Notes without a matching episode</h3><ul>${u.notes.map((n) => `<li><b>${esc(noteClock(n, config) || '–')}</b> “${esc(n.text)}” ${n.why ? `<span class="gray">(${esc(n.why)})</span>` : ''}${nearbyNote(n, config)}</li>`).join('')}</ul>`);
  }
  if (u.labs.length) {
    parts.push(`<h3>Lab targets not reached</h3><ul>${u.labs.map((l) => `<li><b>${esc(l.label)}</b>: ${esc(l.why)}</li>`).join('')}</ul>`);
  }
  if (u.excluded.length) {
    const shortOf = (k) => summary.devices?.[k]?.short ?? (config?.devices ?? []).find((d) => d.key === k)?.short ?? (k === 'other' ? 'other devices' : k);
    const order = (config?.devices ?? []).map((d) => d.key);
    const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
    parts.push(`<h3>Set aside, not counted</h3><ul>${u.excluded.map((x) => {
      const where = Object.entries(x.devices ?? {}).filter(([, n]) => n > 0).sort(([a], [b]) => rank(a) - rank(b))
        .map(([k, n]) => `${shortOf(k)} ${fmtInt(n)}`).join(', ');
      return `<li>${plural(x.skips, 'skip')} in ${plural(x.episodes, 'episode')}${x.frames > 0 ? `, ${plural(x.frames, 'frame')}` : ''}${where ? ` (${esc(where)})` : ''}: ${esc(String(x.why ?? ''))}</li>`;
    }).join('')}</ul>`);
  }
  return parts.length ? parts.join('\n') : '<p class="empty">Nothing: every device reported, every note had telemetry and the lab reached every machine.</p>';
}

const CSS = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
:root{color-scheme:light dark;${vars(PALETTE.light, 0.2, 0.07)}}
@media (prefers-color-scheme:dark){:root{${vars(PALETTE.dark, 0.3, 0.12)}}}
body{margin:0;background:var(--page);color:var(--ink);font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1120px;margin:0 auto;padding:18px 14px 44px}
a{color:inherit}
code{font:12.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere}
h1{font-size:23px;line-height:1.2;margin:0 0 4px;font-weight:650}
h2{font-size:18px;margin:0 0 8px;font-weight:650}
h3{font-size:15px;margin:14px 0 6px;font-weight:650}
.sub,.lede,.gray,.meta{color:var(--ink2)}
.sub{font-size:13px;font-weight:400}
.lede{font-size:13.5px;margin:0 0 12px;max-width:72ch}
.lede .ic{vertical-align:-1px}
.headline{margin:10px 0 0;font-size:15.5px;font-weight:550;max-width:80ch}
.alert{margin:10px 0 0;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--bad-wash);font-size:14px;max-width:80ch}
.alert .ic{vertical-align:-2px}
section{margin-top:30px}
.empty{color:var(--ink2);font-style:italic}
.ic{flex:none;display:inline-block;vertical-align:-2px}
.f-good{fill:var(--good)}.f-warn{fill:var(--warn)}.f-bad{fill:var(--bad)}.f-none{fill:var(--none)}.s-none{stroke:var(--ink2)}
.tiles{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
@media (min-width:1000px){.tiles{grid-template-columns:repeat(5,minmax(0,1fr))}}
.tile{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:12px;min-width:0}
.tile.v-green{background:var(--good-tile)}.tile.v-amber{background:var(--warn-tile)}.tile.v-red{background:var(--bad-tile)}
.tname b{display:block;font-size:17px}
.tname span{display:block;font-size:12px;color:var(--ink2)}
.verdict{display:flex;align-items:center;gap:6px;margin:8px 0 2px;font-size:15px}
.big{font-size:32px;font-weight:650;line-height:1.1;margin-top:4px}
.unit{display:block;font-size:12px;font-weight:400;color:var(--ink2)}
.target{font-size:12.5px;margin-top:2px}
.basis{font-size:12.5px;margin-top:2px}
.hosts{font-size:12.5px;margin-top:4px}
.models{font-size:12px;margin-top:3px;color:var(--ink2)}
.hstudy{font-size:12px;margin-top:1px}
.hnote{font-size:12px;margin-top:1px;color:var(--ink2)}
.pagerow{font-size:12px;margin-top:3px;color:var(--ink2)}
.left{font-size:12.5px;margin-top:4px;color:var(--ink2)}
.facts{list-style:none;margin:8px 0 0;padding:0;font-size:12.5px;color:var(--ink2)}
.facts li{margin:2px 0}
.cpu{border-block:1px solid var(--border);padding:8px 0;margin:8px 0;overflow-wrap:anywhere}
.cpu b,.cpu p,.cpu dt,.cpu strong{color:var(--ink)}
.cpu p{margin:4px 0}
.cpu dl{margin:2px 0 7px;font-variant-numeric:tabular-nums}
.cpu dl>div{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:4px;margin-top:5px}
.cpu dd{margin:0}
.cpu dd:last-child{grid-column:1/-1;font-size:12px}
.arrow{font-weight:700;color:var(--ink)}
.tbuilds{margin-top:8px;font-size:12.5px}
.tbuilds .bh{font-weight:600}
.tbuilds ul{list-style:none;margin:2px 0 0;padding:0}
.tbuilds li{display:flex;flex-wrap:wrap;align-items:center;gap:2px 6px;margin:2px 0}
.tbuilds .bn{color:var(--ink2)}
.offmain{margin:4px 0 0}
.tag{display:inline-flex;align-items:center;gap:3px;font-size:11.5px;font-weight:600;padding:0 6px 0 3px;border-radius:6px;background:var(--chip)}
.why{font-size:12.5px;margin:8px 0 0}
.ghosts{display:flex;align-items:center;gap:5px;font-size:13px;margin-top:5px}
.ghosts b{font-size:15px}
.gnote{font-size:11.5px;color:var(--ink2);margin-top:1px}
.facts li.set,.set{font-size:12px;color:var(--ink2)}
.p4cols .set{display:block;margin:1px 0 0 20px}
p.set{margin:4px 0 0}
.grid td span.gcell{display:flex;align-items:center;justify-content:center;gap:3px;font-size:10.5px;color:var(--ink2);margin-top:2px;white-space:nowrap}
.grid td span.scell{display:block;font-size:10px;color:var(--warn);margin-top:1px}
.p4 td{min-width:84px}
.p4 .p4l{display:block;white-space:nowrap}
.p4 td .ic{margin-right:3px}
.p4cols{list-style:none;margin:0 0 10px;padding:0;font-size:13.5px}
.p4cols li{margin:4px 0}
.p4cols .ic{margin-right:4px}
.sweep,.nightrec,.leak{font-size:13.5px;margin:10px 0 4px}
.sweep .ic,.nightrec .ic,.leak .ic{vertical-align:-2px;margin-right:3px}
.fails{margin:0 0 6px;padding-left:20px;font-size:12.5px}
.fails .sweep-case{list-style:none;margin-left:-20px;border-bottom:1px solid var(--border);overflow-wrap:anywhere}
.sweep-case summary{cursor:pointer;font-size:14px;min-height:44px;line-height:1.5;padding:11px 4px}
.sweep-case details div{padding:1px 4px 5px 20px;font-variant-numeric:tabular-nums}
.sweep-case details div:last-child{padding-bottom:12px}
#visual-filters:not([hidden]){display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:8px 16px;margin:12px 0}
#visual-filters label{font-weight:600;font-size:14px;min-width:0}
#visual-filters select{display:block;font:inherit;font-size:16px;font-weight:400;min-height:44px;margin-top:4px;padding:6px 8px;width:100%;border:1px solid var(--axis);border-radius:6px;background:var(--surface);color:var(--ink)}
.visual-scope{border-block-start:1px solid var(--border);margin-top:8px}
.visual-scope>summary{color:var(--ink);padding:12px 0;font-size:15px;min-height:44px}
.visual-scope>summary span{display:block;color:var(--ink2);font-size:14px;margin:2px 0 0 18px}
.visual-group{border-bottom:1px solid var(--border);overflow-wrap:anywhere}
.visual-group summary{font-size:14px;min-height:44px;line-height:1.5;padding:11px 4px}
.visual-group ul{max-height:24rem;overflow:auto;padding:0 4px 0 20px;margin:0 0 8px}
.visual-group li{font-size:13px;padding:4px 0}
.visual-group li span{display:inline-block}
.visual-group a{display:inline-block;min-height:44px;padding:12px 0}
.leak.bad{background:var(--bad-wash);border:1px solid var(--border);border-radius:8px;padding:8px 10px}
.notes,.fixes{list-style:none;margin:0;padding:0}
.note,.fix,.recheck{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 12px;margin:0 0 8px}
.note-head{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}
.time{font-weight:650;font-variant-numeric:tabular-nums}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;padding:1px 8px 1px 4px;border-radius:8px;background:var(--chip)}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}
.meta .chip{margin-right:6px}
blockquote{margin:6px 0;font-size:15px;overflow-wrap:anywhere}
blockquote::before{content:"“"}blockquote::after{content:"”"}
.meta{font-size:12.5px}
.note-why{font-size:13px;margin:6px 0 0}
.return-reading{font-size:14px;line-height:1.5;margin:8px 0;padding:8px 0 0;border-top:1px solid var(--border)}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;font-size:13px;width:100%}
th,td{border:1px solid var(--grid);padding:5px 6px;text-align:center;font-variant-numeric:tabular-nums}
thead th{font-weight:600;background:var(--surface)}
tbody th{text-align:left;font-weight:500;background:var(--surface)}
td{background:var(--surface)}
td.c-green{background:var(--good-wash)}td.c-amber{background:var(--warn-wash)}td.c-red{background:var(--bad-wash)}
td.c-none{color:var(--ink2);font-size:11.5px}
td.c-few{color:var(--ink2)}
td a,td span[title]{display:inline-flex;align-items:center;gap:3px;text-decoration:none;white-space:nowrap}
td a:hover,td a:focus-visible{text-decoration:underline}
.grid .vcol{min-width:7.5em}
.grid td{min-width:52px}
.vname{display:block}
.vframes,.coltarget{display:block;font-size:11px;color:var(--ink2);font-weight:400}
.vlinks{display:block;font-size:11.5px;font-weight:400}
.cells .vcol{min-width:11em}
.colname{display:block}
.up{font-weight:700;margin-left:1px}
.few{display:block;font-size:10px}
.fix-head{display:flex;gap:8px;align-items:flex-start}
.fix h4{font-size:15px;margin:12px 0 0}
.fix-readings{border-bottom:1px solid var(--border);font-size:14px;padding:0 0 6px;overflow-wrap:anywhere}
.fix-readings a{display:inline-block;min-height:44px;padding:11px 0}
.fix-readings .evidence{margin-bottom:2px}
.rank{flex:none;display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:6px;background:var(--chip);font-weight:700;font-size:13px}
.evidence{margin:8px 0;padding-left:20px;font-size:13px}
.evidence li{margin:2px 0}
.fix-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
button.copy{font:inherit;font-size:13.5px;font-weight:600;padding:6px 14px;border-radius:6px;border:1px solid var(--axis);background:var(--surface);color:var(--ink);cursor:pointer}
button.copy:hover{background:var(--chip)}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.copy-status{font-size:12.5px;color:var(--ink2)}
details{margin-top:8px}
summary{cursor:pointer;font-size:13px;color:var(--ink2)}
pre.prompt{white-space:pre-wrap;overflow-wrap:anywhere;font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--page);border:1px solid var(--border);border-radius:6px;padding:10px;margin:8px 0 0;max-height:440px;overflow:auto}
.copies,.plain,.names{margin:0 0 6px;padding-left:20px;font-size:13.5px}
.copies{list-style:none;padding-left:0}
.copies li,.plain li,.names li{margin:3px 0}
.copies .ic{margin-right:4px}
.names{columns:2 260px;column-gap:24px}
.mainline{font-size:15px;margin:0 0 6px}
.mainline .ic{vertical-align:-3px}
.trow{display:grid;grid-template-columns:96px minmax(0,1fr) 118px;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--grid)}
.tname span{font-size:11.5px}
.tnow{font-size:13px;display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.tnow span{flex-basis:100%;font-size:11.5px;color:var(--ink2)}
.spark{display:block;width:100%;max-width:400px;height:auto}
.spark .ln{fill:none;stroke:var(--spark);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.spark .dot{fill:var(--spark)}
.spark .target{stroke:var(--ink2);stroke-width:1.5;stroke-dasharray:6 4}
.spark .base{stroke:var(--axis);stroke-width:1}
.spark .reflabel{fill:var(--ink2);font:10px system-ui,-apple-system,sans-serif}
.spark .now{stroke:var(--surface);stroke-width:2}
.spark .hit{fill:transparent}
.spark .hit:hover{fill:var(--chip);fill-opacity:.5}
@media (max-width:520px){.trow{grid-template-columns:72px minmax(0,1fr)}.tnow{grid-column:1/-1}}
@media (max-width:520px){.grid th,.grid td{padding:4px 3px;font-size:12px}.grid td{min-width:0}.grid .vcol{min-width:5.5em}.cells .vcol{min-width:8em}.coltarget,.vframes{font-size:10px}}
.labblock{margin:0 0 14px}
.labblock h3{margin-bottom:6px}
.labt td,.labt th{white-space:nowrap}
.labt .lnote{white-space:normal;text-align:left;min-width:12em}
#unseen ul{margin:0 0 6px;padding-left:20px}
#unseen li{margin:3px 0}
#unseen li .ic{margin-right:5px}
footer{margin-top:34px;padding-top:12px;border-top:1px solid var(--grid);font-size:12.5px;color:var(--ink2)}
footer p{max-width:90ch}
`;

// The static report stays usable without script. Filter only rows in the
// report, deduplicating episodes that triggered more than one check.
function installVisualFilters() {
  const filters = document.getElementById('visual-filters');
  if (!filters) return;
  const device = document.getElementById('visual-device'), load = document.getElementById('visual-load');
  const scopes = [...document.querySelectorAll('.visual-scope')].map(scope => {
    const label = scope.querySelector('summary span');
    return { scope, label, original: label.textContent };
  });
  function apply() {
    const filtered = device.value || load.value;
    for (const { scope, label, original } of scopes) {
      const listed = new Set(), alerts = new Set();
      for (const category of scope.querySelectorAll('.visual-category')) {
        let total = 0;
        for (const group of category.querySelectorAll('.visual-group')) {
          let count = 0;
          for (const row of group.querySelectorAll('li')) {
            const { id, dev, cpu } = row.dataset;
            row.hidden = (device.value && dev !== device.value) || (load.value && cpu !== load.value);
            if (row.hidden) continue;
            listed.add(id);
            if (group.hasAttribute('data-alert')) alerts.add(id);
            count++;
          }
          group.hidden = count === 0;
          group.querySelector('summary span').textContent = count.toLocaleString('en-US') + (count === 1 ? ' episode' : ' episodes');
          total += count;
        }
        category.hidden = total === 0;
      }
      const totals = scope.querySelector('.visual-totals');
      if (totals) totals.hidden = Boolean(filtered);
      label.textContent = filtered ? listed.size.toLocaleString('en-US') +
        (listed.size === 1 ? ' matching episode' : ' matching episodes') + ' · ' +
        alerts.size.toLocaleString('en-US') + ' with detector alerts' : original;
    }
  }
  filters.addEventListener('change', apply);
  filters.hidden = false;
  if (device.value || load.value) apply();
}

const SCRIPT = `(${installVisualFilters})();
(function(){
function say(b,m){var s=b.parentNode.querySelector('.copy-status');if(!s)return;s.textContent=m;clearTimeout(b._t);b._t=setTimeout(function(){s.textContent='';},5000);}
function pick(pre){var d=pre.closest('details');if(d)d.open=true;var r=document.createRange();r.selectNodeContents(pre);var sel=window.getSelection();sel.removeAllRanges();sel.addRange(r);}
function fallback(b,pre){pick(pre);var ok=false;try{ok=document.execCommand('copy');}catch(e){ok=false;}say(b,ok?'Copied.':'Selected: copy it with \\u2318C, Ctrl+C or the menu.');}
document.addEventListener('click',function(e){var b=e.target&&e.target.closest?e.target.closest('button[data-copy]'):null;if(!b)return;var pre=document.getElementById(b.getAttribute('data-copy'));if(!pre)return;var text=pre.textContent;
if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(function(){say(b,'Copied.');},function(){fallback(b,pre);});}else{fallback(b,pre);}});
})();`;

// "The store stops at 17:48: what came later is not judged yet." when the store does not hold the whole day (run.mjs
// telemetryWords: complete false); null otherwise (review F2).
function storeStopsWords(summary) {
  const t = summary?.telemetry;
  if (!t || t.complete !== false || typeof t.through !== 'string' || t.through.length < 16) return null;
  const at = t.through.slice(0, 10) === summary.date ? t.through.slice(11, 16) : `${shortDate(t.through.slice(0, 10))} ${t.through.slice(11, 16)}`;
  return `The store stops at ${at}: what came later is not judged yet.`;
}

const section = (id, title, body) => `<section data-ss-id="${id}" id="${id}" aria-labelledby="h-${id}">\n<h2 id="h-${id}">${esc(title)}</h2>\n${body}\n</section>`;


// One line for other pages to quote (DESIGN-v2 §6): the first device (the M5) with its target, every other device
// scored from his use today, the fixes waiting for his look, and main's failing checks:
// "M5 2.6 (target 0) · iPad 5.5 · Pixel 10 42.8 · Pixel 9 5.3 · 5 fixes wait for your look · main 84 failing".
export function headline(summary) {
  const devs = Object.entries(summary?.devices ?? {});
  const parts = [];
  const [k0, d0] = devs[0] ?? [];
  if (d0) {
    const r = Number.isFinite(d0.per1k) ? `${fmtRate(d0.per1k)}${d0.source === 'lab' ? ' in the lab' : ''}` : 'no data';
    parts.push(`${d0.short ?? k0} ${r} (target ${d0.target?.greenPer1k ?? '–'})`);
  } else parts.push('no devices scored');
  for (const [k, d] of devs.slice(1)) if (d.source === 'live' && Number.isFinite(d.per1k)) parts.push(`${d.short ?? k} ${fmtRate(d.per1k)}`);
  if (Array.isArray(summary?.recheck)) {
    const w = recheckCounts(summary.recheck).waiting;
    if (w > 0) parts.push(`${fmtInt(w)} ${w === 1 ? 'fix waits' : 'fixes wait'} for your look`);
  }
  if (Number.isFinite(summary?.main?.failing)) {
    const fresh = summary.main.ratchet?.freshCount;
    parts.push(`main ${fmtInt(summary.main.failing)} failing${Number.isFinite(fresh) ? `, ${fmtInt(fresh)} new` : ''}`);
  }
  const failed = [...new Set(failedSteps(summary).map((f) => f.step))];
  if (failed.length) parts.push(`the ${listWords(failed)} ${failed.length > 1 ? 'steps' : 'step'} failed`);
  return maskText(parts.join(' · ').replace(/\s+/g, ' ').trim());
}

export function renderPage({ summary: rawSummary, history: rawHistory = null, config = {}, recentReports = [], recentIncomplete = false }) {
  const summary = maskRefused(rawSummary, config);
  const history = rawHistory ? maskRefused(rawHistory, config) : rawHistory;
  const devs = deviceOrder(summary, config);
  const pressure = devs.some(o => o.d?.live?.load)
    ? '<p class="lede">All counts include high CPU pressure. The browser reports system pressure, which can include this page. Timer delays and long tasks alone cannot tell us what caused them. When a rise depends on episodes under serious or critical pressure, repeat the same view at nominal or fair pressure before judging a regression.</p>'
    : '';
  const failed = failedSteps(summary);
  const alert = failed.length
    ? `<p class="alert">${icon('red', 14)} <b>Not every step finished:</b> ${esc(failed.map((f) => `${f.step} failed (${f.error || 'no reason given'})`).join('; '))}. What ${failed.length > 1 ? 'those steps make is' : 'that step makes is'} missing below.</p>`
    : '';
  const app = primaryPage(config);
  const made = when(summary.generatedAt, summary, config);
  const dayRange = config.day ? `your day: ${String(config.day.startHour).padStart(2, '0')}:00 ${shortDate(summary.date)} to ${String(config.day.startHour).padStart(2, '0')}:00 ${shortDate(addDays(summary.date, 1))}, Pacific` : null;
  const sub = [
    dayRange,
    Number.isFinite(summary.episodes) ? plural(summary.episodes, 'episode') : null,
    summary.builds?.live?.length ? `live ${summary.builds.live.length > 1 ? 'builds' : 'build'} ${summary.builds.live.slice(0, 4).join(', ')}` : null,
    summary.main?.head?.short ? `main ${summary.main.head.short}` : null,
    summary.builds?.tested ? `lab build ${summary.builds.tested}` : null,
    made ? `made ${made}` : null,
  ].filter(Boolean);
  const stops = storeStopsWords(summary);
  const keep = (history?.days ?? []).filter((d) => d.date > addDays(summary.date, -DAYS) && d.date <= summary.date);
  const data = JSON.stringify({ summary, history: { days: keep } })
    .replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const targets = devs.map((o) => `${esc(o.label)}: ${esc(targetWords(o.target))}, red above ${esc(o.target.redPer1k)}${o.target.why ? ` (${esc(o.target.why)})` : ''}`).join('; ');
  // every page scored, each with its own two copies (the headline page first)
  const linksOf = (p) => [p.pageUrl ? `<a href="${esc(p.pageUrl)}" target="_blank" rel="noopener">the page</a>` : null,
    p.spaceUrl ? `<a href="${esc(p.spaceUrl)}" target="_blank" rel="noopener">its space</a>` : null].filter(Boolean).join(', ');
  const madeFrom = pagesOf(config).map((p) => `${esc(p.name ?? 'the page')}${linksOf(p) ? ` (${linksOf(p)})` : ''}`);
  const title = `${TITLE} · ${longDate(summary.date)}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header data-ss-id="top">
<h1>${esc(TITLE)} <span class="sub">· ${esc(longDate(summary.date))}</span></h1>
<div class="sub">${esc(sub.join(' · '))}</div>
${stops ? `<p class="sub store-stops">${icon('amber', 12)} ${esc(stops)}</p>\n` : ''}<p class="headline">${esc(headline(summary))}</p>
${alert}</header>
${section('devices', 'Devices', `${pressure}<div class="tiles">${devs.map((o) => tile(o, summary, history, config)).join('\n')}</div>`)}
${visualAlertsSection(summary, config)}
${section('play4x', 'Play at 4x', play4xSection(summary, config))}
${section('recheck', 'Waiting for your look', recheckSection(summary, config))}
${section('noticed', 'What you noticed', notesSection(summary, config))}
${summary.verdicts ? section('verdicts', 'How the meters matched your notes', coverageSection(summary, config) + verdictTable(summary.verdicts)) : ''}
${section('fixes', 'Fix queue', recentSection(recentReports, summary, config, recentIncomplete) + fixSection(summary, config))}
${section('builds', 'Builds and copies', buildsSection(summary, config))}
${section('main', "Main's health", mainSection(summary, config))}
${section('cells', 'Cells', cellsSection(summary, config))}
${section('views', 'Views × devices', gridSection(summary, config))}
${section('lab', 'Lab', labSection(summary, config))}
${section('trend', 'Trend', trendSection(summary, history, config))}
${section('unseen', 'What it could not see today', unseenSection(summary, config))}
<footer data-ss-id="about">
<p><b>How to read it.</b> Each device is scored on the frames you were there for: an episode counts if you interacted with the page or if it ended less than a minute after one where you did. Play alone does not extend that minute. Unfocused windows count only when framed or closing. Older builds may lack focus data. Sharpness uses the worst reported grade per episode with frames during use. The time left running is shown separately. A device is green when those skips per 1000 frames are at or under its target and no note of yours that day says it jerked; red when it is over its red line, or when a note of yours says it jerked and the instruments missed it; amber otherwise; no data when neither your use nor the lab saw it. The desktop and the iPad count a skip at the page's hand-over of a frame, the Pixels as the browser says it was shown on screen: read each device against its own target. A build is not on main when main does not hold its commit, and stale when it is more than ${esc(summary.builds?.staleHours ?? 2)} hours behind ${esc(staleAgainst(summary))}. Skips the page marks as not shown to you, hidden tabs and other artifacts are set aside and listed above, never dropped.</p>
<p>Targets: ${targets}.</p>
<p>Made from the telemetry of ${madeFrom.length > 1 ? `${listWords(madeFrom)}, and from` : `${madeFrom[0] ?? esc(app.name ?? 'the page')} and`} your voice notes, which are the ground truth${made ? `, at ${esc(made)}` : ''}.</p>
</footer>
</main>
<script type="application/json" id="jerk-data">${data}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
