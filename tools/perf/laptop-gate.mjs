#!/usr/bin/env node
// laptop-gate.mjs — does every print keep sixty pictures a second in his laptop's Safari? (npm run gate:laptop)
//
// Why: his note of Sat 12 Dec 2026, 19:52, the Scrolls of ∗532 at 31 frames a second in Safari: "So I don't want to have
// to deal with these kind of regressions. I need to have, like, some kind of gate. … My test should make sure on laptop I
// don't drop so low." Every other check runs in Chrome or in numbers, and the fall was in neither.
//
// It opens the built page in real Safari (safaridriver, in an automation window of its own), at the size of his window,
// and does in it what he does: every print that the page lists, on the sphere, the plane and the hyperbolic plane, played
// at ×8 and dragged by a quick hand; and the views of his notes. Each is looked at twice:
//   live      on Safari's own clock: how many pictures a second were drawn, and how many were lost
//   stepped   on a clock that the tool turns, 1/60 s a frame: what a picture costs the script and the graphics chip
// A view passes with 57 pictures a second or more, and a picture's script and graphics under their budgets. What falls
// below is tried once more by itself, then named, with how far it fell and where it stood in the last good run
// (test/laptop-record.json).
//
//   npm run gate:laptop                        on the laptop itself
//   npm run gate:laptop -- --via <ssh name>    from another machine: the tree is sent there, and the run is made there
//   … --only scrolls,∗532                      the views whose name has one of these in it
//   … --builds <rev|file|here>,…               two builds or more in turn, case by case, and their numbers side by side
//   … --keep                                   a run in which all pass becomes the record
//   … --show                                   where each view's script goes, and what its long frames were doing
//   … --calls                                  the same, and which call of the graphics each of them waited in
//   … --list                                   the views, without a run
//
// Exit 0: all passed. 1: a view fell below. 3: not judged (no laptop answers, Safari refuses to be driven, somebody is at
// it, or the machine itself loses frames with nothing on the page). "Not judged" is never "passed".
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SafariDriverClient, activateSafariMac, buildSafariInitScript, resolveSafariDriverBin } from './bench-safari.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../..');
export const RECORD = path.join(ROOT, 'test', 'laptop-record.json');

/** His window in Safari on the laptop: the telemetry's `vp` of his notes of Sat 12 Dec 2026, 19:42 to 19:56. */
export const WINDOW = { width: 1625, height: 1033 };
/** What a view has to keep. The rate is his floor; the budgets leave a frame of 16.7 ms half empty, so that it holds. */
export const FLOOR = { fps: 57, scriptMs: 6, gpuMs: 9 };
const SIXTIETH = 1000 / 60;

// ---- what is looked at ------------------------------------------------------------------------------------------------

/** A surface of each kind that he has used most (the collector's hotspots, 6 to 12 Dec 2026), in the view its notes name. */
export const GROUNDS = [
  { kind: 'S', name: 'the sphere', sig: '*532', hash: 'k=*532&z=0.92' },
  { kind: 'E', name: 'the plane', sig: '632', hash: 'k=632' },
  { kind: 'H', name: 'the hyperbolic plane', sig: '3333', hash: 'k=3333' },
];

/** The views of his notes of Sat 12 Dec 2026, as the page gave their addresses. */
export const HIS = [
  { id: 'note-scrolls-*532', note: 'n-1212-195231', motions: ['drag', 'wheel'], hash: 'k=*532&print=scrolls&marks=0&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8' },
  { id: 'note-scrolls-532', note: 'n-1212-195231', motions: ['drag'], hash: 'k=532&print=scrolls&marks=0' },
  { id: 'note-clocks-532', note: 'n-1212-195231', motions: ['drag'], hash: 'k=532&print=clocks&marks=0' },
  { id: 'note-jets-*532', note: 'n-1212-194413', motions: ['play'], hash: 'k=*532&print=jets&v=0.7782301_-0.0131082_0.2933106_0.5551171&z=0.92&rate=8' },
  { id: 'note-voronoi-*532', note: 'n-1212-194902', motions: ['play'], hash: 'k=*532&print=chain&marks=0&v=-0.3083469_0.8248756_0.0883686_0.4655034&z=0.92&rate=8' },
];

/** Every print that the page lists on each ground, and his views: `listed` is what the page answered, by kind. */
export function casesOf(listed) {
  const out = HIS.map((c) => ({ ...c }));
  for (const g of GROUNDS) {
    for (const print of listed[g.kind] || []) out.push({ id: `${print}-${g.sig}`, ground: g.name, print, motions: ['play', 'drag'], hash: `${g.hash}&print=${print}&rate=8` });
  }
  return out;
}

/** The cases whose name has one of the words in it (∗ or * as he writes it). */
export const only = (cases, words) => (words.length ? cases.filter((c) => words.some((w) => c.id.toLowerCase().includes(w.replace(/∗/g, '*').toLowerCase()))) : cases);

// ---- in the page ------------------------------------------------------------------------------------------------------

// The hand, the same in both scripts: a quick circle about the picture's middle, so that it never leaves the picture, and a
// trackpad's swipes there and back (Safari sends them as wheel events). `at(ms)` moves the hand to where it is then.
const HAND = `
  const O = window.orbiflow, stage = document.getElementById('stage2');
  const pane = () => document.getElementById(stage.dataset.pane === '1' ? 'p2' : 'c2');
  const box = pane().getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, R = 0.22 * Math.min(box.width, box.height);
  const point = (type, x, y, down) => pane().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: down, pressure: down ? 0.5 : 0 }));
  const TURNS = 1.1;                                                             // (rounds a second: 1570 CSS px a second in his window, 26 a frame)
  const place = (ms) => { const a = -Math.PI / 2 + 2 * Math.PI * TURNS * ms / 1000; return [cx + R * Math.cos(a), cy + R * Math.sin(a)]; };
  const hands = {
    play: { start() { if (!(O.play() && O.play().kind === 'go')) O.goOn(true); }, at() {}, stop() { O.goOn(false); } },
    drag: { start() { const [x, y] = place(0); point('pointerdown', x, y, 1); }, at(ms) { const [x, y] = place(ms); point('pointermove', x, y, 1); }, stop(ms) { const [x, y] = place(ms); point('pointerup', x, y, 0); } },
    wheel: { start() { this.last = 0; }, at(ms) { const dt = Math.min(50, ms - this.last); this.last = ms; const v = 2.4 * Math.sin(2 * Math.PI * ms / 900); pane().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 0.35 * v * dt, deltaY: v * dt, deltaMode: 0, clientX: cx, clientY: cy })); }, stop() {} },
  };
`;

/** On Safari's own clock: the pictures drawn in each motion, and the time between them. */
const LIVE = `
const [cfg, done] = arguments;
(async () => {
  const say = (o) => done(JSON.stringify({ ...o, said: (window.__safariErrors || []).slice(0, 4) }));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const from = performance.now();
    while (!(window.orbiflow && window.orbiflow.state && window.orbiflow.perf && window.orbiflow.state().sig)) { if (performance.now() - from > 20000) return say({ ok: false, err: 'the page did not open' }); await sleep(30); }
    ${HAND}
    if (O.skipLog && O.skipLog.setPaused) O.skipLog.setPaused(true);
    await sleep(cfg.settleMs);
    const out = {};
    for (const motion of cfg.motions) {
      const hand = hands[motion], beats = [];
      if (O.sync && O.sync.reset) O.sync.reset();
      let t0 = 0, t1 = 0;
      hand.start();
      await new Promise((end) => {
        let first = 0;
        const beat = (t) => {
          if (!first) first = t;
          beats.push(t);
          hand.at(t - first);
          if (!t0 && t - first >= cfg.leadMs) t0 = t;
          if (t0 && t - t0 >= cfg.ms) { t1 = t; hand.stop(t - first); return void end(); }
          requestAnimationFrame(beat);
        };
        requestAnimationFrame(beat);
      });
      const frames = O.perf.ring(590).filter((f) => f.tRaf >= t0 - 1 && f.tRaf <= t1 + 1), sync = O.sync.get();
      out[motion] = {
        t: frames.map((f) => +(f.tRaf - t0).toFixed(2)), script: frames.map((f) => +f.scriptTotalMs.toFixed(2)), beats: beats.filter((t) => t >= t0 - 1).map((t) => +(t - t0).toFixed(2)),
        long: frames.map((f, i) => ({ at: Math.round(f.tRaf - t0), stood: i ? +(f.tRaf - frames[i - 1].tRaf).toFixed(0) : 0, by: i ? [frames[i - 1], f].map((g) => +g.scriptTotalMs.toFixed(0) + ' ms ' + Object.entries(g.stages).filter((s) => s[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, 3).map((s) => s[0] + ' ' + s[1].toFixed(0)).join(', ')) : [] })).filter((f) => f.stood >= 25).slice(0, 5),
        calls: (window.__calls || []).filter((c) => c[0] >= t0 - 1 && c[0] <= t1 + 1).slice(0, 8).map((c) => Math.round(c[0] - t0) + ' ms ' + c[1] + ' ' + Math.round(c[2]) + ' ms [' + c[3].slice(0, 90) + '] ' + c[4]),
        page: { skips: sync.skips, fps: sync.fpsLine, clockHz: sync.clockHz, every: sync.every, by: sync.by },
        stages: Object.entries(O.perf.summary(frames.length).stages).filter((s) => s[1].p95 > 0.3).sort((a, b) => b[1].p95 - a[1].p95).slice(0, 4).map(([k, s]) => [k, +s.p50.toFixed(2), +s.p95.toFixed(2)]),
      };
      await sleep(cfg.restMs);
    }
    const st = O.state(), cv = [...document.querySelectorAll('canvas')].map((c) => c.width * c.height), big = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    return say({ ok: true, motions: out, at: { sig: st.sig, print: st.print, chart: st.chart, quality: st.quality }, picture: big ? big.width + 'x' + big.height : '', screen: [screen.width, screen.height], listed: st.listed, build: String(window.__ORBIFLOW_BUILD__ || '') });
  } catch (e) { return say({ ok: false, err: String((e && e.stack) || e).slice(0, 400) }); }
})();
`;

/** On the tool's clock: what each picture of each motion costs the script, and how long the graphics chip is at it after that. */
const STEPPED = `
const [cfg, done] = arguments;
(async () => {
  const say = (o) => done(JSON.stringify({ ...o, said: (window.__safariErrors || []).slice(0, 4) }));
  try {
    const W = window.__w, F = 1000 / 60;
    for (let i = 0; i < 600 && !(window.orbiflow && window.orbiflow.state && window.orbiflow.perf && window.orbiflow.state().sig); i++) await W.frame(null);
    if (!(window.orbiflow && window.orbiflow.state)) return say({ ok: false, err: 'the page did not open' });
    ${HAND}
    if (O.skipLog && O.skipLog.setPaused) O.skipLog.setPaused(true);
    for (let i = 0; i < cfg.warm; i++) await W.frame(null);
    const still = [];
    for (let i = 0; i < 12; i++) { const a = W.real(); for (const gl of W.gls) { try { gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } catch {} } still.push(W.real() - a); }
    const out = {};
    for (const motion of cfg.motions) {
      const hand = hands[motion], script = [], gpu = [];
      hand.start();
      for (let f = 0; f < cfg.lead + cfg.frames; f++) {
        const on = f >= cfg.lead, r = await W.frame(() => hand.at(f * F), { externalGpuSync: on });
        if (on) { script.push(+(r[0] + r[1]).toFixed(2)); gpu.push(+r[2].toFixed(2)); }
      }
      hand.stop((cfg.lead + cfg.frames) * F);
      out[motion] = { script, gpu, stages: Object.entries(O.perf.summary(cfg.frames).stages).filter((s) => s[1].p95 > 0.3).sort((a, b) => b[1].p95 - a[1].p95).slice(0, 5).map(([k, s]) => [k, +s.p50.toFixed(2), +s.p95.toFixed(2)]) };
      for (let i = 0; i < cfg.rest; i++) await W.frame(null);
    }
    const cards = W.gls.length;
    for (const gl of W.gls) { try { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch {} }
    return say({ ok: true, motions: out, still, cards, build: String(window.__ORBIFLOW_BUILD__ || '') });
  } catch (e) { return say({ ok: false, err: String((e && e.stack) || e).slice(0, 400) }); }
})();
`;

// --calls: every call of WebGL and of a 2D canvas timed, to name the one a long frame waits in (it slows the page a little).
const CALLS = `(() => {
  const L = (window.__calls = []), now = window.__perfRealNow, MAKES = /^(createTexture|texImage2D|texStorage2D|generateMipmap|createFramebuffer|linkProgram|readPixels|getBufferSubData|renderbufferStorageMultisample|blitFramebuffer|invalidateFramebuffer|copyTex|deleteTexture|clear$|drawA)/;
  let made = {}, was = {};                                 // (what the card was asked to make since the last call that waited, and over the frame before it)
  const raf = window.requestAnimationFrame.bind(window); raf(function turn() { was = made; made = {}; raf(turn); });
  const wrap = (P, tag) => { for (const name of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, name); if (typeof d.value !== 'function' || name === 'constructor') continue; P[name] = function (...a) { if (MAKES.test(name)) { const k = name === 'texImage2D' && a.length < 9 ? 'texImage2D of a canvas' : name; made[k] = (made[k] || 0) + 1; } const t = now(), r = d.value.apply(this, a), ms = now() - t; if (ms >= 3) { L.push([performance.now(), tag + name, ms, (new Error().stack || '').split('\\n').slice(1, 8).map((x) => x.replace(/@.*$/, '')).join(' < '), Object.entries(made).map((e) => e[0] + ' ' + e[1]).join(', ') + ' (the frame before: ' + Object.entries(was).map((e) => e[0] + ' ' + e[1]).join(', ') + ')']); if (L.length > 400) L.shift(); } return r; }; } };
  wrap(WebGL2RenderingContext.prototype, 'gl.'); wrap(CanvasRenderingContext2D.prototype, '2d.');
})();`;

// A page with nothing of ours on it: one drawing of a known size in every frame. What Safari loses here the machine loses,
// and how long the drawing takes is how fast the graphics chip is at this moment.
const BLANK = `<!doctype html><meta charset="utf-8"><title>blank</title><body style="margin:0;background:#101418"><canvas id="c" style="width:100vw;height:100vh;display:block"></canvas><script>
const c = document.getElementById('c'), dpr = devicePixelRatio || 1; c.width = innerWidth * dpr; c.height = innerHeight * dpr;
const gl = c.getContext('webgl2', { alpha: false, antialias: false }), p = gl.createProgram();
const add = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); };
add(gl.VERTEX_SHADER, '#version 300 es\\nvoid main(){vec2 q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(q,0.,1.);}');
add(gl.FRAGMENT_SHADER, '#version 300 es\\nprecision highp float;uniform float t;out vec4 o;void main(){vec2 z=gl_FragCoord.xy*.001;float s=0.;for(int i=0;i<60;i++){z=vec2(sin(z.y*1.7+t),cos(z.x*1.3-t))+z*.3;s+=z.x*z.y;}o=vec4(vec3(.1+.02*s),1.);}');
gl.linkProgram(p); gl.useProgram(p); const at = gl.getUniformLocation(p, 't'); gl.viewport(0, 0, c.width, c.height);
window.draw = (t) => { gl.uniform1f(at, t * .001); gl.drawArrays(gl.TRIANGLES, 0, 3); }; window.gl = gl;
</script>`;
const BLANK_RUN = `
const [cfg, done] = arguments;
(async () => {
  const beats = [];
  await new Promise((end) => { let first = 0; const beat = (t) => { if (!first) first = t; beats.push(t - first); draw(t); if (t - first >= cfg.ms) return void end(); requestAnimationFrame(beat); }; requestAnimationFrame(beat); });
  const px = new Uint8Array(4), load = [];
  gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (let i = 0; i < 24; i++) { const a = performance.now(); draw(i * 16); gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); load.push(performance.now() - a); }
  done(JSON.stringify({ ok: true, beats, load, size: [innerWidth, innerHeight], dpr: devicePixelRatio, screen: [screen.width, screen.height] }));
})();
`;

// ---- the numbers ------------------------------------------------------------------------------------------------------

const sorted = (xs) => xs.filter(Number.isFinite).sort((a, b) => a - b);
export const at = (xs, p) => { const s = sorted(xs); return s.length ? s[Math.max(0, Math.min(s.length - 1, Math.ceil(s.length * p) - 1))] : NaN; };
export const median = (xs) => at(xs, 0.5);
const round = (x, k = 10) => (Number.isFinite(x) ? Math.round(x * k) / k : null);

/** The time between two refreshes, of the rates that screens have the one nearest to the middle gap (Safari rounds its times to whole milliseconds). */
export function beatOf(beats) {
  const gap = median(beats.slice(1).map((t, i) => t - beats[i]));
  return 1000 / [48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240].reduce((a, b) => (Math.abs(1000 / b - gap) < Math.abs(1000 / a - gap) ? b : a));
}

/**
 * The pictures of a stretch by the times of their frames: the rate, and the pictures lost of the sixty a second that were
 * due (a picture that stood 25 ms has lost half of one). Both come from the first picture to the last, so it does not
 * matter how late in its frame each of them began.
 */
export function ratesOf(t) {
  const n = t.length - 1, span = n > 0 ? t[n] - t[0] : 0;
  if (!(span > 0)) return { pictures: t.length, fps: 0, lost: 0, per1000: 1000, longest: 0 };
  const due = span / SIXTIETH, lost = Math.max(0, due - n), gaps = t.slice(1).map((x, i) => x - t[i]);
  return { pictures: t.length, fps: round((1000 * n) / span), lost: round(lost), per1000: round((1000 * lost) / due), longest: round(Math.max(...gaps)) };
}

/** One view's two looks as the numbers it is judged by: the worst of its motions, and each by itself. */
export function numbersOf(live, stepped) {
  const by = {};
  for (const [m, r] of Object.entries((live && live.motions) || {})) by[m] = { ...ratesOf(r.t), pageSkips: r.page.skips, liveScriptMs: round(at(r.script, 0.95)) };
  for (const [m, r] of Object.entries((stepped && stepped.motions) || {})) by[m] = { ...by[m], scriptMs: round(median(r.script)), script95: round(at(r.script, 0.95)), gpuMs: round(Math.max(0, median(r.gpu) - median(stepped.still))), gpu95: round(Math.max(0, at(r.gpu, 0.95) - median(stepped.still))) };
  const all = Object.values(by), worst = (k, pick) => { const v = all.map((x) => x[k]).filter(Number.isFinite); return v.length ? pick(...v) : null; };
  return { fps: worst('fps', Math.min), per1000: worst('per1000', Math.max), scriptMs: worst('scriptMs', Math.max), gpuMs: worst('gpuMs', Math.max), by };
}

/**
 * What of a view's numbers falls below the floor: a list of sentences, empty where it passes. `noise`: how much slower the
 * chip and the script are now than they were at the record, by the blank page (1: the same), and how many pictures a
 * second the blank page lost: a machine that is slower at this moment does not fail a view by that.
 */
export function fallsOf(n, { floor = FLOOR, noise = { gpu: 1, fps: 0 }, was = null } = {}) {
  const out = [], than = (k, unit) => (was && Number.isFinite(was[k]) ? `, ${was[k]}${unit} in the last good run` : '');
  if (Number.isFinite(n.fps) && n.fps < floor.fps - noise.fps) out.push(`${n.fps} pictures a second, ${round(floor.fps - n.fps)} under ${floor.fps}${than('fps', '')}`);
  if (Number.isFinite(n.scriptMs) && n.scriptMs > floor.scriptMs) out.push(`${n.scriptMs} ms of script a picture, ${round(n.scriptMs - floor.scriptMs)} over ${floor.scriptMs}${than('scriptMs', ' ms')}`);
  if (Number.isFinite(n.gpuMs) && n.gpuMs > floor.gpuMs * noise.gpu) out.push(`${n.gpuMs} ms of the graphics chip a picture, ${round(n.gpuMs - floor.gpuMs)} over ${floor.gpuMs}${than('gpuMs', ' ms')}`);
  return out;
}

// ---- the run ----------------------------------------------------------------------------------------------------------

/** A built page: a file, or a commit whose docs/index.html is taken (or of the commit after it that stamped it). */
export function buildOf(spec, root = ROOT) {
  if (!spec || spec === 'here') return { name: 'this tree', html: fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8') };
  if (/\.html$/.test(spec) && fs.existsSync(spec)) return { name: path.basename(spec, '.html'), html: fs.readFileSync(spec, 'utf8') };
  return { name: spec, html: execFileSync('git', ['-C', root, 'show', `${spec}:docs/index.html`], { encoding: 'utf8', maxBuffer: 64e6 }) };
}
export const stampOf = (html) => (/__ORBIFLOW_BUILD__\s*=\s*["']([^"']+)["']/.exec(html) || [])[1] || '';

/** /b0/ … the builds as GitHub Pages serves them (a clock of whole milliseconds); /i0/ … alone in their window, with a fine clock, and the tool's script for the stepped look. */
function serve(builds, calls = false) {
  const isolated = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' };
  const withInit = (html, stepped) => html.replace(/<head([^>]*)>/i, (m) => `${m}\n<script>${buildSafariInitScript({ stepped }).replace(/<\/script/gi, '<\\/script')}${calls ? CALLS : ''}</script>\n`);
  const pages = new Map([['/blank.html', [BLANK, isolated]]]);
  builds.forEach((b, i) => { pages.set(`/b${i}/`, [withInit(b.html, false), {}]); pages.set(`/i${i}/`, [withInit(b.html, true), isolated]); });
  const server = http.createServer((req, res) => {
    const hit = pages.get(new URL(req.url, 'http://127.0.0.1').pathname);
    if (!hit) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...hit[1] });
    res.end(hit[0]);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, close: () => { server.close(); server.closeAllConnections?.(); } })));
}

export class NotJudged extends Error {}

/**
 * The views in Safari, build by build in turn. `opts`: { builds: [{ name, html }], words, window, ms, rounds, live, stepped, log }.
 * Gives { rows: [{ id, build, round, n }], machine: { lost, loadMs }, screen }. Throws NotJudged where Safari cannot be had.
 */
export async function measure({ builds, show = false, calls = false, words = [], window: win = WINDOW, ms = 1500, rounds = 1, live = true, stepped = true, cases: given = null, log = () => {}, retry = false, driver: driverPath = '' } = {}) {
  if (process.platform !== 'darwin') throw new NotJudged('this is no Mac: there is no Safari here');
  const srv = await serve(builds, calls), safari = new SafariDriverClient(resolveSafariDriverBin(driverPath));
  const rows = [], machine = { lost: [], loadMs: [] };
  let screen = null, listed = null;
  const stop = async () => { await safari.close(); srv.close(); };
  const onSignal = async () => { await stop(); process.exit(130); };
  process.once('SIGINT', onSignal); process.once('SIGTERM', onSignal);
  const awake = spawn('caffeinate', ['-d', '-i', '-w', String(process.pid)], { stdio: 'ignore' });
  try {
    try { spawnSync('caffeinate', ['-u', '-t', '2'], { timeout: 4000 }); await safari.start(); } catch (e) { throw new NotJudged(`Safari cannot be driven here: ${String(e.message).split('\n')[0]}`); }
    const ask = async (script, cfg) => { const r = await safari.execAsync(script, [cfg]); return typeof r === 'string' ? JSON.parse(r) : r; };
    await safari.navigate(`${srv.url}/blank.html?first`);
    const got = await safari.setViewport(win.width, win.height);
    const blank = async () => {
      await safari.navigate(`${srv.url}/blank.html?${crypto.randomBytes(3).toString('hex')}`);
      activateSafariMac();
      const r = await ask(BLANK_RUN, { ms: 1200 }), span = r.beats[r.beats.length - 1], beat = beatOf(r.beats);
      machine.lost.push(round(Math.max(0, span / beat - (r.beats.length - 1)), 10)); machine.loadMs.push(round(median(r.load), 100));
      screen = { width: r.size[0], height: r.size[1], dpr: r.dpr, display: r.screen, beatMs: round(beat, 100) };
      return r;
    };
    await blank();
    if (got && (screen.width !== win.width || screen.height !== win.height)) log(`(the window is ${screen.width}×${screen.height}, where ${win.width}×${win.height} was asked for: the display here is ${screen.display.join('×')})`);
    const look = async (c, b, what) => {
      const url = `${srv.url}/${what === 'live' ? 'b' : 'i'}${b}/?r=${crypto.randomBytes(3).toString('hex')}#${c.hash}`;
      await safari.navigate(url);
      activateSafariMac();
      return what === 'live' ? ask(LIVE, { motions: c.motions, settleMs: 600, leadMs: 400, ms, restMs: 200 }) : ask(STEPPED, { motions: c.motions, warm: 40, lead: 12, frames: 36, rest: 6 });
    };
    // what the page itself lists, on each ground
    let cases = given;
    if (!cases) {
      listed = {};
      for (const g of GROUNDS) {
        await safari.navigate(`${srv.url}/b${builds.length - 1}/?r=${crypto.randomBytes(3).toString('hex')}#${g.hash}`);
        const r = await ask(LIVE, { motions: [], settleMs: 0, leadMs: 0, ms: 0, restMs: 0 });
        if (!r.ok) throw new Error(`${g.sig}: ${r.err}`);
        listed[g.kind] = r.listed;
      }
      cases = only(casesOf(listed), words);
    }
    for (let round = 1; round <= rounds; round++) {
      for (const c of cases) {
        for (let k = 0; k < builds.length; k++) {
          const b = (k + round - 1) % builds.length;               // (the other one first in every second round)
          const a = live ? await look(c, b, 'live') : null, s = stepped ? await look(c, b, 'stepped') : null;
          const bad = [a, s].find((r) => r && !r.ok), said = [...((a && a.said) || []), ...((s && s.said) || [])];
          const row = { id: c.id, build: b, round, n: numbersOf(a, s), err: bad ? bad.err : '', said, picture: a && a.picture, at: a && a.at, raw: { live: a && a.motions, stepped: s && s.motions } };
          rows.push(row);
          log(lineOf(row, builds));
          if (show || fallsOf(row.n).length) log(`    ${stagesOf(row.raw)}`);
        }
      }
    }
    await blank();
    try { await safari.navigate('about:blank'); } catch { /* the session ends anyway */ }
  } finally {
    process.off('SIGINT', onSignal); process.off('SIGTERM', onSignal);
    awake.kill('SIGTERM');
    await stop();
  }
  return { rows, machine, screen, listed };
}

const pad = (x, n) => String(x ?? '-').padStart(n);
/** Where the script of a slow view goes, by the page's own stages. */
const stagesOf = (raw) => Object.entries({ ...((raw && raw.live) || {}) }).map(([m, r]) => `${m} live ${r.stages.map((s) => s.join(' ')).join(', ')}${(r.long || []).map((l) => `; at ${l.at} ms one stood ${l.stood} ms: ${l.by.join(' then ')}`).join('')}${(r.calls || []).length ? `\n      ${r.calls.join('\n      ')}` : ''}`).concat(Object.entries((raw && raw.stepped) || {}).map(([m, r]) => `${m} stepped ${r.stages.map((s) => s.join(' ')).join(', ')}`)).join(' | ');
export function lineOf(row, builds) {
  const n = row.n, parts = Object.entries(n.by).map(([m, v]) => `${m} ${pad(v.fps, 5)} fps ${pad(v.per1000, 5)}/1000 lost, longest ${pad(v.longest, 5)}, script ${pad(v.scriptMs, 5)}/${pad(v.script95, 5)}, card ${pad(v.gpuMs, 5)}/${pad(v.gpu95, 5)} (page: ${pad(v.pageSkips, 2)} skips)`);
  return `${row.id.padEnd(20)} ${builds.length > 1 ? `${builds[row.build].name.slice(0, 10).padEnd(10)} ` : ''}${row.err ? `ERROR ${row.err}` : parts.join(' | ')}${row.said && row.said.length ? ` SAID ${row.said[0].slice(0, 160)}` : ''}`;
}

/** The numbers of a case over the rounds: the median of each. */
export function middle(rows) {
  const ks = ['fps', 'per1000', 'scriptMs', 'gpuMs'], n = {};
  for (const k of ks) { const v = rows.map((r) => r.n[k]).filter(Number.isFinite); n[k] = v.length ? round(median(v)) : null; }
  return n;
}

// ---- the command ------------------------------------------------------------------------------------------------------

export function parseArgs(argv) {
  const o = { builds: [], words: [], rounds: 1, window: WINDOW, ms: 1500, via: '', keep: false, list: false, show: false, calls: false, live: true, stepped: true, out: '', record: RECORD, help: false };
  const list = (t) => String(t || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--gate') continue;                             // (bench-safari.mjs hands its arguments on)
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '--builds' || a === '--build') o.builds = list(argv[++i]);
    else if (a === '--only') o.words = list(argv[++i]);
    else if (a === '--rounds') o.rounds = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--ms') o.ms = Math.max(300, Number(argv[++i]) || 1500);
    else if (a === '--window') { const m = /^(\d+)x(\d+)$/.exec(argv[++i] || ''); if (!m) throw new Error('--window is WIDTHxHEIGHT'); o.window = { width: +m[1], height: +m[2] }; }
    else if (a === '--via') o.via = argv[++i] || '';
    else if (a === '--out') o.out = path.resolve(argv[++i] || '');
    else if (a === '--record') o.record = path.resolve(argv[++i] || '');
    else if (a === '--keep') o.keep = true;
    else if (a === '--list') o.list = true;
    else if (a === '--show') o.show = true;
    else if (a === '--calls') o.calls = o.show = true;
    else if (a === '--no-live') o.live = false;
    else if (a === '--no-stepped') o.stepped = false;
    else throw new Error(`unknown argument ${a} (npm run gate:laptop -- --help)`);
  }
  return o;
}

export async function main(argv) {
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  if (o.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 30).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); return 0; }
  const builds = (o.builds.length ? o.builds : ['']).map((b) => buildOf(b));
  const t0 = Date.now();
  let r;
  try {
    r = await measure({ builds, show: o.show, calls: o.calls, words: o.words, window: o.window, ms: o.ms, rounds: o.rounds, live: o.live, stepped: o.stepped, log: (l) => console.log(l) });
  } catch (e) {
    if (e instanceof NotJudged) { console.log(`NOT JUDGED: ${e.message}`); return 3; }
    throw e;
  }
  console.log(`the machine: ${r.machine.lost.join(' and ')} beats lost with nothing on the page, its drawing ${r.machine.loadMs.join(' and ')} ms; window ${r.screen.width}×${r.screen.height}@${r.screen.dpr}, a beat of ${r.screen.beatMs} ms; ${Math.round((Date.now() - t0) / 1000)} s`);
  if (o.out) { fs.mkdirSync(path.dirname(o.out), { recursive: true }); fs.writeFileSync(o.out, JSON.stringify({ builds: builds.map((b) => ({ name: b.name, stamp: stampOf(b.html) })), ...r }, null, 1)); }
  return 0;
}

const isMain = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) process.exitCode = await main(process.argv.slice(2));
