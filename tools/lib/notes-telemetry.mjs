// notes-telemetry.mjs (lib) — his spoken notes for this page, and the telemetry episodes around each one.
//
// His word of Fri 11 Dec 2026: "the voice notes will now be prefixed with 'requests for Orbiflow', the voice notes
// need to be linked with telemetry." A note has a time, and the page had told the collector what it was showing
// at that time: the device, the build, the surface, the print, the chart, the zoom, the skips and pops it counted,
// and the address that reopens the view. This module finds a note's episodes and writes them out beside it.
//
// Pure functions, no network and no file: the command is tools/notes-telemetry.mjs, the tests are
// test/notes-telemetry.test.js. Nothing here prints what the collector knows of a visitor (address, place, ids).

import { episodeLoad, loadGroup, slimLoad } from '../jerk-daily/lib/load-context.mjs';
import { compositorWords, screensOwn } from '../../collector/src/load-context.js';
import { tailSkipsOf } from '../jerk-daily/lib/hidden-tail.mjs';
import { readTcTabs, describeTcTabs } from '../jerk-daily/lib/tc-tabs.mjs';
import { describeFringe } from '../jerk-daily/lib/fringe.mjs';
import { describeBands } from '../jerk-daily/lib/bands.mjs';
import { dragEvidence, dragSubmission } from '../jerk-daily/lib/drag.mjs';
import { wheelEvidence, wheelLabel, describeWheel } from '../jerk-daily/lib/wheel.mjs';
import { describeClock, frameClockOf, lateStarts } from '../jerk-daily/lib/frame-clock.mjs';
import { generatorReading } from '../jerk-daily/lib/generator-marks.mjs';
import { describeTc, slimJetMotion } from '../jerk-daily/lib/jet-motion.mjs';

export const DEFAULT_API = 'https://fn-telemetry.mathornament.workers.dev';
export const DEFAULT_TZ = 'America/Los_Angeles';   // his notes are stamped in Pacific time
export const DEFAULT_PAD_SEC = 240;                // four minutes each side of a note
export const LIVE_PAGE = 'https://yaroslavvb.github.io/orbiflow/';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALT = /\[([^[\]|]*(?:\|[^[\]|]*)+)\]/g;

/**
 * The readings of one clip. The reader of his notes writes [a|b|c] where its recognisers differ, and ∅ where one
 * heard nothing. Reading i takes the i-th alternative everywhere (the last one where there are fewer).
 */
export function readings(text) {
  const s = String(text || '');
  let most = 1;
  for (const m of s.matchAll(ALT)) most = Math.max(most, m[1].split('|').length);
  const out = [];
  for (let i = 0; i < most; i++) {
    const r = s.replace(ALT, (_, body) => {
      const parts = body.split('|');
      const p = parts[Math.min(i, parts.length - 1)];
      return p.trim() === '∅' ? '' : p;
    }).replace(/\s+/g, ' ').trim();
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

// What he calls the page, as speech recognition writes it. "Orbiflow" comes out as OrbiFlow, Orbi flow, Zorbi Flow,
// and also as OrbiFold and Orbifold, which is a word he uses for other things too. Until Fri 11 Dec 2026 the page
// was Fenchel–Nielsen, whose first word comes out a dozen ways (Fenchil, Finchel, Penchell, Provincial, Financial)
// and whose second is steadier (Nielsen, Nilsen, Nilsson, Neilson; Nelson, which is also a man's name).
//
// His word of Sat 12 Dec 2026: "I've been using syntax feedback. 'feedback for fenchel nielsen' or 'feedback for
// orbiflow'. The automatic speech recognition got feedback right, but the other ones didn't quite get it right. The
// feedback is sufficient." Measured that day over his 881 clips of 20 Nov to 12 Dec: "feedback" opens 460 of the 542
// notes the making-of counted for the page, and it opens no clip of another page but those that name another
// project after it ("Feedback for gyroscope"). "Request for gyroscope" is how he asks his assistant for anything, so
// "request" alone is not the page's: it counts beside the page's name. Where the recognisers lost "feedback" too, one
// of them usually heard it ([Feedback|Field|Finn] for …), or the name survives ("Provincial Nielsen. I'm looking …"),
// or it was heard as "in the back for" (Fri 11 Dec 22:59, "In the back for orbital on the FF surface").
const HEAD_WORDS = 16;
const NAME_FIRST_WORDS = 6;
const CUE = /\b(?:requests?|feedback|feed\s+back)\b/i;
const NAME_SURE = /\b(?:z?orb[iy]?[\s-]*flow|orbit[\s-]*flow|or\s+be\s+flow)\b/i;
const NAME_NIELSEN = /\b(?:n[ie]{1,2}l+s+[eo]n|nelson)\b/i;
const NAME_NIELSEN_STRICT = /\bn(?:i|ie|ei)l+s+[eo]n\b/i;   // not Nelson
const NAME_FOLD = /\borb[iy]?[\s-]*fold\b/i;
// The words he may say before "feedback" ("Okay, here's some feedback", "Another feedback", "UI feedback for …").
const FILLER = new Set(('okay ok alright all right oh so um uh yeah yes and also another one more some here\'s here is '
  + 'this is it\'s my your our ui user interface a an the in good right well hey hmm now then actually quick small little '
  + 'big bigger major minor new design visual performance').split(' '));
const CUE_OPENING = /^(?:feed[\s-]*(?:the\s+)?back|feedback|feeding\s+back|in\s+the\s+back(?=[\s,.:;-]+(?:for|to|on)\b))(?![a-z])[\s,.:;!-]*/i;
// What follows the cue, when it names another of his projects: that project's note, not the page's.
const OTHER_PROJECT = /^(?:(?:for|to|on|of|from|a|about)\s+)?(?:the\s+)?(?:gyroscope|gyro|grs|generoscope|spacesheep|space\s*sheep|spaceship|sheep\s*it|esperanto|ai\s*foundry|sym\s*hub)(?![a-z])/i;

/** The words after "feedback" when it opens the reading (after nothing but filler words), or null. */
export function openingCue(reading) {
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

/**
 * Does a clip open as a note for this page? He opens one with "feedback": "Feedback for Orbiflow" (and on Fri 11 Dec
 * "requests for Orbiflow"), until that day "Feedback for Fenchel–Nielsen", in a dozen ways ("Oh, feedback on
 * Orbiflow", "Another feedback", "UI feedback for …"). So a clip counts when, in any reading:
 *   - "feedback" opens it (after nothing but words like "okay", "another", "here's some"), unless another project of
 *     his is named right after it ("Feedback for gyroscope"; then only if the page is named in it too);
 *   - or its first sixteen words name Orbiflow;
 *   - or its first six name a Nielsen, the second word of the old name, which outlives the garbling of the first;
 *   - or "request" or "feedback" stands in its first sixteen words beside a name that could be the page's (an
 *     orbifold, a Nielsen).
 * A clip that only mentions an orbifold is not one. It errs toward taking a clip: read what it takes before you act on
 * it or copy it anywhere; a note addressed to another project by name is that project's unless it is plainly the
 * page's (the stamps of clips that speak of the page further in are printed by the command, to be read).
 */
export function isForPage(text) {
  return readings(text).some((r) => {
    const s = r.replace(/^(?:\[[^\]|]*\]\s*)+/, '');
    const words = s.split(/\s+/);
    const head = words.slice(0, HEAD_WORDS).join(' ');
    if (NAME_SURE.test(head)) return true;
    const after = openingCue(s);
    if (after !== null) return !OTHER_PROJECT.test(after) || NAME_NIELSEN.test(head) || NAME_FOLD.test(head);
    if (NAME_NIELSEN_STRICT.test(words.slice(0, NAME_FIRST_WORDS).join(' '))) return true;
    return CUE.test(head) && (NAME_NIELSEN.test(head) || NAME_FOLD.test(head));
  });
}

// (`waves` since Wed 30 Dec 2026, a print of the page, and `differential equations`, which are what it shows. The names of its equations are left out: such words are in what he says on any day)
const WORDS_OF_THE_PAGE = /\b(?:z?orb[iy]?[\s-]*(?:flow|fold)s?|fenchel|n[ie]{1,2}l+s+[eo]n|voronoi|jets?|poincar[eé]|half[\s-]plane|kagome|geodesics?|ripples?|waves|differential\s+equations?|unfold(?:ing)?|zip(?:\s+it\s+up)?|pairs? of pants|commas?(?:\s+visuali[sz]ation)?|generators?|time (?:plus|\+|and) colou?r|pebbles?|clocks?|swirls?|scrolls?|chain(?:[\s-]*mail)?|weave|riemann(?:\s+sphere)?|projective(?:\s+(?:dis[ck]|plane|view))?|peirce|klein|conformal\s+ring|globe|sphere|lambert|hyperbolic|star (?:\d|one|two|three|four|five|six|seven|eight|infinity|x|dot))(?![a-z])/i;

/**
 * Does a clip speak of the page at all, anywhere in it? He does not always open a note with its name. The command
 * names the stamps of such clips that it did not take, and prints none of their words, so that they can be read
 * with the reader and judged.
 */
export function mentionsPage(text) {
  return readings(text).some((r) => WORDS_OF_THE_PAGE.test(r));
}

/** Is the clip addressed to another project of his by name ("Request for gyroscope", "Question for gyroscope", "Feedback
 * for spacesheep")? His "Question for Gyroscope: how does a Conway zip proof match up with this funnel?" (Mon 14 Dec
 * 2026, 17:45) asked his assistant, not the page, and was listed to be read by hand. */
export function forAnotherProject(text) {
  return readings(text).some((r) => {
    const s = r.replace(/^(?:\[[^\]|]*\]\s*)+/, '');
    const after = openingCue(s);
    if (after !== null) return OTHER_PROJECT.test(after);
    const m = /^(?:[\s,.:;!-]*[a-z']+[\s,.:;!-]+){0,3}?(?:requests?|questions?)\b[\s,.:;!-]*/i.exec(s);
    return Boolean(m && OTHER_PROJECT.test(s.slice(m[0].length)));
  });
}

export const FOLLOW_SEC = 300;
export const BACK_LINK_SEC = 180;
const BACK_REF_CUE = /\b(?:scratch\s+that|correction|actually|that\s+was|i\s+meant|meant(?:\s+to\s+say)?|referring\s+to|previous(?:\s+one|\s+note)?|just\s+before)\b/i;
const atSec = (n) => Date.UTC(n.y, n.mo - 1, n.d, n.h, n.mi, n.s ?? 0) / 1000;

/** Does a clip contain a correction or backward-reference cue ("scratch that", "that was", "actually", ...)? */
export function hasBackRefCue(text) {
  return readings(text).some((r) => BACK_REF_CUE.test(r));
}

/**
 * The clips that do not open as a note for the page but may belong to one: those that speak of the page further in,
 * those spoken within five minutes after a note for it ("And two to X and it's quite blurry right now"), and those
 * spoken within three minutes immediately before a page note carrying a correction/reference cue ("Oh, scratch that.
 * That was projective disk. This is feedback for Orbiflow"), unless addressed to another project. Give it the parsed
 * clips in time order; it returns their sorted indices.
 */
export function toRead(parsed, { followSec = FOLLOW_SEC, backSec = BACK_LINK_SEC } = {}) {
  const picked = new Set();
  const isPage = parsed.map((n) => isForPage(n.text));
  let lastNote = -Infinity;
  parsed.forEach((n, i) => {
    const t = atSec(n);
    if (isPage[i]) { lastNote = t; return; }
    if (forAnotherProject(n.text)) return;
    if (mentionsPage(n.text) || (t - lastNote >= 0 && t - lastNote <= followSec)) picked.add(i);
  });
  for (let i = 0; i < parsed.length; i++) {
    if (!isPage[i] || !hasBackRefCue(parsed[i].text)) continue;
    const ti = atSec(parsed[i]);
    for (let j = i - 1; j >= 0; j--) {
      const dt = ti - atSec(parsed[j]);
      if (dt < 0 || dt > backSec) break;
      if (isPage[j]) break;
      if (forAnotherProject(parsed[j].text)) continue;
      picked.add(j);
    }
  }
  return [...picked].sort((a, b) => a - b);
}

/**
 * The reader's output as notes. It takes the reader's JSON lines ({ ts: "2026-12-11T15:32:15", text }), its rows
 * for one day ("15:32 text", with `date` given as YYYY-MM-DD) and its rows for several ("Fri 11 Dec 15:32 text").
 * A note: { y, mo, d, h, mi, s (null where the stamp has no seconds), text, clipped }.
 */
export function parseNotes(input, { date = null, year = null, now = Date.now() } = {}) {
  const notes = [];
  let ymd = null;
  if (date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) throw new Error(`--date wants YYYY-MM-DD, not ${date}`);
    ymd = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const push = (y, mo, d, h, mi, s, text) => {
    const clipped = /…\[\+\d+\]\s*$/.test(text);
    notes.push({ y, mo, d, h, mi, s, text: text.replace(/…\[\+\d+\]\s*$/, '…').trim(), clipped });
  };
  for (const raw of String(input || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('{')) {
      let o = null;
      try { o = JSON.parse(line); } catch { continue; }
      const m = o && typeof o.ts === 'string' && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(o.ts);
      if (!m || typeof o.text !== 'string') continue;
      push(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5]), m[6] === undefined ? null : Number(m[6]), o.text);
      continue;
    }
    let m = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(\d{1,2})\s+([A-Z][a-z]{2})\s+(\d{1,2}):(\d{2})\s+(.*)$/.exec(line);
    if (m && MONTHS.includes(m[2])) {
      const mo = MONTHS.indexOf(m[2]) + 1, d = Number(m[1]);
      let y = year || new Date(now).getUTCFullYear();
      // (a row has no year: a day that would lie more than two days ahead belongs to the year before)
      if (!year && Date.UTC(y, mo - 1, d) > now + 2 * 86400e3) y -= 1;
      push(y, mo, d, Number(m[3]), Number(m[4]), null, m[5]);
      continue;
    }
    m = /^(\d{1,2}):(\d{2})\s+(.*)$/.exec(line);
    if (m) {
      if (!ymd) throw new Error('rows of one day ("HH:MM text") need --date YYYY-MM-DD');
      push(ymd[0], ymd[1], ymd[2], Number(m[1]), Number(m[2]), null, m[3]);
    }
  }
  return notes;
}

function partsIn(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), mo: Number(p.month), d: Number(p.day), h: Number(p.hour), mi: Number(p.minute), s: Number(p.second), weekday: p.weekday };
}

/** The instant (ms since the epoch) of a wall-clock time in a zone, daylight saving included. */
export function zonedToUtcMs(y, mo, d, h, mi, s = 0, tz = DEFAULT_TZ) {
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  const ahead = (t) => { const p = partsIn(t, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - t; };
  let t = wall - ahead(wall);
  t = wall - ahead(t);
  return t;
}

/** An instant as the wall clock of a zone shows it. */
export function zonedParts(ms, tz = DEFAULT_TZ) { return partsIn(ms, tz); }

const two = (n) => String(n).padStart(2, '0');
const clock = (ms, tz, secs = true) => { const p = partsIn(ms, tz); return `${two(p.h)}:${two(p.mi)}${secs ? ':' + two(p.s) : ''}`; };

/**
 * The stretch of time to ask the collector for: `padSec` each side of the note. A stamp without seconds stands for
 * its whole minute.
 */
export function windowOf(note, { padSec = DEFAULT_PAD_SEC, tz = DEFAULT_TZ } = {}) {
  const at = zonedToUtcMs(note.y, note.mo, note.d, note.h, note.mi, note.s === null ? 0 : note.s, tz);
  const span = note.s === null ? 60e3 : 0;
  return { at, mid: at + span / 2, from: at - padSec * 1e3, to: at + span + padSec * 1e3 };
}

/** Windows that touch are asked for together: one request for a run of notes, since the store limits its reads. */
export function clusters(windows) {
  const order = windows.map((w, i) => ({ ...w, i })).sort((a, b) => a.from - b.from);
  const out = [];
  for (const w of order) {
    const last = out[out.length - 1];
    if (last && w.from <= last.to) { last.to = Math.max(last.to, w.to); last.items.push(w.i); } else out.push({ from: w.from, to: w.to, items: [w.i] });
  }
  return out;
}

const GRADE = { sharp: 0, soft: 1, blurry: 2 };
// (what a page reports when nobody is at it: left open, asleep, loading, or come back to)
const UNATTENDED = new Set(['ambient', 'idle-sleep', 'load', 'tab-return', 'tab-return-reload', 'noop-click', '']);
const attended = (e) => !UNATTENDED.has(String(e.primaryAction || ''));
const SLEEP_SPAN_MS = 300_000;
const FRESH_WINDOW_MS = 15 * 60_000;
const AROUND_MAX_PAD_SEC = 3600;
const rawStartOf = (e) => (Number(e.episodeStartTs) > 0 ? Number(e.episodeStartTs) : Number(e.ts) - Number(e.durationMs || 0));

/** True when an episode's wall span vastly exceeds its active drawing time (e.g. mobile tab slept for 47m or 14h). */
export function isSleepSpanning(e) {
  const end = Number(e?.ts) || 0;
  const start = rawStartOf(e);
  const span = end - start;
  if (span <= SLEEP_SPAN_MS) return false;
  if (e?.ui?.idleSleep || e?.primaryAction === 'idle-sleep' || e?.reason === 'idle-sleep') return true;
  const frames = Number(e?.frames) || 0;
  if (frames <= 0) return true;
  const rate = Math.max(15, Number(e?.drawHz) || Number(e?.fps) || 60);
  const activeMs = (frames / rate) * 1000;
  return span > Math.max(SLEEP_SPAN_MS, activeMs * 3);
}

/** Effective start timestamp for window matching, clamping sleep-spanning idle gaps near `ts`. */
export function effectiveStartOf(e) {
  const end = Number(e?.ts) || 0;
  const rawStart = rawStartOf(e);
  if (!isSleepSpanning(e)) return rawStart;
  const frames = Number(e?.frames) || 0;
  const rate = Math.max(15, Number(e?.drawHz) || Number(e?.fps) || 60);
  const activeMs = frames > 0 ? Math.ceil((frames / rate) * 1000) : 0;
  const clampedSpan = Math.max(activeMs + 60_000, 120_000);
  return Math.max(rawStart, end - clampedSpan);
}

const deviceHaystack = (label, ep = null) => [
  label,
  ep?.gpu,
  ep?.vp,
  ep?.ui?.cssPx,
].filter(Boolean).join(' ');

/**
 * The devices a note's words name, in any reading the recogniser gave: each { kind, name, is(label, ep?) }, where
 * `is` says whether a device label (and optional episode/group metadata such as `gpu` and `vp`) is that device.
 * Distinguishes M4 iPad (`1376`/`1032`) and M1 iPad (`1366`/`1024`) while generic `ipad` matches both, and falls back
 * to GPU (`Mali-G715` for Pixel 9, `PowerVR` for Pixel 10) when a Spacesheep iframe strips `ch-ua-model`.
 */
export function devicesNamed(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const out = [];
  const add = (kind, name, matcher) => {
    if (!out.some((d) => d.kind === kind)) {
      const fn = typeof matcher === 'function' ? matcher : (hay) => matcher.test(hay);
      out.push({ kind, name, is: (label, ep = null) => fn(deviceHaystack(label, ep)) });
    }
  };
  const namesIpad = / (i ?pad|pencil|tablet) /.test(t);
  // A mouse or trackpad can be attached to the device he named.
  const namesMac = / (laptop|macbook|mac|m5|desktop) /.test(t);
  if (/ (?:i ?pad(?: pro)? m ?4|m ?4 i ?pad|m ?4 tablet) /.test(t) || (namesIpad && / m ?4 /.test(t)) || (!namesMac && / m ?4 /.test(t))) {
    add('ipad-m4', 'the M4 iPad', (hay) => /ipad/i.test(hay) && (/\bm ?4\b/i.test(hay) || /(?:^|\D)(?:1376|1032)(?:\D|$)/.test(hay)));
  }
  if (/ (?:i ?pad(?: pro)? m ?1|m ?1 i ?pad|m ?1 tablet) /.test(t) || (namesIpad && / m ?1 /.test(t)) || (!namesMac && / m ?1 /.test(t))) {
    add('ipad-m1', 'the M1 iPad', (hay) => /ipad/i.test(hay) && (/\bm ?1\b/i.test(hay) || /(?:^|\D)(?:1366|1024)(?:\D|$)/.test(hay)));
  }
  if (!out.some((d) => d.kind.startsWith('ipad')) && namesIpad) add('ipad', 'the iPad', /ipad/i);
  if (/ pixel (10|ten) /.test(t)) add('pixel-10', 'the Pixel 10', /pixel 10|powervr/i);
  if (/ pixel (9|nine) /.test(t)) add('pixel-9', 'the Pixel 9', /pixel 9|mali-g715/i);
  if (!out.some((d) => d.kind.startsWith('pixel')) && / (pixel|phone|android) /.test(t)) add('phone', 'the phone', /pixel|android|iphone|mali-g715|powervr/i);
  if (namesMac || (!out.length && / (track ?pad|mouse) /.test(t))) {
    add('laptop', 'the laptop', /macos|macbook|\bmac\b|\bm5\b/i);
  }
  return out;
}

const optMetric = (e, k) => {
  const v = e?.[k] !== undefined ? e[k] : e?.diagnostics?.[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
};

/**
 * The episodes of a window, as the note needs them: grouped by device, build, host and view, with what the page
 * counted there; and the one that ended nearest the moment he spoke. `named` (devicesNamed of the note's words)
 * puts the views of a device he named first, and takes the nearest episode from them when there is one.
 */
export function summarize(episodes, win, { named = [] } = {}) {
  const inWin = (episodes || []).filter((e) => Number(e.ts) >= win.from && effectiveStartOf(e) <= win.to);
  const groups = new Map();
  for (const e of inWin) {
    const devLabel = e.deviceLabel || e.deviceName || '?';
    const vpStr = String(e.vp || e.ui?.cssPx || '');
    const gpuStr = String(e.gpu || '');
    const devTag = /ipad/i.test(devLabel)
      ? (/(?:^|\D)(?:1376|1032)(?:\D|$)/.test(vpStr) ? 'ipad-m4' : /(?:^|\D)(?:1366|1024)(?:\D|$)/.test(vpStr) ? 'ipad-m1' : '')
      : (/powervr/i.test(gpuStr) ? 'pixel-10' : /mali-g715/i.test(gpuStr) ? 'pixel-9' : '');
    const key = [devLabel, devTag, e.buildId || 'untagged', e.host || '?', e.origin || '', e.page || '', e.sig || '?', e.print || '?', e.chart || '?'].join('\u0001');
    let g = groups.get(key);
    if (!g) {
      g = {
        device: devLabel, gpu: e.gpu || '', vp: vpStr, buildId: e.buildId || 'untagged', host: e.host || '?', origin: e.origin || '', page: e.page || '',
        sig: e.sig || '?', print: e.print || '?', chart: e.chart || '?',
        // (a group is of one build, and a build counts pops by one rule)
        episodes: 0, skips: 0, pops: 0, popRule: e.popRule, frames: 0, ghostMax: 0, grade: 'sharp',
        fpsMin: Infinity, min1sFps: Infinity, hz: 0, pacerDiv: 0,
        intervalP95Max: 0, intervalWorstMax: 0, workMax: 0, hoMax: 0, gpuQueueMax: 0,
        slowFrames: 0, onsetSkips: 0, webkitBegunLate: 0, maxStallMs: 0,
        anomalyCount: 0, anomalyKinds: [],
        actions: [], zoomMin: Infinity, zoomMax: -Infinity, canvas: [],
        first: Infinity, last: -Infinity, attended: false, fresh: false, gap: Infinity,
      };
      groups.set(key, g);
    }
    if (!g.gpu && e.gpu) g.gpu = e.gpu;
    if (!g.vp && vpStr) g.vp = vpStr;
    g.episodes += 1;
    g.skips += Number(e.skips) || 0;
    g.pops += Number(e.pops) || 0;
    g.frames += Number(e.frames) || 0;
    g.ghostMax = Math.max(g.ghostMax, Number(e.ghostMax) || 0);
    const gr = e.fidWorstGrade || e.fidGrade || 'sharp';
    if ((GRADE[gr] || 0) > (GRADE[g.grade] || 0)) g.grade = gr;
    if (Number(e.frames) > 0 && Number(e.fps) > 0) g.fpsMin = Math.min(g.fpsMin, Number(e.fps));
    const m1 = optMetric(e, 'min1sFps');
    if (m1 !== null && (Number(e.frames) > 0 || m1 > 0)) g.min1sFps = Math.min(g.min1sFps, m1);
    if (Number(e.hz) > g.hz) g.hz = Number(e.hz);
    if (Number(e.pacerDiv) > g.pacerDiv) g.pacerDiv = Number(e.pacerDiv);
    if (Number(e.intervalP95Ms) > g.intervalP95Max) g.intervalP95Max = Number(e.intervalP95Ms);
    if (Number(e.intervalWorstMs) > g.intervalWorstMax) g.intervalWorstMax = Number(e.intervalWorstMs);
    if (Number(e.frameWorkMaxMs) > g.workMax) g.workMax = Number(e.frameWorkMaxMs);
    if (Number(e.handoverMaxMs) > g.hoMax) g.hoMax = Number(e.handoverMaxMs);
    const gq = Number(e.gpuMetrics?.gpuQueueMsMax ?? e.diagnostics?.gpuMetrics?.gpuQueueMsMax ?? 0);
    if (gq > g.gpuQueueMax) g.gpuQueueMax = gq;
    g.slowFrames += Number(e.slowFrames) || 0;
    g.onsetSkips += optMetric(e, 'onsetSkips') || 0;
    g.webkitBegunLate += optMetric(e, 'webkitBegunLate') || 0;
    const stall = optMetric(e, 'maxStallMs') || 0;
    if (stall > g.maxStallMs) g.maxStallMs = stall;
    g.anomalyCount += Number(e.anomalyCount) || (Array.isArray(e.anomalies) ? e.anomalies.length : 0);
    for (const an of Array.isArray(e.anomalies) ? e.anomalies : []) {
      const k = typeof an === 'string' ? an : an?.kind;
      if (k && !g.anomalyKinds.includes(k)) g.anomalyKinds.push(k);
    }
    if (e.primaryAction && !g.actions.includes(e.primaryAction)) g.actions.push(e.primaryAction);
    if (Number.isFinite(Number(e.zoom))) { g.zoomMin = Math.min(g.zoomMin, Number(e.zoom)); g.zoomMax = Math.max(g.zoomMax, Number(e.zoom)); }
    if (e.canvasPx && !g.canvas.includes(e.canvasPx)) g.canvas.push(e.canvasPx);
    g.first = Math.min(g.first, effectiveStartOf(e));
    g.last = Math.max(g.last, Number(e.ts));
    if (attended(e)) g.attended = true;
    if (!isSleepSpanning(e)) g.fresh = true;
    g.gap = Math.min(g.gap, Math.abs(Number(e.ts) - win.mid));
  }
  const isNamed = (label, ctx = null) => named.some((d) => d.is(label, ctx));
  for (const g of groups.values()) g.named = isNamed(g.device, g);
  // (the views a hand was on come first, active non-sleep-spanning before sleeping tabs, nearest at the head)
  const list = [...groups.values()].sort((a, b) => (b.named - a.named) || (b.attended - a.attended) || (b.fresh - a.fresh) || (a.gap - b.gap) || (b.episodes - a.episodes));
  // (the nearest: an episode that was drawing under a hand, preferring non-sleep-spanning episodes over stale wakeups)
  const drawing = inWin.filter((e) => Number(e.frames) > 0);
  const handsOn = drawing.filter(attended);
  const ofNamed = (list2) => { const some = list2.filter((e) => isNamed(e.deviceLabel || e.deviceName, e)); return some.length ? some : list2; };
  const pickPool = (list2) => {
    const namedList = ofNamed(list2);
    const fresh = namedList.filter((e) => !isSleepSpanning(e));
    return fresh.length ? fresh : namedList;
  };
  const pool = pickPool(handsOn.length ? handsOn : drawing.length ? drawing : inWin);
  let nearest = null;
  for (const e of pool) if (!nearest || Math.abs(Number(e.ts) - win.mid) < Math.abs(Number(nearest.ts) - win.mid)) nearest = e;
  // (what his words named, and whether each such device reported in the window at all)
  const said = named.map((d) => ({ name: d.name, reported: list.some((g) => d.is(g.device, g)) }));
  return { count: inWin.length, groups: list, nearest, said };
}

const HOSTS = { spacesheep: 'on Spacesheep', 'github-pages': 'on GitHub Pages', localhost: 'on a local server' };
const num = (x) => (Math.round(x * 100) / 100).toString();
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// Pops are counted by a new rule since Thu 24 Dec 2026 (popRule, collector/README.md), and an old count says that it is one.
const manyPops = ({ pops, popRule }) => many(Number(pops) || 0, 'pop') + (pops > 0 && !popRule ? ' by the old count' : '');

function formatSlownessMetrics(m) {
  const parts = [];
  const hasFps = Number.isFinite(m.fpsMin) && m.fpsMin > 0;
  const hasMin1s = Number.isFinite(m.min1sFps);
  const hasHz = Number(m.hz) > 0;
  const hasDiv = Number(m.pacerDiv) > 0;
  if (hasFps || hasMin1s || hasHz) {
    let rate = hasFps ? `${num(m.fpsMin)} fps` : '';
    if (hasMin1s) rate = rate ? `${rate} (min1s ${num(m.min1sFps)})` : `min1s ${num(m.min1sFps)} fps`;
    if (hasHz) {
      const hzStr = `${Math.round(m.hz)}Hz${hasDiv && (m.pacerDiv > 1 || m.hz >= 100) ? `(d${Math.round(m.pacerDiv)})` : ''}`;
      rate = rate ? `${rate}@${hzStr}` : hzStr;
    }
    if (rate) parts.push(rate);
  }
  const i95 = Number(m.intervalP95Max) || 0;
  const iW = Number(m.intervalWorstMax) || 0;
  if (i95 > 0 || iW > 0) {
    if (i95 > 0 && iW > 0) parts.push(`i95=${num(i95)}/iWorst=${num(iW)}ms`);
    else if (iW > 0) parts.push(`iWorst=${num(iW)}ms`);
    else parts.push(`i95=${num(i95)}ms`);
  }
  if (Number(m.workMax) > 0) parts.push(`workMax=${num(m.workMax)}ms`);
  if (Number(m.hoMax) > 0) parts.push(`hoMax=${num(m.hoMax)}ms`);
  if (Number(m.gpuQueueMax) > 0) parts.push(`gpuQ=${num(m.gpuQueueMax)}ms`);
  if (Number(m.slowFrames) > 0) parts.push(`slowFrames=${Math.round(m.slowFrames)}`);
  if (Number(m.onsetSkips) > 0) parts.push(`onsetSkips=${Math.round(m.onsetSkips)}`);
  if (Number(m.webkitBegunLate) > 0) parts.push(`webkitLate=${Math.round(m.webkitBegunLate)}`);
  if (Number(m.maxStallMs) > 0) parts.push(`maxStall=${num(m.maxStallMs)}ms`);
  const anomCnt = Number(m.anomalyCount) || 0;
  const anomKinds = Array.isArray(m.anomalyKinds) ? m.anomalyKinds : [];
  if (anomCnt > 0 || anomKinds.length > 0) {
    parts.push(`anomalies=${anomCnt || anomKinds.length}${anomKinds.length ? `(${anomKinds.slice(0, 3).join(',')})` : ''}`);
  }
  return parts.length ? `, ${parts.join(', ')}` : '';
}

/** A line folded at spaces to `width` columns, its later lines led by `lead` (a word longer than that stays whole). */
export function fold(line, width = 116, lead = '  ') {
  if (!width || line.length <= width) return line;
  const out = [];
  let cur = '';
  for (const word of line.split(' ')) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && (out.length ? lead.length : 0) + next.length > width) { out.push((out.length ? lead : '') + cur); cur = word; } else cur = next;
  }
  out.push((out.length ? lead : '') + cur);
  return out.join('\n');
}

/**
 * The request that answers for a window, for the reader of the entry to repeat. Uses the collector's overlap-aware
 * `around`/`padSec` (which sets `window=all` so >7d notes work cleanly), falling back to `window=all` + padded
 * `bucketTo` for merged clusters wider than 2 hours. Appends `&_fresh=1` for windows within the last 15 minutes so
 * fresh complaints bypass edge cache.
 */
export function queryUrl(win, { api = DEFAULT_API, now = Date.now(), fresh } = {}) {
  const from = Math.round(win.from);
  const to = Math.round(win.to);
  const wantFresh = fresh !== undefined ? Boolean(fresh) : (to >= now - FRESH_WINDOW_MS);
  const freshSuffix = wantFresh ? '&_fresh=1' : '';
  const halfSpanSec = Math.max(1, Math.ceil((to - from) / 2000));
  if (halfSpanSec <= AROUND_MAX_PAD_SEC) {
    const mid = Math.round(Number.isFinite(Number(win.mid)) ? Number(win.mid) : (from + to) / 2);
    return `${api}/api/episodes?around=${mid}&padSec=${halfSpanSec}&compact=1&limit=200${freshSuffix}`;
  }
  return `${api}/api/episodes?window=all&bucketFrom=${from}&bucketTo=${to + 3600_000}&compact=1&limit=200${freshSuffix}`;
}

const hashParam = (name, h) => {
  const s = String(h || '').replace(/^#/, '');
  if (!s) return '';
  for (const part of s.split('&')) {
    const eq = part.indexOf('=');
    const k = eq >= 0 ? part.slice(0, eq) : part;
    if (k !== name) continue;
    const raw = eq >= 0 ? part.slice(eq + 1) : '';
    try { return decodeURIComponent(raw); } catch { return raw; }
  }
  return '';
};

const optPosNum = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Solver and play parameters recorded alongside an episode, or null when none are present. */
export function extractSolver(e) {
  if (!e || typeof e !== 'object') return null;
  const s = (e.solver && typeof e.solver === 'object') ? e.solver
    : (e.diagnostics?.solver && typeof e.diagnostics.solver === 'object' ? e.diagnostics.solver : null);
  const simRes = optPosNum(s?.simRes ?? e.simRes ?? e.gpuMetrics?.simRes ?? e.fidelity?.simRes ?? e.diagnostics?.gpuMetrics?.simRes);
  const dyeRes = optPosNum(s?.dyeRes ?? e.dyeRes ?? e.gpuMetrics?.dyeRes ?? e.fidelity?.dyeRes ?? e.diagnostics?.gpuMetrics?.dyeRes);
  const tier = optMetric(s, 'tier') ?? optMetric(e, 'tier');
  const pxPerTexel = optPosNum(s?.pxPerTexel ?? e.pxPerTexel ?? e.fidWorstPpt ?? e.fidPpt ?? e.fidelity?.worstPpt ?? e.fidelity?.ppt);
  const tc = String(s?.tc || hashParam('tc', e.urlHash || e.url) || hashParam('tc', e.startUrlHash) || '').slice(0, 64);
  const visc = optMetric(s, 'visc') ?? optMetric(e.ui, 'visc') ?? optMetric(e.diagnostics?.ui, 'visc');
  const rateStr = hashParam('rate', e.urlHash || e.url) || hashParam('rate', e.startUrlHash);
  const rateNum = rateStr !== '' ? Number(rateStr) : NaN;
  const rate = optMetric(s, 'rate') ?? (Number.isFinite(rateNum) ? rateNum : null) ?? optMetric(e.play, 'rate');
  if (simRes === null && dyeRes === null && tier === null && pxPerTexel === null && !tc && visc === null && rate === null) {
    return null;
  }
  return {
    ...(simRes !== null ? { simRes: Math.round(simRes) } : null),
    ...(dyeRes !== null ? { dyeRes: Math.round(dyeRes) } : null),
    ...(tier !== null ? { tier } : null),
    ...(pxPerTexel !== null ? { pxPerTexel: +pxPerTexel.toFixed(2) } : null),
    ...(tc ? { tc } : null),
    ...(visc !== null ? { visc: +visc.toFixed(3) } : null),
    ...(rate !== null ? { rate: +rate.toFixed(2) } : null),
  };
}

/** One-line summary of the solver settings captured on an episode. */
export function describeSolver(s) {
  if (!s || typeof s !== 'object') return '';
  const parts = [];
  if (Number.isFinite(s.simRes) && s.simRes > 0) parts.push(`simRes ${Math.round(s.simRes)}`);
  if (Number.isFinite(s.dyeRes) && s.dyeRes > 0) parts.push(`dyeRes ${Math.round(s.dyeRes)}`);
  if (Number.isFinite(s.tier)) parts.push(`tier ${s.tier}`);
  if (Number.isFinite(s.pxPerTexel) && s.pxPerTexel > 0) parts.push(`${num(s.pxPerTexel)} px/texel`);
  if (s.tc) parts.push(`tc ${s.tc}`);
  if (Number.isFinite(s.visc)) parts.push(`visc ${Number(s.visc.toFixed(3))}`);
  if (Number.isFinite(s.rate)) parts.push(`rate ${num(s.rate)}`);
  return parts.join(', ');
}

// The same narrow fields for live JSON, the written note and the daily archive.
export function noteEvidence(e) {
  const loadContext = slimLoad(e.diagnostics?.loadContext) ?? slimLoad(e.loadContext);
  const hidden = e.ui?.hidden ?? e.diagnostics?.ui?.hidden ?? e.hidden;
  const tail = e.tailSkips ?? tailSkipsOf(e, e.reason, hidden, e.durationMs ?? e.dur);
  const tailSkips = Number.isSafeInteger(tail) && tail > 0 ? Math.min(tail, e.skips) : 0;
  const tcTabs = readTcTabs(e.diagnostics?.tcTabs ?? e.tcTabs);
  const frameClock = frameClockOf(e);
  const jetMotion = slimJetMotion(e.diagnostics?.jetMotion ?? e.jetMotion);
  const solver = extractSolver(e);
  return { ...dragEvidence(e), ...wheelEvidence(e), ...(loadContext && { loadContext }), ...(tcTabs && { tcTabs }),
    ...(frameClock && { frameClock }),
    ...(jetMotion && { jetMotion }), ...(tailSkips > 0 && { tailSkips }),
    ...(solver && { solver }) };
}

/**
 * A note and its episodes as Markdown, in the shape of an entry of REQUESTS.md: the day and the time he spoke, his
 * words as the reader gave them, then what the page had told the collector. `buildNote(buildId, page)` may say
 * whose build an id is: the collector names the page of an episode (`page`: 'orbiflow', or 'cut' for the
 * Fenchel–Nielsen page), and for Orbiflow's builds of its first day, which still reported as 'cut', the command
 * asks git.
 */
export function formatNote(note, summary, { tz = DEFAULT_TZ, padSec = DEFAULT_PAD_SEC, api = DEFAULT_API, win = null, buildNote = null, width = 116, now = Date.now() } = {}) {
  const w = win || windowOf(note, { padSec, tz });
  const p = partsIn(w.at, tz);
  const day = `${p.weekday} ${p.d} ${MONTHS[p.mo - 1]} ${p.y}`;
  const lines = [];
  lines.push(`## ${day}, ${two(note.h)}:${two(note.mi)}${note.text ? ', spoken' : ''}`);
  lines.push('');
  if (note.text) {
    lines.push(fold('> ' + note.text, width, '> '));
    if (note.clipped) lines.push('>\n> (the reader cut this note short: read it whole before you act on it)');
    lines.push('');
  }
  const mins = Math.round(padSec / 60 * 10) / 10;
  if (!summary || !summary.count) {
    lines.push(fold(`**Telemetry:** no episode within ${mins} minutes of the note. The page was not open on a device that reports, or he spoke away from it. (\`${queryUrl(w, { api, now })}\`)`, width, ''));
    return lines.join('\n') + '\n';
  }
  lines.push(`**Telemetry**, ${clock(w.from, tz, false)} to ${clock(w.to, tz, false)} (${summary.count} episode${summary.count === 1 ? '' : 's'}):`);
  lines.push('');
  for (const d of summary.said || []) {
    lines.push(fold(d.reported ? `- his words name ${d.name}: its views come first` : `- his words name ${d.name}, and it reported nothing in these minutes: the views below are other devices'`, width));
  }
  for (const g of summary.groups.slice(0, 6)) {
    const where = HOSTS[g.host] || g.host;
    const whose = buildNote ? buildNote(g.buildId, g.page) : (g.page === 'orbiflow' ? ' (Orbiflow)' : '');
    const zoom = Number.isFinite(g.zoomMin) ? (g.zoomMin === g.zoomMax ? `, zoom ${num(g.zoomMin)}` : `, zoom ${num(g.zoomMin)} to ${num(g.zoomMax)}`) : '';
    const ghost = g.ghostMax >= 0.4 ? `, ghost ${num(g.ghostMax)}` : '';
    const grade = g.grade !== 'sharp' ? `, ${g.grade}` : '';
    const perf = formatSlownessMetrics(g);
    const acts = g.actions.length ? `; ${g.actions.slice(0, 5).join(', ')}${g.attended ? '' : ' (nobody at it)'}` : '';
    const pic = g.canvas.length ? `, picture ${g.canvas.slice(0, 2).join(' and ')}` : '';
    lines.push(fold(`- ${g.device}, build \`${g.buildId}\`${whose}, ${where}: \`${g.sig}\` · ${g.print} · ${g.chart}${zoom}${pic}; ${many(g.episodes, 'episode')}, ${many(g.skips, 'skip')}, ${manyPops(g)}${ghost}${grade}${perf}${acts}`, width));
  }
  if (summary.groups.length > 6) lines.push(`- and ${many(summary.groups.length - 6, 'more view')}`);
  const n = summary.nearest;
  if (n) {
    // Never combine a neighbour's input with the chosen replay's camera timing.
    const evidence = noteEvidence(n);
    if (evidence.tcTabs) lines.push(fold(`- Episode ${n.id} · ${describeTcTabs(evidence.tcTabs)}`, width));
    const pressure = loadGroup(evidence.loadContext) === 'pressure' ? '. System load may have contributed.' : '';
    lines.push(fold(`- Episode ${n.id} · ${episodeLoad(evidence.loadContext)}${pressure}`, width));
    // (whose the skips are, where a helper on that Mac told how busy its compositor was: tools/frame-truth)
    const mac = screensOwn(n) || compositorWords(n.diagnostics?.loadContext ?? n.loadContext);
    if (mac) lines.push(fold(`- Episode ${n.id} · ${mac}.`, width));
    if (evidence.tailSkips) {
      lines.push(fold(`- Episode ${n.id} · ${evidence.tailSkips} of ${n.skips} skips in the final second before hiding or closing. ` +
        'The daily score sets these aside as possible tab-switch effects.', width));
    }
    if (evidence.frameClock)
      lines.push(fold(`- Episode ${n.id} · Frame clock · ${describeClock(evidence.frameClock)}.`, width));
    if (lateStarts(n)) lines.push(fold(`- Episode ${n.id} · ${lateStarts(n)}.`, width));
    for (const row of evidence.wheelTiming ?? [])
      lines.push(fold(`- Episode ${n.id} · ${wheelLabel(row)} · ${describeWheel(row)}.`, width));
    for (const input of evidence.dragInputs ?? []) {
      const ms = evidence.dragSubmitMs?.[input];
      const label = ms == null ? input + ' drag' : 'Longest ' + input + ' drag response';
      lines.push(fold(`- Episode ${n.id} · ${label} · ${dragSubmission(ms, evidence.dragDispatchMs?.[input])}. Display time unknown.`, width));
    }
    for (const [input, ms] of Object.entries(evidence.dragResponseOnlyMs ?? {})) {
      lines.push(fold(`- Episode ${n.id} · ${input} response without new movement · ` +
        dragSubmission(ms, evidence.dragResponseOnlyDispatchMs?.[input]) + '. Gesture and display time unknown.', width));
    }
    const marks = generatorReading(n);
    if (marks) lines.push(fold('- ' + marks, width));
    const fringe = describeFringe(evidence.jetMotion?.fringe);
    const bands = describeBands(evidence.jetMotion?.bands);
    if (bands) lines.push(fold(`- Episode ${n.id} · ${bands}. Repeated contours can belong to the flow.`, width));
    if (fringe) lines.push(fold(`- Episode ${n.id} · ${fringe}. Sampled detail alone cannot identify its cause.`, width));
    const ink = evidence.jetMotion?.tcInk;
    if (ink) lines.push(fold(`- Episode ${n.id} · ${describeTc(ink)}`, width));
    const solverDesc = describeSolver(evidence.solver);
    if (solverDesc) lines.push(fold(`- Episode ${n.id} · Solver · ${solverDesc}`, width));
    const nearPerf = formatSlownessMetrics({
      fpsMin: Number(n.fps) > 0 ? Number(n.fps) : Infinity,
      min1sFps: optMetric(n, 'min1sFps') ?? Infinity,
      hz: Number(n.hz) || 0,
      pacerDiv: Number(n.pacerDiv) || 0,
      intervalP95Max: Number(n.intervalP95Ms) || 0,
      intervalWorstMax: Number(n.intervalWorstMs) || 0,
      workMax: Number(n.frameWorkMaxMs) || 0,
      hoMax: Number(n.handoverMaxMs) || 0,
      gpuQueueMax: Number(n.gpuMetrics?.gpuQueueMsMax ?? n.diagnostics?.gpuMetrics?.gpuQueueMsMax ?? 0),
      slowFrames: Number(n.slowFrames) || 0,
      onsetSkips: optMetric(n, 'onsetSkips') || 0,
      webkitBegunLate: optMetric(n, 'webkitBegunLate') || 0,
      maxStallMs: optMetric(n, 'maxStallMs') || 0,
      anomalyCount: Number(n.anomalyCount) || (Array.isArray(n.anomalies) ? n.anomalies.length : 0),
      anomalyKinds: Array.isArray(n.anomalies) ? [...new Set(n.anomalies.map((a) => (typeof a === 'string' ? a : a?.kind)).filter(Boolean))] : [],
    });
    lines.push(fold(`- nearest to the note: episode ${n.id} on ${n.deviceLabel || n.deviceName || '?'}, ended ${clock(Number(n.ts), tz)}, \`${n.sig}\` · ${n.print} · ${n.chart}, ${many(Number(n.skips) || 0, 'skip')} and ${manyPops(n)} in ${many(Number(n.frames) || 0, 'frame')}${nearPerf}. His view: ${LIVE_PAGE}#${n.urlHash || ''} . Replay: \`node tools/repro-episode.mjs ${n.id}\``, width));
  }
  lines.push(fold(`- the record: \`${queryUrl(w, { api, now })}\``, width));
  return lines.join('\n') + '\n';
}
