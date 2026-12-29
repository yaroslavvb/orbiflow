#!/usr/bin/env node
// present-live.mjs: the frames a display does not show, live, for a page to listen to. Nothing is recorded.
//
// A page counts a skip when its own picture came late. A picture that was in time and that the display still did not
// show is beyond any page: with a second display attached, a Mac leaves out up to one in two seconds for a minute at
// a time (README.md beside this file). The native counter (present-times.swift) sees those: a small Metal window
// that asks the system when each of its frames was presented.
//
// This runs that counter twice on every display (two see-through squares of 16 points, in the two bottom corners,
// above everything, taking no click), each handing its frames to the window server as Core Animation transactions,
// the way a browser's pictures go. A refresh at which a square got no new picture, or a frame of its that was never
// presented, is told to the listening pages as the display's when BOTH squares had it, within two refreshes of each
// other. One square alone is told as such (`seen` 1 of 2) and no page counts it: a counter can miss its own turn.
//
//   node tools/frame-truth/present-live.mjs [--port 8949] [--display all|main|builtin|ID] [--witnesses 2|1]
//        [--always] [--alpha 0.04] [--size 16] [--allow-origin ORIGIN] [--log FILE] [--quiet] [--queue]
//   node tools/frame-truth/present-live.mjs --install      start it now and at every login (a LaunchAgent)
//   node tools/frame-truth/present-live.mjs --uninstall    and take that back
//
//   --always   count from the start and without a page listening (otherwise the squares are there only while a page
//              listens, and for a quarter of a minute after)
//   --log FILE every line of the counters and every message to the pages, as JSON lines (to read a run afterwards)
//
// Those squares are windows of their own, and a browser's window loses pictures that they keep: on 28 Dec 2026, 43 of 539
// in nine seconds. With --picture a page is told what became of its own picture instead: picture-watch.swift looks at the
// patch of the screen that the page names (/events?x=..&y=..&w=..&h=..&every=..), and the squares stay away. macOS asks
// for its permission to record the screen; nothing of what is read is kept. The page then hears `"by":"picture"`.
//
//   --picture      look at the page's own picture where macOS allows it (with --install: at every login)
//   --no-square    and leave out the one square that stays then. It counts nothing: it keeps the screen awake. macOS leaves
//                  out up to 27 of a browser's pictures a second, in spells, where nothing else on that screen has a new
//                  picture at each refresh, and next to none where something has (README.md, "The square that stays")
//
// The page: open it once with sync=screen in its address,
//   https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#sync=screen
//   https://yaroslavvb.github.io/orbiflow/#sync=screen
// Chrome asks once whether that site may reach other apps on this device. After a yes Orbiflow Mini listens on every
// visit, and the full app remembers sync=screen until sync=noscreen. No question is asked for the copies this serves
// itself, from the repository's docs folder:  http://127.0.0.1:8949/  and  http://127.0.0.1:8949/orbiflow
//
//   GET /events   Server-Sent Events, each a line of JSON:
//       {"t":"hello","v":1,"displays":[{id,name,x,y,w,h,hz,main,builtin,of,watching,refreshMs}]}   and again as "displays" when they change
//       {"t":"beat","display":ID,"nowMs":..,"of":N,"watching":bool}    about four a second for each display: `of` counters are judging
//       {"t":"skip","how":"held"|"lost","display":ID,"atMs":..,"n":K,"seen":S,"of":N}
//           at the refresh at atMs the display did not show the frame that was due, by S of the N counters:
//           "held", its old picture stayed (for K refreshes); "lost", a frame was left out with no refresh held
//       {"t":"mac","compositor":S}    every two seconds: the share of a core that this Mac's own compositor had since the last
//           such word, 0.86 say (compositor.mjs). Where it has most of one, what is left out is the Mac's doing and not the page's
//     x, y, w, h are points from the main display's top left (what a page reads as screenX, screenY). The times are
//     mach host time in ms; a page finds its own clock's offset from nowMs of the beats (the smallest of
//     performance.now() - nowMs over some seconds). A page counts a "skip" when seen equals of.
//   GET /status   the same state as JSON
//
// Only loopback is listened on, only a request addressed to it is answered, and only pages from the listed origins
// may read the stream. What goes out: the displays' names, sizes and places, when a frame was not shown, and that share.
//
// It was built on 4 Dec 2026 for the page's predecessor (animated-groups-fable, tools/frame-truth) and came here on
// 22 Dec 2026. src/screen.js and mini/meter/screen.js are the pages' ends of it.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createCompositorWatch } from './compositor.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const has = (k) => args.includes(k);
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt; };
const port = Number(arg('--port', '8949'));
const K = Math.max(1, Math.min(2, Number(arg('--witnesses', '2')) || 2));
const alpha = arg('--alpha', '0.04'), size = Math.max(4, Number(arg('--size', '16')) || 16);
const always = has('--always'), quiet = has('--quiet');
const want = arg('--display', 'all');
// (--queue: counters that hand their frames to the layer's own queue. They see the refreshes at which the display
// kept its old picture and not the composites the window server leaves out: for comparing the two forms.)
const form = has('--queue') ? [] : ['--transaction'];
const LINGER_MS = 15000;          // (the counters stay this long after the last page has gone)
const PAIR_MS = 250;              // (how long what one counter saw waits for the other's word)
const SETTLE_MS = 30;             // (and how long an event that every counter has spoken of waits for the rest of their words)
const allowed = ['https://yaroslavvb.github.io', ...args.flatMap((a, i) => (a === '--allow-origin' && args[i + 1] ? [args[i + 1]] : []))];
const originOk = (o) => !o || allowed.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o) || /^https?:\/\/[a-z0-9.-]+\.ts\.net(:\d+)?$/.test(o);
const hostOk = (h) => new RegExp(`^(localhost|127\\.0\\.0\\.1|\\[::1\\]):${port}$`).test(h || '');

// Keep it running: a LaunchAgent of this user, which starts it at every login. It shows nothing until a page listens.
const label = 'com.yaroslavvb.frame-truth', domain = `gui/${process.getuid()}`;
const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', label + '.plist');
if (has('--install') || has('--uninstall')) {
  const launchctl = (...a) => { try { execFileSync('launchctl', a, { stdio: 'ignore' }); return true; } catch { return false; } };
  launchctl('bootout', `${domain}/${label}`);
  if (has('--uninstall')) {
    fs.rmSync(plist, { force: true });
    console.log(`present-live: stopped, and ${plist} is gone`);
    process.exit(0);
  }
  const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>${[process.execPath, path.join(here, 'present-live.mjs'), '--quiet', ...(has('--picture') ? ['--picture'] : [])].map((s) => `<string>${xml(s)}</string>`).join('')}</array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
  <key>StandardErrorPath</key><string>${xml(path.join(os.homedir(), 'Library', 'Logs', 'frame-truth.log'))}</string>
</dict></plist>
`);
  const up = launchctl('bootstrap', domain, plist);
  console.log(up ? `present-live: running, and it starts at every login (${plist}). --uninstall takes it back.` : `present-live: ${plist} is written, but launchctl did not start it`);
  process.exit(up ? 0 : 1);
}

function built(name) {
  const to = path.join(here, name), from = to + '.swift';
  if (!fs.existsSync(to) || fs.statSync(to).mtimeMs < fs.statSync(from).mtimeMs) {
    console.error(`building ${name}…`);
    execFileSync('swiftc', ['-O', '-o', to, from], { stdio: ['ignore', 'inherit', 'ignore'] });
  }
  return to;
}
const bin = built('present-times'), reads = has('--picture') ? built('picture-watch') : '';
const mayRead = () => { try { return JSON.parse(execFileSync(reads, ['--may'], { encoding: 'utf8' })).may; } catch { return false; } };
if (reads && !mayRead()) {
  try { execFileSync(reads, ['--ask']); } catch { /* it asks again at the next start */ }
  console.error('present-live: macOS does not let this program read the screen yet (System Settings, Privacy & Security, Screen & System Audio Recording). Until then the squares count.');
}
const logFile = arg('--log', '');
const logTo = logFile ? fs.createWriteStream(logFile, { flags: 'a' }) : null;
const logLine = (kind, obj) => { if (logTo) logTo.write(JSON.stringify({ k: kind, at: Number(process.hrtime.bigint() / 1000n) / 1000, ...obj }) + '\n'); };

const clients = new Map();        // the pages that listen, each with the reader of its own picture (null: the squares count for it)
/** id -> { info, wit: Map(tag -> { child, ready, presenting, refreshMs, held, beatAt }), pend: [], both, alone } */
const displays = new Map();
let running = false, stopping = false, lingerTimer = null, respawnTimer = null, startedAt = 0;
const send = (res, obj) => res.write('data: ' + JSON.stringify(obj) + '\n\n');
const bySquares = () => [...clients].filter(([, reader]) => !reader).map(([res]) => res);
const broadcast = (obj) => { logLine('out', obj); for (const res of bySquares()) send(res, obj); };
// (to every page that listens, whoever looks at its picture)
const compositor = createCompositorWatch((share) => { const m = { t: 'mac', compositor: share }; logLine('out', m); for (const res of clients.keys()) send(res, m); });
const ofOf = (d) => [...d.wit.values()].filter((w) => w.ready).length;
const pub = (d) => ({ ...d.info, of: ofOf(d), watching: ofOf(d) > 0, refreshMs: d.refreshMs || 1000 / (d.info.hz || 60), witnesses: d.wit.size });
const listing = () => [...displays.values()].map(pub);

function listDisplays() {
  try { return JSON.parse(execFileSync(bin, ['--displays'], { encoding: 'utf8' })).displays || []; } catch (err) { console.error('present-live: the displays could not be listed: ' + err.message); return []; }
}
function wanted(list) {
  if (want === 'all') return list;
  if (want === 'main') return list.filter((d) => d.main);
  if (want === 'builtin') return list.filter((d) => d.builtin);
  const ids = want.split(',');
  return list.filter((d) => ids.includes(String(d.id)));
}

// What the counters say within NEAR refreshes of each other is one event of the display's: a counter's "held" (its
// picture stayed a refresh longer) and its "lost" (a frame of its was never presented) often come together. An event
// goes out once every judging counter has spoken of it, or after PAIR_MS with those that did (`seen` of `of`); a
// counter that speaks later of an event already sent is not a second event.
const NEAR = 2.5;
function flush(d, e) {
  const i = d.pend.indexOf(e);
  if (i < 0) return;
  d.pend.splice(i, 1);
  clearTimeout(e.timer);
  const of = Math.max(ofOf(d), e.seen.size);
  e.how = e.kinds.has('held') ? 'held' : 'lost';
  e.whole = e.seen.size >= of;
  if (e.whole) d[e.how]++; else d.alone++;
  d.sent.push(e);
  if (d.sent.length > 12) d.sent.shift();
  broadcast({ t: 'skip', how: e.how, display: d.info.id, atMs: e.atMs, n: Math.max(1, e.n), seen: e.seen.size, of });
}
function onLine(d, tag, m) {
  logLine('in', m);
  const w = d.wit.get(tag);
  if (!w) return;
  if (m.t === 'start') {
    w.window = m.window;
    if (m.refreshMs > 0) d.refreshMs = m.refreshMs;
    if (!m.onDisplay) console.error(`present-live: the counter ${tag} is not on display ${d.info.id}`);
  } else if (m.t === 'beat') {
    const was = ofOf(d);
    w.ready = !!m.ready; w.presenting = !!m.presenting; w.beatAt = Date.now();
    if (m.refreshMs > 0) d.refreshMs = m.refreshMs;
    const of = ofOf(d);
    broadcast({ t: 'beat', display: d.info.id, nowMs: m.nowMs, of, watching: of > 0 });
    if (of !== was && !quiet) console.log(`${new Date().toTimeString().slice(0, 8)}  ${d.info.name}: ${of ? `${of} of ${d.wit.size} counters judging` : 'no counter is being shown (the screen locked or asleep, or the squares covered)'}`);
  } else if (m.t === 'held' || m.t === 'lost') {
    // `own`: the counter itself handed that frame over late, or two at once; nothing of the display's
    if (m.own) { d.own++; return; }
    const T = d.refreshMs || 1000 / 60, n = m.t === 'held' ? m.n || 1 : 0;
    const near = (x) => Math.abs(x.atMs - m.atMs) <= NEAR * T;
    const gone = d.sent.find(near);
    if (gone) {
      // (already sent: said again only when this counter's word makes whole what one counter alone had seen)
      if (gone.whole || gone.seen.has(tag)) return;
      gone.seen.add(tag); gone.kinds.add(m.t); gone.n = Math.max(gone.n, n);
      if (gone.seen.size >= ofOf(d)) { gone.whole = true; d.alone--; d[gone.how]++; broadcast({ t: 'skip', how: gone.how, display: d.info.id, atMs: gone.atMs, n: Math.max(1, gone.n), seen: gone.seen.size, of: ofOf(d) }); }
      return;
    }
    let e = d.pend.find(near);
    if (!e) {
      e = { atMs: m.atMs, n: 0, seen: new Set(), kinds: new Set(), timer: null, how: '', whole: false, soon: false };
      d.pend.push(e);
      e.timer = setTimeout(() => flush(d, e), PAIR_MS);
    }
    e.seen.add(tag); e.kinds.add(m.t); e.n = Math.max(e.n, n); e.atMs = Math.min(e.atMs, m.atMs);
    // (every counter has spoken: out it goes, after a moment in which the rest of what they have to say of it comes in)
    if (e.seen.size >= ofOf(d) && !e.soon) { e.soon = true; clearTimeout(e.timer); e.timer = setTimeout(() => flush(d, e), SETTLE_MS); }
  }
}

function startAll() {
  if (running || stopping) return;
  running = true; startedAt = Date.now();
  displays.clear();
  for (const info of wanted(listDisplays())) {
    const d = { info, wit: new Map(), pend: [], sent: [], held: 0, lost: 0, alone: 0, own: 0, refreshMs: 0 };
    displays.set(info.id, d);
    for (let k = 0; k < K; k++) {
      const tag = String(k);
      const x = k === 0 ? 4 : Math.round(info.w - size - 4), y = Math.round(info.h - size - 4);
      const child = spawn(bin, ['--stream', '--bare', '--no-activate', '--alpha', String(alpha), '--size', `${size},${size}`, '--origin', `${x},${y}`, '--display', String(info.id), '--tag', tag, ...form], { stdio: ['ignore', 'pipe', 'ignore'] });
      const w = { child, ready: false, presenting: false, held: 0, beatAt: 0 };
      d.wit.set(tag, w);
      let buf = '';
      child.stdout.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          let m;
          try { m = JSON.parse(line); } catch { continue; }
          if (displays.get(info.id) === d) onLine(d, tag, m);
        }
      });
      child.on('close', () => {
        w.ready = false; w.presenting = false; w.child = null;
        // (a counter stops by itself when the displays change: all are started afresh, once, a moment later)
        if (running && !stopping && displays.get(info.id) === d && !respawnTimer) respawnTimer = setTimeout(() => { respawnTimer = null; if (running) { stopAll(); startAll(); } }, 1200);
      });
    }
  }
  if (!quiet) console.log(`${new Date().toTimeString().slice(0, 8)}  counting on ${[...displays.values()].map((d) => `${d.info.name} (${d.info.hz} Hz)`).join(', ') || 'no display'}: ${K === 2 ? 'two see-through squares in the bottom corners of each' : 'one see-through square in the bottom left corner of each'}`);
  broadcast({ t: 'displays', displays: listing() });
}
function stopAll() {
  running = false;
  for (const d of displays.values()) {
    for (const e of d.pend) clearTimeout(e.timer);
    for (const w of d.wit.values()) { w.ready = false; if (w.child) { try { w.child.kill(); } catch { /* gone */ } } }
  }
  if (!quiet && displays.size) console.log(`${new Date().toTimeString().slice(0, 8)}  the squares are gone`);
  displays.clear();
  broadcast({ t: 'displays', displays: [] });
}
function clientsChanged() {
  compositor.listen(clients.size > 0);
  if (bySquares().length > 0 || always) { clearTimeout(lingerTimer); lingerTimer = null; startAll(); } else if (running && !lingerTimer) lingerTimer = setTimeout(() => { lingerTimer = null; if (bySquares().length === 0 && !always) stopAll(); }, LINGER_MS);
}

/**
 * A page that says where its picture is hears of that picture: the refreshes at which it should have changed and did not.
 * Where the reader cannot be had, or ends, the squares take its place, and it is tried again and again, less often each time:
 * the service of macOS that reads the screen (replayd) ends at times and is back after some seconds (28 Dec 2026, 17:15).
 */
const HUNG_MS = 4000, AGAIN_MS = [1000, 2000, 5000, 15000, 30000];
function readFor(res, q, tries = 0) {
  const [x, y, w, h] = ['x', 'y', 'w', 'h'].map((k) => Number(q.get(k) ?? NaN)), every = Math.max(1, Math.min(4, Math.round(Number(q.get('every'))) || 1));
  if (!reads || ![x, y, w, h].every(Number.isFinite) || w < 8 || h < 8 || w > 400 || h > 400) return null;
  const list = listDisplays(), d = list.find((o) => x >= o.x && y >= o.y && x + w <= o.x + o.w && y + h <= o.y + o.h);
  if (!d) return null;
  const child = spawn(reads, ['--display', String(d.id), '--rect', [x, y, w, h].join(','), '--every', String(every)], { stdio: ['ignore', 'pipe', 'ignore'] });
  const square = has('--no-square') ? null : spawn(bin, ['--stream', '--bare', '--no-activate', '--alpha', String(alpha), '--size', `${size},${size}`, '--origin', `4,${Math.round(d.h - size - 4)}`, '--display', String(d.id), '--tag', '0', '--transaction'], { stdio: 'ignore' });
  if (square) square.on('error', () => {});
  const reader = { display: d.id, held: 0, square: !!square, stop() { child.kill(); if (square) square.kill(); } };
  let buf = '', told = false, startedAt = 0;
  const hung = setTimeout(() => { if (!told) child.kill('SIGKILL'); }, HUNG_MS);
  const tell = (m) => { logLine('out', m); send(res, m); };
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      let m;
      try { m = JSON.parse(buf.slice(0, i)); } catch { m = {}; }
      buf = buf.slice(i + 1);
      if (m.t === 'start') { told = true; startedAt = Date.now(); tell({ t: 'displays', displays: list.map((o) => ({ ...o, of: +(o.id === d.id), watching: o.id === d.id, refreshMs: 1000 / (o.hz || 60) })) }); }
      if (m.t === 'beat' && told) tell({ t: 'beat', by: 'picture', display: d.id, nowMs: m.nowMs, of: +m.ready, watching: m.ready, flow: m.flow });
      if (m.t === 'held') { reader.held += m.n; tell({ t: 'skip', by: 'picture', how: 'held', display: d.id, atMs: m.atMs, n: m.n, seen: 1, of: 1 }); }
    }
  });
  const gone = () => {
    clearTimeout(hung);
    if (square) square.kill();
    if (clients.get(res) !== reader) return;
    clients.set(res, null); clientsChanged(); send(res, { t: 'displays', displays: listing() });
    const next = startedAt > 0 && Date.now() - startedAt > 30000 ? 0 : tries;
    setTimeout(() => { if (clients.has(res) && !clients.get(res) && !stopping) { clients.set(res, readFor(res, q, next + 1)); clientsChanged(); } }, AGAIN_MS[Math.min(next, AGAIN_MS.length - 1)]);
  };
  child.on('error', gone);
  child.on('close', gone);
  return reader;
}

http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (!hostOk(req.headers.host)) { res.writeHead(403); res.end('not for this address'); return; }
  const cors = originOk(origin) ? { 'Access-Control-Allow-Origin': origin || '*', 'Vary': 'Origin', 'Access-Control-Allow-Private-Network': 'true' } : {};
  if (req.method === 'OPTIONS') {
    res.writeHead(originOk(origin) ? 204 : 403, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '600' });
    res.end();
    return;
  }
  if (!originOk(origin)) { res.writeHead(403); res.end('origin not allowed'); return; }
  if (req.method !== 'GET') { res.writeHead(405, cors); res.end(); return; }
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/events') {
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' });
    send(res, { t: 'hello', v: 1, helper: 'present-live', witnesses: K, displays: listing() });
    clients.set(res, readFor(res, u.searchParams));
    clientsChanged();
    req.on('close', () => { const reader = clients.get(res); clients.delete(res); if (reader) reader.stop(); clientsChanged(); });
    return;
  }
  if (u.pathname === '/status') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ helper: 'present-live', v: 1, running, since: startedAt, pages: clients.size, pictures: [...clients.values()].filter(Boolean).map((r) => ({ display: r.display, held: r.held, square: r.square })), mayRead: !!reads && mayRead(), witnesses: K, displays: [...displays.values()].map((d) => ({ ...pub(d), held: d.held, lost: d.lost, byOneCounterAlone: d.alone, theCountersOwn: d.own })) }));
    return;
  }
  // The two built pages, straight from the repository's docs folder (a page opened from here has no permission to ask for).
  const page = { '/': 'orbiflow-mini/index.html', '/orbiflow': 'index.html' }[u.pathname];
  const full = page && path.join(here, '..', '..', 'docs', page);
  if (full && fs.existsSync(full)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    fs.createReadStream(full).pipe(res);
    return;
  }
  res.writeHead(404, cors);
  res.end('present-live: /#sync=screen (Orbiflow Mini), /orbiflow#sync=screen (the full app), /events (Server-Sent Events), /status');
}).listen(port, '127.0.0.1', () => {
  if (!quiet) console.log(`present-live: listening on http://127.0.0.1:${port} . Open the page with sync=screen in its address, or http://127.0.0.1:${port}/#sync=screen for the copy in docs/.`);
  if (always) startAll();
});

if (!quiet) {
  setInterval(() => {
    if (!running) return;
    for (const d of displays.values()) console.log(`${new Date().toTimeString().slice(0, 8)}  ${d.info.name}: frames not shown ${d.held + d.lost} (its old picture kept ${d.held}, a frame left out ${d.lost})${K > 1 ? `; ${d.alone} more by one square alone (not passed on as the display's)` : ''}; pages listening ${clients.size}`);
  }, 30000);
}

const stop = () => { stopping = true; for (const r of clients.values()) if (r) r.stop(); clients.clear(); stopAll(); if (logTo) logTo.end(); setTimeout(() => process.exit(0), 50); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
