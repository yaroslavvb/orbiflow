#!/usr/bin/env node
// notes-telemetry.mjs — each spoken note of his for this page, with the telemetry episodes around it.
//
// His word of Fri 11 Dec 2026: "the voice notes will now be prefixed with 'requests for Orbiflow', the voice notes
// need to be linked with telemetry." He opens them with "feedback" (his word of Sat 12 Dec 2026: "The feedback is
// sufficient"); which clips count is isForPage in lib/notes-telemetry.mjs. Give this the reader's output for a day and it prints, for every clip that
// begins as a note for the page, an entry for REQUESTS.md: the time, his words, and what the page had told the
// collector within four minutes of them (device, build, surface, print, chart, zoom, skips, pops, ghosts, the
// address that reopens his view, the command that replays the nearest episode).
//
//   ~/git0/flush-util/recent_checkins --date 2026-12-11 --json --max-bytes 400000 | node tools/notes-telemetry.mjs
//   ~/git0/flush-util/recent_checkins --date 2026-12-11 --compact | node tools/notes-telemetry.mjs --date 2026-12-11
//   node tools/notes-telemetry.mjs --at "2026-12-11 15:36"          one moment, with no note
//
//   --pad 240     seconds each side of a note            --all    every clip, not only the notes for the page
//   --json        the notes and their episodes as JSON   --api    another collector
//   --tz          the zone of the stamps (America/Los_Angeles)
//
// The notes go nowhere: the only thing sent is the stretch of time, to the collector. Notes close in time are asked
// for together to limit bursts of reads on the paid plan. Stop on an error.
// Exit 0 with entries (or none to make), 2 for a wrong call, 3 when the collector could not be read.

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_API, DEFAULT_PAD_SEC, DEFAULT_TZ, clusters, devicesNamed, formatNote, isForPage, parseNotes,
  noteEvidence, queryUrl, summarize, toRead, windowOf,
} from './lib/notes-telemetry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

function usage(code) {
  console.error('usage: <reader output> | node tools/notes-telemetry.mjs [--date YYYY-MM-DD] [--pad SEC] [--all] [--json] [--api URL] [--tz ZONE]\n'
    + '       node tools/notes-telemetry.mjs --at "YYYY-MM-DD HH:MM[:SS]" [--pad SEC] [--json]');
  process.exit(code);
}

const opt = { date: null, at: null, pad: DEFAULT_PAD_SEC, all: false, json: false, api: DEFAULT_API, tz: DEFAULT_TZ };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--date') opt.date = argv[++i];
  else if (a === '--at') opt.at = argv[++i];
  else if (a === '--pad') opt.pad = Math.max(1, Math.min(3600, Number(argv[++i]) || DEFAULT_PAD_SEC));
  else if (a === '--all') opt.all = true;
  else if (a === '--json') opt.json = true;
  else if (a === '--api') opt.api = String(argv[++i] || DEFAULT_API).replace(/\/+$/, '');
  else if (a === '--tz') opt.tz = argv[++i] || DEFAULT_TZ;
  else if (a === '-h' || a === '--help') usage(0);
  else usage(2);
}

async function stdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Whose build is an id? Since Fri 11 Dec 2026 this page reports as `orbiflow`, and the collector says so of each
 * episode (`page`). Orbiflow's builds of its first day reported as 'cut': from GitHub Pages the collector cannot
 * tell those from the Fenchel–Nielsen page's, but git can, since a build's id is a commit of its repository.
 */
const whose = new Map();
function buildNote(id, page = '') {
  if (page === 'orbiflow') return ' (Orbiflow)';
  const sha = String(id || '').split('@')[0];
  if (!/^[0-9a-f]{7,40}$/.test(sha)) return page ? ' (the Fenchel–Nielsen page)' : '';
  if (!whose.has(sha)) {
    let mine = false;
    try { execFileSync('git', ['-C', REPO, 'cat-file', '-e', `${sha}^{commit}`], { stdio: 'ignore' }); mine = true; } catch { mine = false; }
    whose.set(sha, mine);
  }
  return whose.get(sha) ? ' (Orbiflow: a commit of this repository)' : ' (the Fenchel–Nielsen page, or a build made elsewhere)';
}

async function episodesOf(win) {
  const all = [];
  for (let offset = 0; offset < 2000; offset += 200) {
    const url = `${queryUrl(win, { api: opt.api })}&offset=${offset}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25000);
    let res;
    try { res = await fetch(url, { signal: ctl.signal }); } finally { clearTimeout(timer); }
    if (!res.ok) throw new Error(`the collector answered ${res.status} for ${url}`);
    const body = await res.json();
    const eps = Array.isArray(body.episodes) ? body.episodes : [];
    all.push(...eps);
    if (eps.length < 200 || all.length >= Number(body.total || 0)) break;
  }
  return all;
}

let notes;
try {
  if (opt.at) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(opt.at.trim());
    if (!m) usage(2);
    notes = [{ y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: m[6] === undefined ? null : +m[6], text: '', clipped: false }];
  } else {
    const parsed = parseNotes(await stdin(), { date: opt.date });
    notes = opt.all ? parsed : parsed.filter((n) => isForPage(n.text));
    if (!parsed.length) console.error('notes-telemetry: no clip on the input (pipe the reader\'s output in, or use --at)');
    else if (!opt.all) {
      // (he does not always open a note with the page's name: say when the others were spoken, and none of their words)
      const two = (x) => String(x).padStart(2, '0');
      const others = toRead(parsed).map((i) => parsed[i]).map((n) => `${n.y}-${two(n.mo)}-${two(n.d)} ${two(n.h)}:${two(n.mi)}`);
      console.error(`notes-telemetry: ${parsed.length} clips, ${notes.length} open as a note for this page`
        + (others.length ? `; ${others.length} more speak of it further in, follow such a note within five minutes, or precede a correction, and were not taken: ${others.join(', ')} (read each with the reader, then --at "<its stamp>")` : ''));
    }
  }
} catch (e) {
  console.error('notes-telemetry: ' + e.message);
  process.exit(2);
}
if (!notes.length) process.exit(0);

const wins = notes.map((n) => windowOf(n, { padSec: opt.pad, tz: opt.tz }));
const out = [];
try {
  for (const c of clusters(wins)) {
    const eps = await episodesOf(c);
    for (const i of c.items) out[i] = { note: notes[i], win: wins[i], summary: summarize(eps, wins[i], { named: devicesNamed(notes[i].text) }) };
  }
} catch (e) {
  const refused = /answered \d/.test(e.message);
  console.error('notes-telemetry: ' + (refused ? e.message : `the collector could not be reached (${e.message})`)
    + (refused ? '\n(the store limits its reads in a day: do not loop on this; try again later, or with a smaller --pad)' : ''));
  process.exit(3);
}

if (opt.json) {
  const finOrNull = (v) => (Number.isFinite(v) ? v : null);
  const slim = (e) => e && ({
    id: e.id, ts: e.ts, page: e.page, sig: e.sig, print: e.print, chart: e.chart, zoom: e.zoom,
    skips: e.skips, pops: e.pops, popRule: e.popRule, frames: e.frames, fps: e.fps, hz: e.hz, pacerDiv: e.pacerDiv,
    intervalP95Ms: e.intervalP95Ms, intervalWorstMs: e.intervalWorstMs,
    frameWorkMaxMs: e.frameWorkMaxMs, handoverMaxMs: e.handoverMaxMs, slowFrames: e.slowFrames,
    ...(e.min1sFps !== undefined ? { min1sFps: e.min1sFps } : {}),
    ...(e.onsetSkips !== undefined ? { onsetSkips: e.onsetSkips } : {}),
    ...(e.webkitBegunLate !== undefined ? { webkitBegunLate: e.webkitBegunLate } : {}),
    ...(e.maxStallMs !== undefined ? { maxStallMs: e.maxStallMs } : {}),
    ...(e.gpuMetrics?.gpuQueueMsMax > 0 ? { gpuQueueMsMax: e.gpuMetrics.gpuQueueMsMax } : {}),
    ...noteEvidence(e),
    buildId: e.buildId, urlHash: e.urlHash,
  });
  console.log(JSON.stringify(out.map((o) => ({
    at: new Date(o.win.at).toISOString(), text: o.note.text, clipped: o.note.clipped, episodes: o.summary.count,
    groups: o.summary.groups.map((g) => ({
      ...g,
      zoomMin: finOrNull(g.zoomMin), zoomMax: finOrNull(g.zoomMax),
      fpsMin: finOrNull(g.fpsMin), min1sFps: finOrNull(g.min1sFps),
    })),
    nearest: slim(o.summary.nearest), query: queryUrl(o.win, { api: opt.api }),
  })), null, 1));
} else {
  console.log(out.map((o) => formatNote(o.note, o.summary, { tz: opt.tz, padSec: opt.pad, api: opt.api, win: o.win, buildNote })).join('\n'));
}
