#!/usr/bin/env node
// first-draws.mjs — the first seconds of a visit in a real browser on this Mac's own card, which has met none of the page's programs: when the first picture comes, how long the pictures after it stand, and what each program's first draw takes,
// beside the page's links and by itself.
//
// Why: on a Mac, an iPad and an iPhone what a program draws with is built at its first draw by Metal's compiler, by the same few hands that link the others, and the browser puts its pictures on the screen behind it. Ten first visits from iPhones in the week before
// Wed 30 Dec 2026 lost 70 to 240 pictures each in their first seven seconds, with a stand of 0.3 to 0.9 s among them. The system keeps what it has built, whatever browser or address it was for, so a page is new to it once. Here every text gets a branch that is
// never taken, with a number of its own in it.
//
//   node tools/first-draws.mjs <folder> [<another> …]   a built page, with what lies beside it (node tools/build.mjs --out-dir <folder>); of several each visit is made by turns, so that all have the same load beside them
//     --address '#k=…'     a view, as often as wanted; the page's own opening without one
//     --visits <n>         so many visits of each (5)
//     --browser webkit     this Mac's own WebKit (default), which is an iPhone's and an iPad's too; chrome: Chrome, as on his laptop
//     --device <id>        iphone (WebKit's default), laptop (Chrome's), …: tools/lib/devices.mjs
//     --seconds <n>        so long after the first picture (6)
//     --back               somebody who was here before with another build: the page knows how the card links, and every text is new to the card
//     --known              the texts as they are: a system that has them, from the second visit on
//     --press '<selector>@<ms>'   a finger's press, so long after the first picture, as often as wanted: how long until the canvas that it brings has its picture, and how many pictures were lost from then on. Of a slider: a slide of a third of a second; of '#k=…': that address
//     --each               waits for the card before and after each first draw, and says what it took beside so many links; then the same programs one by one in an empty page
//     --out <file>         the whole account
//
// What it cannot say. An M4 has ten hands at its compiler, an iPhone fewer, and other browsers on this Mac use the same ones: a visit is worth little by itself. The view of WebKit is off the screen, and shows some 25 pictures a second: what is counted is what
// stands longer than that. The first picture is the first on a canvas in the window that the card paints: of the Clocks, the Scrolls and Draw, which a 2D canvas paints until their own painter is there, there is none here. And a press here is an event that a script makes. The page played on a stand-in card, which says who asked for each program: tools/cold-opening.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { serve } from './lib/serve.mjs';
import { contextOf, DEVICES } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { openWebKit, whyNoWebKit } from './lib/webkit.mjs';

const USAGE = "usage: node tools/first-draws.mjs <folder> [<another> …] [--address '#k=…'] [--visits 5] [--browser webkit|chrome] [--device ID] [--seconds 6] [--back] [--known] [--press '<selector>@<ms>'] [--each] [--out FILE]";
const opt = { address: [], visits: 5, browser: 'webkit', device: '', seconds: 6, back: false, known: false, press: [], each: false, out: '' }, folders = [], argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const name = argv[i].replace(/^--/, '');
  if (!argv[i].startsWith('--')) folders.push(path.resolve(argv[i]));
  else if (!(name in opt)) { console.error(`first-draws: what is ${argv[i]}?\n${USAGE}`); process.exit(2); }
  else if (typeof opt[name] === 'boolean') opt[name] = true;
  else if (Array.isArray(opt[name])) opt[name].push(argv[++i]);
  else opt[name] = typeof opt[name] === 'number' ? Number(argv[++i]) : argv[++i];
}
if (!folders.length || !/^(?:webkit|chrome)$/.test(opt.browser)) { console.error(USAGE); process.exit(2); }
if (opt.browser === 'webkit' && whyNoWebKit()) { console.error(`first-draws: no WebKit here: ${whyNoWebKit()}`); process.exit(2); }

/** A stranger's phone, of the size and by the name that the visits had which this was made for. None of his: tools/lib/devices.mjs has those. */
const IPHONE = { id: 'iphone', viewport: { width: 420, height: 595 }, dpr: 3, touch: true, engine: 'webkit', agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1' };
const device = [IPHONE, ...DEVICES].find((d) => d.id === (opt.device || (opt.browser === 'webkit' ? 'iphone' : 'laptop')));
if (!device) { console.error(`first-draws: no such device: ${opt.device}`); process.exit(2); }
const presses = opt.press.map((text) => { const [, on, after] = /^(.*)@(\d+)$/.exec(text) ?? []; return { on, after: Number(after) }; });
/** So long between two beats is a stand, ms: this view of WebKit shows one in some 40. */
const STAND = 60;

// ---------------------------------------------------------------------------------------------- in the page, before its own script

/** `salt`: the number that is written into the texts, '' for none; `isEach`: the card is waited for round each first draw; `back`: what the browser has kept of an earlier visit, or null. */
function inPage({ salt, isEach, back, presses }) {
  if (back) try { localStorage.setItem('orbiflow.card', JSON.stringify({ browser: navigator.userAgent, met: back })); } catch { /* it keeps nothing */ }
  const P = WebGL2RenderingContext.prototype, was = {}, now = () => performance.now(), it = (window.__first = { beats: [], links: [], draws: [], waits: [], firstAt: 0, shown: [], pressed: [] });
  const over = (name, f) => { was[name] = P[name]; P[name] = f; }, COMPLETION = 0x91b1, MAIN = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
  requestAnimationFrame(function beat() { it.beats.push(now()); requestAnimationFrame(beat); });
  const kindOf = new WeakMap(), textOf = new WeakMap(), of = new WeakMap(), linkOf = new WeakMap(), stateOf = new WeakMap(), formatOf = new WeakMap(), hung = new WeakMap(), sets = new WeakMap();
  const state = (gl) => { if (!stateOf.has(gl)) stateOf.set(gl, { program: null, target: null, tex: null, buffer: null, isLaid: false, how: ['', ''], port: [0, 0], box: [0, 0], isClipped: false }); return stateOf.get(gl); };
  over('createShader', function (kind) { const s = was.createShader.call(this, kind); if (s) kindOf.set(s, kind); return s; });
  over('shaderSource', function (s, text) {
    const isInk = kindOf.get(s) === this.FRAGMENT_SHADER;
    textOf.set(s, text);
    was.shaderSource.call(this, s, salt ? text.replace(MAIN, (m) => (isInk ? `${m} if (gl_FragCoord.x < -${salt}.5) discard; ` : `${m} if (gl_VertexID == -${salt}) { gl_Position = vec4(0.0); return; } `)) : text);
  });
  over('attachShader', function (p, s) { const o = of.get(p) || {}; o[kindOf.get(s) === this.FRAGMENT_SHADER ? 'fs' : 'vs'] = textOf.get(s) || ''; of.set(p, o); was.attachShader.call(this, p, s); });
  over('linkProgram', function (p) { const o = of.get(p) || {}, link = { at: now(), size: (o.fs || '').length, done: 0, gl: this, p }; it.links.push(link); linkOf.set(p, link); was.linkProgram.call(this, p); });
  // (what the page itself hears of a program; nothing more is asked here, but round each first draw)
  over('getProgramParameter', function (p, what) { const from = now(), r = was.getProgramParameter.call(this, p, what), ms = now() - from, link = linkOf.get(p); if (what === COMPLETION && r && link && !link.done) link.done = now(); if (ms > 4) it.waits.push({ at: from, ms, asked: 'a program' }); return r; });
  for (const name of ['checkFramebufferStatus', 'getError', 'getUniformBlockIndex', 'clientWaitSync', 'getBufferSubData', 'readPixels', 'finish']) over(name, function (...a) { const from = now(), r = was[name].apply(this, a), ms = now() - from; if (ms > 4) it.waits.push({ at: from, ms, asked: name }); return r; });
  const isGoing = (link) => { if (!link.done && was.getProgramParameter.call(link.gl, link.p, COMPLETION)) link.done = now(); return !link.done; };
  // ---- into what kind of picture it draws, by what the page has told the context
  const hear = (name, note) => over(name, function (...a) { note(state(this), a, this); return was[name].apply(this, a); });
  hear('useProgram', (s, [p]) => { s.program = p; });
  hear('bindTexture', (s, [, t]) => { s.tex = t; });
  hear('bindRenderbuffer', (s, [, b]) => { s.buffer = b; });
  for (const name of ['texImage2D', 'texImage3D', 'texStorage2D', 'texStorage3D']) hear(name, (s, [, , format]) => { if (s.tex) formatOf.set(s.tex, format); });
  hear('renderbufferStorage', (s, [, format]) => { if (s.buffer) formatOf.set(s.buffer, format); });
  hear('renderbufferStorageMultisample', (s, [, many, format]) => { if (s.buffer) formatOf.set(s.buffer, `${format}*${many}`); });
  hear('bindFramebuffer', (s, [where, f], gl) => { if (where !== gl.READ_FRAMEBUFFER) s.target = f; });
  const hang = (s, where, thing) => { if (s.target) hung.set(s.target, (hung.get(s.target) || new Map()).set(where, thing)); };
  hear('framebufferTexture2D', (s, [, where, , t]) => hang(s, where, t));
  hear('framebufferTextureLayer', (s, [, where, t]) => hang(s, where, t));
  hear('framebufferRenderbuffer', (s, [, where, , b]) => hang(s, where, b));
  const NAMES = {}; for (const name of ['RGBA8', 'SRGB8_ALPHA8', 'RGBA16F', 'RG16F', 'R16F', 'RGBA32F', 'RG32F', 'R8', 'RGBA']) NAMES[P[name]] = name;
  const formats = (s) => (s.target ? [...(hung.get(s.target) || new Map())].sort(([a], [b]) => a - b).map(([, thing]) => { const f = formatOf.get(thing); return NAMES[f] ?? String(f); }).join('+') : 'canvas');
  for (const [name, on] of [['enable', true], ['disable', false]]) hear(name, (s, [what], gl) => { if (what === gl.BLEND) s.isLaid = on; if (what === gl.SCISSOR_TEST) s.isClipped = on; });
  for (const [name, part] of [['blendFunc', 0], ['blendFuncSeparate', 0], ['blendEquation', 1]]) hear(name, (s, a) => { s.how[part] = a.join(); });
  hear('viewport', (s, [, , w, h]) => { s.port = [w, h]; });
  hear('scissor', (s, [, , w, h]) => { s.box = [w, h]; });
  // ---- the draws
  const px = new Uint8Array(4), through = (gl) => {
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), pack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    if (read) was.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, null); if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    was.finish.call(gl); was.readPixels.call(gl, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (read) was.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, read); if (pack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
  };
  const nameOf = (canvas) => String(canvas.className ?? '').split(' ')[0] || canvas.id || 'a canvas of its own';
  /** Is it in the window? (With the Surface in front the pane that gives it its ink stands beside the window, as large as ever, and until Wed 30 Dec 2026, 19:00, its picture passed for the first one here: the figure had come up to 1.2 s later, and this tool said sooner.) */
  const isInSight = (canvas) => { const { width, height, left, right, top, bottom } = canvas.getBoundingClientRect(); return width > 0 && height > 0 && right > 0 && left < innerWidth && bottom > 0 && top < innerHeight; };
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const draw = P[name];
    P[name] = function (...a) {
      const s = state(this), o = of.get(s.program);
      if (!s.target && s.port[0] * s.port[1] > 40000 && !(s.isClipped && s.box[0] * s.box[1] < 40000)) {
        const canvas = nameOf(this.canvas), at = now();
        if (!it.shown.some((x) => x.canvas === canvas && x.act === it.pressed.length) && isInSight(this.canvas)) {
          it.shown.push({ canvas, at, act: it.pressed.length });
          // (the pane's own, or the figure's where that is in front)
          if (!it.firstAt && /^(?:fluid|chain|waves|c3)/.test(canvas)) { it.firstAt = at; for (const { on, after } of presses) setTimeout(press, after, on); }
        }
      }
      if (!o) return draw.apply(this, a);
      const into = formats(s), key = `${into}${s.isLaid ? ` ${s.how.join(' ')}` : ''}`;
      if (!sets.has(s.program)) sets.set(s.program, new Set());
      const seen = sets.get(s.program);
      if (seen.has(key)) return draw.apply(this, a);
      seen.add(key);
      const one = { at: now(), size: o.fs.length, into, isLaid: s.isLaid, how: s.how[0], n: seen.size, canvas: nameOf(this.canvas), linkedAt: linkOf.get(s.program)?.at ?? 0, beside: it.links.filter(isEach ? isGoing : (l) => !l.done).length, words: [...o.fs.matchAll(/uniform\s+(?:highp |mediump )?\w+\s+(\w+)/g)].slice(0, 3).map((m) => m[1]).join(' ') };
      it.draws.push(one);
      if (!isEach) return draw.apply(this, a);
      through(this);
      const from = now(); draw.apply(this, a); through(this); one.ms = now() - from;
      Object.assign(one, { vs: o.vs, fs: o.fs });
      const again = now(); draw.apply(this, a); through(this); one.again = now() - again;
    };
  }
  /** A finger on a key: down, up, and its click. On a slider: from where it stands, a hundredth of its way with each picture. */
  function press(on) {
    if (on.startsWith('#k=')) { it.pressed.push({ on, at: now(), isThere: true }); location.hash = on; return; }
    const el = document.querySelector(on), box = el?.getBoundingClientRect(), more = { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: box ? box.x + box.width / 2 : 0, clientY: box ? box.y + box.height / 2 : 0 };
    it.pressed.push({ on, at: now(), isThere: !!el });
    if (!el) return;
    if (el.type === 'range') {
      const step = (Number(el.max) - Number(el.min)) / 100, from = now();
      el.dispatchEvent(new PointerEvent('pointerdown', more));
      const slide = () => { const isLast = now() - from > 340; el.value = String(Number(el.value) + step); el.dispatchEvent(new Event(isLast ? 'change' : 'input', { bubbles: true })); if (isLast) el.dispatchEvent(new PointerEvent('pointerup', more)); else setTimeout(slide, 17); };
      slide();
      return;
    }
    el.dispatchEvent(new PointerEvent('pointerdown', more)); el.dispatchEvent(new PointerEvent('pointerup', more)); el.click();
  }
}

/** Each of those programs by itself in an empty page, new to the system there too: its first draw into each kind of picture, with nothing else at the compiler. */
async function alone({ list, salt }) {
  const gl = document.getElementById('c').getContext('webgl2'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), px = new Uint8Array(4), made = new Map(), out = [], MAIN = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('KHR_parallel_shader_compile'); gl.bindVertexArray(gl.createVertexArray());
  const end = () => { gl.finish(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const shader = (type, text, more) => { const s = gl.createShader(type); gl.shaderSource(s, text.replace(MAIN, (m) => `${m} ${more}`)); gl.compileShader(s); return s; };
  for (const { vs, fs, into, isLaid } of list) {
    let p = made.get(vs + fs), linked = 0;
    if (!p) {
      p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs, `if (gl_VertexID == -${salt}) { gl_Position = vec4(0.0); return; }`)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs, `if (gl_FragCoord.x < -${salt}.5) discard;`));
      const from = performance.now(); gl.linkProgram(p); gl.flush(); while (!gl.getProgramParameter(p, 0x91b1)) await wait(2);
      linked = performance.now() - from; made.set(vs + fs, p);
    }
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { out.push({ ms: NaN, linked }); continue; }
    await wait(30);
    let target = null;
    if (into !== 'canvas') {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target = gl.createFramebuffer());
      const at = into.split('+').map((format, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl[format] && format !== 'RGBA' ? gl[format] : gl.RGBA8, 16, 16); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return gl.COLOR_ATTACHMENT0 + i; });
      gl.drawBuffers(at);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, 1, 1); if (isLaid) gl.enable(gl.BLEND); else gl.disable(gl.BLEND); gl.useProgram(p);
    // (a picture for each of its samplers, of its own kind and in a place of its own, and a buffer for each of its blocks: else the draw is refused)
    let unit = 0;
    for (let i = 0, many = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < many; i++) {
      const u = gl.getActiveUniform(p, i), kind = { [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_2D_ARRAY]: gl.TEXTURE_2D_ARRAY, [gl.SAMPLER_CUBE]: gl.TEXTURE_CUBE_MAP }[u.type];
      if (!kind) continue;
      const units = Array.from({ length: u.size }, () => unit++); gl.uniform1iv(gl.getUniformLocation(p, u.name), units);
      for (const n of units) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(kind, gl.createTexture()); if (kind === gl.TEXTURE_2D_ARRAY) gl.texStorage3D(kind, 1, gl.RGBA8, 1, 1, 1); else gl.texStorage2D(kind, 1, gl.RGBA8, 1, 1); gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.NEAREST); }
    }
    gl.activeTexture(gl.TEXTURE0 + Math.min(unit, 15));
    for (let i = 0, many = gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS); i < many; i++) { gl.bindBuffer(gl.UNIFORM_BUFFER, gl.createBuffer()); const size = gl.getActiveUniformBlockParameter(p, i, gl.UNIFORM_BLOCK_DATA_SIZE), b = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, b); gl.bufferData(gl.UNIFORM_BUFFER, size, gl.STATIC_DRAW); gl.uniformBlockBinding(p, i, i); gl.bindBufferBase(gl.UNIFORM_BUFFER, i, b); }
    end(); gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const from = performance.now(); gl.drawArrays(gl.TRIANGLES, 0, 3); end(); out.push({ ms: performance.now() - from, linked, error: gl.getError() });
    if (target) gl.deleteFramebuffer(target);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------- the visits

const HEAD = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }, TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
let given = null;                              // (what the page that is asked for next is given: { folder, args })
const { server, origin } = await serve((req, res) => {
  const at = decodeURIComponent(req.url.split('?')[0]);
  if (at === '/alone') { res.writeHead(200, { ...HEAD, 'Content-Type': TYPES['.html'] }); res.end('<!doctype html><title>alone</title><canvas id="c" width="64" height="64"></canvas>'); return; }
  const file = path.join(given.folder, at === '/' ? 'index.html' : at);
  if (!file.startsWith(given.folder) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, HEAD); res.end(); return; }
  res.writeHead(200, { ...HEAD, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(at === '/' || at === '/index.html' ? fs.readFileSync(file, 'utf8').replace(/<head>/i, (m) => `${m}<script>(${inPage})(${JSON.stringify(given.args)});</script>`) : fs.readFileSync(file));
});
const isWebKit = opt.browser === 'webkit', { chromium } = isWebKit ? {} : await loadPlaywright();
const browser = isWebKit ? null : await chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
/** A browser that has kept nothing. */
async function open() {
  if (isWebKit) return openWebKit({ width: device.viewport.width, height: device.viewport.height, dpr: device.dpr, touch: device.touch, ...(device.agent && { agent: device.agent }) });
  const context = await browser.newContext(contextOf(device)), page = await context.newPage();
  return { goto: (url) => page.goto(url), evaluate: (f, arg) => page.evaluate(f, arg), waitForFunction: (f) => page.waitForFunction(f), waitForTimeout: (ms) => page.waitForTimeout(ms), close: () => context.close() };
}
const newSalt = () => (opt.known ? '' : String(1e4 + Math.floor(Math.random() * 9e4)));
async function visit(folder, address) {
  given = { folder, args: { salt: newSalt(), isEach: opt.each, back: opt.back ? ['beside', 'of another build'] : null, presses } };
  const page = await open();
  try {
    await page.goto(`${origin}/${address}`);
    await page.waitForFunction(() => window.__first?.firstAt > 0);
    await page.waitForTimeout(1000 * opt.seconds + 200);
    const got = await page.evaluate(() => { const { links, ...it } = window.__first; return { ...it, links: links.map(({ at, size, done }) => ({ at, size, done })), sig: window.orbiflow?.state?.().sig, print: window.orbiflow?.state?.().print, isolated: window.crossOriginIsolated }; });
    return { ...got, ...standsOf(got) };
  } finally { await page.close(); }
}
/** When the first picture was seen, and what stood after it: { at, ms (both after that), lost (pictures of a sixtieth of a second beside the usual beat), draws, beside }. (Chrome's page goes on giving draws while its card is at one: there those of a moment before belong to it too.) */
function standsOf({ beats, firstAt, draws, links }) {
  const seenAt = beats.find((t) => t > firstAt) ?? NaN, after = beats.filter((t) => t >= seenAt && t <= firstAt + 1000 * opt.seconds), gaps = after.slice(1).map((t, i) => t - after[i]), usual = Math.max(1000 / 60, [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? 0);
  const stands = after.slice(1).map((t, i) => ({ at: after[i], ms: t - after[i] })).filter(({ ms }) => ms > Math.max(STAND, 1.6 * usual)).map(({ at, ms }) => ({
    at: at - seenAt, ms, lost: Math.round((ms - usual) / (1000 / 60)),
    draws: draws.filter((d) => d.at >= at - (isWebKit ? usual : 150) && d.at < at + ms).map((d) => `${d.size} into ${d.into}`), beside: links.filter((l) => l.at < at + ms && !(l.done && l.done < at)).length,
  }));
  return { seenAt, usual, stands, lost: stands.reduce((n, s) => n + s.lost, 0), longest: Math.max(0, ...stands.map((s) => s.ms)) };
}

const f = (x, n = 0) => (Number.isFinite(x) ? x.toFixed(n) : '-'), mean = (list) => list.reduce((n, x) => n + x, 0) / Math.max(1, list.length), names = folders.map((folder, i) => (folders.length > 1 ? 'ABCDEFGH'[i] ?? String(i) : '')), all = [];
if (folders.length > 1) folders.forEach((folder, i) => console.log(`${names[i]}: ${folder}`));
for (const address of opt.address.length ? opt.address : ['']) {
  const rows = folders.map(() => []);
  for (let n = 0; n < opt.visits; n++) for (const i of folders.map((_, k) => (k + n) % folders.length)) rows[i].push(await visit(folders[i], address));
  console.log(`\n${address || 'the opening'} (${rows[0][0].sig}, ${rows[0][0].print}) in ${opt.browser}, ${device.id}${opt.known ? ', the texts as they are' : ''}${opt.back ? ', somebody who was here before' : ''}`);
  rows.forEach((visits, i) => {
    all.push(...visits.map((v) => ({ page: folders[i], address, ...v })));
    console.log(`  ${names[i]} first picture seen after ${visits.map((v) => f(v.seenAt)).join(' ')} ms, mean ${f(mean(visits.map((v) => v.seenAt)))} | lost after it ${visits.map((v) => v.lost).join(' ')}, mean ${f(mean(visits.map((v) => v.lost)), 1)} | longest stand ${visits.map((v) => f(v.longest)).join(' ')}`);
    for (const [k, { on, after }] of presses.entries()) {
      const its = visits.map((v) => { const p = v.pressed[k], to = v.shown.filter((x) => x.act === k + 1), since = v.stands.filter((s) => p && s.at + s.ms > p.at - v.seenAt); return { p, lost: since.reduce((n, s) => n + s.lost, 0), longest: Math.max(0, ...since.map((s) => s.ms)), to: to.map((x) => `${x.canvas} ${f((v.beats.find((t) => t > x.at) ?? NaN) - p.at)}`).join(', ') }; });
      console.log(`     ${on} at ${after}: ${its.map(({ p, to }) => (p?.isThere ? to || 'on no new canvas' : 'not there')).join(' | ')} ms; lost from then on ${its.map(({ lost }) => lost).join(' ')}, mean ${f(mean(its.map(({ lost }) => lost)), 1)}; longest ${its.map(({ longest }) => f(longest)).join(' ')}`);
    }
    if (!opt.each) { const [v] = visits; for (const s of v.stands) console.log(`     visit 1: ${f(s.ms).padStart(4)} ms at ${f(s.at).padStart(5)}, ${s.beside} links under way${s.draws.length ? `, first draws: ${s.draws.join(', ')}` : ''}`); }
  });
  if (!opt.each) continue;
  // (each first draw of the first visit, in the page and by itself)
  for (const [i, [v]] of rows.entries()) {
    const list = v.draws.filter((d) => d.fs), page = await open();
    await page.goto(`${origin}/alone`);
    const by = [];
    for (let k = 0; k < list.length; k += 8) by.push(...await page.evaluate(alone, { list: list.slice(k, k + 8).map(({ vs, fs, into, isLaid }) => ({ vs, fs, into, isLaid })), salt: newSalt() || '1' }));
    await page.close();
    list.forEach((d, k) => { d.alone = by[k].ms; });
    const late = list.filter((d) => d.at > v.firstAt), sum = (key) => f(late.reduce((n, d) => n + d[key], 0));
    console.log(`  ${names[i]} visit 1, each first draw: ${list.length} of ${f(list.reduce((n, d) => n + d.ms, 0))} ms, by themselves ${f(list.reduce((n, d) => n + d.alone, 0))}; after the first picture ${late.length} of ${sum('ms')} ms, by themselves ${sum('alone')}; over 20 ms longer than by itself after it: ${late.filter((d) => d.ms > d.alone + 20).length}`);
    for (const d of list.sort((a, b) => a.at - b.at)) console.log(`     ${f(d.at - v.firstAt).padStart(6)}  ${f(d.ms).padStart(4)} ms beside ${String(d.beside).padStart(2)} links | by itself ${f(d.alone).padStart(4)} | ${String(d.size).padStart(5)} signs into ${d.into}${d.isLaid ? ', laid' : ''}${d.n > 1 ? ` (its ${d.n}.)` : ''} | ${d.canvas} | ${d.words}`);
  }
}
if (opt.out) fs.writeFileSync(opt.out, JSON.stringify(all));
await browser?.close();
server.close();
process.exit(0);
