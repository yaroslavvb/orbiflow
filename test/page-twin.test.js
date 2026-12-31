// The whole page, twice, in Node (tools/page-twin.mjs, tools/lib/page-twin/), held to what it promises: a page against itself
// is the same; one number changed is told, with its place; nothing the page sends leaves the process; and what two builds may
// do differently is that and no more. Most of it on small pages written here, which play in a blink; the last test builds this
// tree's own page and plays it three times (five seconds of a processor's time in all).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { optionsOf, walksOf } from '../tools/page-twin.mjs';
import { play } from '../tools/lib/page-twin/play.mjs';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { ADDRESSES, randomWalk } from '../tools/lib/page-twin/walks.mjs';
import { TOURS } from '../tools/lib/page-twin/tours.mjs';
import { SAMPLE } from '../tools/lib/page-twin/sample.mjs';
import { ACTS } from '../tools/lib/page-twin/hand.mjs';
import { OPENING, checkRules, compareLogs, momentOf } from '../tools/lib/page-twin/compare.mjs';
import { compareWritten, linesOfPage } from '../tools/lib/page-twin/written.mjs';
import { makeModel, parseSignature } from '../src/model.js';
import { handOf } from '../src/open-hand.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** A tool of the repository run by itself (a test's own runner would take it for a test). */
function run(name, ...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [path.join(REPO, 'tools', name), ...args], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 1 << 26 });
}
/** A folder for one test, gone at its end. */
async function inFolder(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-twin-test-'));
  try { return await work((name) => path.join(dir, name), dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** A small page with what the hand asks of the real one: the pane and the surface, and an object that says where it is. */
const page = (script, { css = '', body = '' } = {}) => `<!doctype html>
<html lang="en"><head><title>small</title><style>${css}</style></head><body>
<div id="slot-main"><div id="stage2" class="stage" data-pane="0"><canvas id="c2"></canvas></div></div>
<div id="slot-small"><canvas id="c3"></canvas></div>${body}
<script>window.orbiflow = { state: () => ({ address: location.hash }) };\n${script}</script></body></html>`;
const REST = { act: 'rest' }, rest = (n, more = {}) => Array.from({ length: n }, () => ({ ...REST, ...more }));
const WALK = { id: 'small', device: 'laptop', address: '#k=1', theme: 'dark', steps: [REST] };
const logOf = async (script, walk = {}, parts = {}) => (await play({ html: page(script, parts), walk: { ...WALK, ...walk } })).lines;
/** What a page writes to its console on its first visit, a line each. */
async function saidBy(...a) {
  const lines = await logOf(...a), end = lines.findIndex((l, i) => i > 0 && l.startsWith('== the page opens'));
  return lines.slice(0, end).filter((l) => l.startsWith('console.log ')).map((l) => l.slice(12));
}

// ---------------------------------------------------------------------------------------------- nothing leaves

test('nothing leaves the process: every way out is a line of the log, and hears what a page without a network hears', async () => {
  const reached = [], server = http.createServer((q, r) => { reached.push(q.url); r.end('{}'); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const at = `http://127.0.0.1:${server.address().port}`, socket = at.replace('http', 'ws');
  try {
    const lines = await logOf(`
      const at = ${JSON.stringify(at)}, tell = (way) => (e) => console.log(way + ': ' + (e.message || e.type) + (e.code ? ' ' + e.code : ''));
      fetch(at + '/fetch', { method: 'POST', body: 'one' }).then(tell('came'), (e) => tell('fetch, ' + (e instanceof TypeError))(e));
      console.log('beacon: ' + navigator.sendBeacon(at + '/beacon', new Blob(['two'])));
      const x = new XMLHttpRequest();
      x.open('POST', at + '/xhr'); x.onerror = tell('xhr'); x.onload = tell('came'); x.send('three');
      const s = new WebSocket(${JSON.stringify(`${socket}/ws`)});
      s.onopen = tell('came'); s.onerror = tell('socket'); s.onclose = tell('socket');
      new EventSource(at + '/events').onerror = tell('events');
      const ask = 'onmessage = () => postMessage([typeof fetch, typeof XMLHttpRequest, typeof importScripts].join(" "));';
      const w = new Worker(URL.createObjectURL(new Blob([ask])));
      w.onmessage = (e) => console.log('worker: ' + e.data); w.postMessage(0);
      import(at + '/module.js').then(tell('came'), () => console.log('module: refused'));
      const i = new Image(); i.onload = tell('came'); i.onerror = tell('image'); i.src = at + '/image.png';
      const l = document.createElement('script'); l.src = at + '/script.js'; document.head.append(l);
      console.log(['process', 'require', 'module', 'global', 'Buffer', 'setImmediate'].map((n) => typeof globalThis[n]).join(' '));
    `, { steps: rest(8, { ms: 800 }) });
    // (where a walk is `answered` the answer is made up here: nothing leaves either)
    const answered = await logOf(`fetch(${JSON.stringify(`${at}/taken`)}).then((r) => r.json().then((x) => console.log(r.status, x.ok, navigator.onLine)));
      addEventListener('pagehide', () => navigator.sendBeacon(${JSON.stringify(`${at}/bye`)}, 'gone'));`, { answered: true, steps: rest(6) });
    assert.deepEqual(answered.filter((l) => /^(?:fetch|console\.log|> the page|beacon) ?/.test(l)).slice(0, 4), [
      `fetch GET ${at}/taken `, 'console.log 200 true true', '> the page is left', `beacon ${at}/bye gone`,
    ]);
    await new Promise((r) => { setTimeout(r, 150); });
    assert.deepEqual(reached, [], 'what reached the server');
    const sent = [`fetch POST ${at}/fetch one`, `beacon ${at}/beacon two`, `request POST ${at}/xhr three`, `socket ${socket}/ws`, `event source ${at}/events`];
    const heard = ['fetch, true: Failed to fetch', 'beacon: true', 'xhr: error', 'socket: error', 'socket: close 1006', 'events: error', 'image: error',
      'worker: undefined undefined undefined', 'module: refused', 'undefined undefined undefined undefined undefined undefined'];
    for (const l of [...sent, ...heard.map((h) => `console.log ${h}`)]) assert.ok(lines.includes(l), `the log has: ${l}`);
    assert.ok(!lines.some((l) => l.startsWith('console.log came')), 'nothing answered');
  } finally { server.close(); }
});

// ---------------------------------------------------------------------------------------------- the same, always

test('a page against itself is one log: its numbers, its clock, its promises, its worker and its storage are the same every time', async () => {
  const script = `
    const c = document.getElementById('c2').getContext('2d');
    localStorage.setItem('visits', 1 + Number(localStorage.getItem('visits')));
    console.log('visit', localStorage.getItem('visits'), Math.random(), new Date().toISOString(), crypto.randomUUID());
    const times = 'onmessage = (e) => postMessage(Float32Array.of(e.data[0] * Math.random(), Date.now() % 1e6));';
    const w = new Worker(URL.createObjectURL(new Blob([times])));
    w.onmessage = (e) => { console.log('worker', e.data instanceof Float32Array, e.data.length); c.fillRect(0, 0, e.data[0] > 0, 1); };
    w.postMessage(new Float32Array([3]));
    setInterval(() => c.fillText(performance.now().toFixed(3), 1, 2), 40);
    const turn = async (i) => { await null; await new Promise((r) => setTimeout(r, 7)); console.log('turn', i, performance.now()); if (i < 5) turn(i + 1); };
    turn(0);
    requestAnimationFrame(function step(t) { c.lineTo(t, Math.random()); if (t < 1300) requestAnimationFrame(step); });
    new ResizeObserver((l) => console.log('size', l[0].contentRect.width)).observe(document.getElementById('c2'));
  `, press = { x: 0.5, y: 0.5, type: 'mouse' };
  const steps = [REST, { act: 'down', ...press }, { act: 'up', ...press, click: true }, { act: 'size', dw: -300, dh: 0 }, ...rest(9)];
  // (once in this thread, once more, and once in a thread of its own while this one is kept busy)
  const [first, second] = [await logOf(script, { steps }), await logOf(script, { steps })], has = (re) => first.some((l) => re.test(l));
  assert.deepEqual(second, first);
  assert.ok(has(/^console\.log visit 1 /) && has(/^console\.log visit 2 /), 'the second visit finds what the first one kept');
  assert.ok(has(/^console\.log worker true 2$/), 'a worker\'s array is one of the page\'s own kind');
  assert.ok(has(/^the worker answers [0-9a-f]{8}$/), 'and what it answers is in the line: its numbers and its clock are no other each time');
  assert.ok(has(/^console\.log size 1405$/), 'the window made smaller is told');
  assert.ok(has(/^paint #c2 \d+ [0-9a-f]{8}$/));
  await inFolder(async (at) => {
    fs.writeFileSync(at('small.html'), page(script));
    const apart = playApart({ file: at('small.html'), walk: { ...WALK, steps } });
    for (const until = Date.now() + 120; Date.now() < until;);
    assert.deepEqual((await apart).lines, first);
    const lost = await playApart({ file: at('small.html'), walk: { ...WALK, steps: [{ act: 'no such act' }] } });
    assert.match(lost.lines.join('\n'), /ERROR .*is not a function/, 'a step it does not know is an error of the walk');
  });
});

test('what a canvas is told: every bit of it is in the line, and a copy taken before a stroke is not one taken after', async () => {
  const setUp = `const c = document.getElementById('c2').getContext('2d'), g = document.getElementById('c3').getContext('webgl2');
    const big = new Float32Array(5000), fill = () => g.bufferData(g.ARRAY_BUFFER, big, g.STATIC_DRAW), path = new Path2D();
    const shade = (x) => g.shaderSource(g.createShader(g.VERTEX_SHADER), 'void main() { x = ' + x + '; }');
    const copy = () => g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c.canvas);\n`;
  const painted = async (script) => (await logOf(setUp + script)).filter((l) => l.startsWith('paint ')).join('\n');
  const same = async (what, a, b) => assert.equal(await painted(a), await painted(b), what);
  const differ = async (what, a, b) => assert.notEqual(await painted(a), await painted(b), what);
  await same('itself', 'c.moveTo(1, 2);', 'c.moveTo(1, 2);');
  await differ('one number, by its last bit', 'c.moveTo(0.3, 2);', 'c.moveTo(0.1 + 0.2, 2);');
  await differ('zero and minus zero', 'c.moveTo(0, 2);', 'c.moveTo(-0, 2);');
  await differ('two signs turned', 'c.moveTo(3, 5);', 'c.moveTo(-3, -5);');
  await differ('two numbers changed over', 'c.moveTo(3, 5);', 'c.moveTo(5, 3);');
  await differ('the last value of a long array', 'fill();', 'big[4999] = 1e-9; fill();');
  await differ('one letter of a shader', 'shade(1.5);', 'shade(1.6);');
  await differ('a path by how it was made', 'path.lineTo(1, 1); c.fill(path);', 'path.lineTo(1, 2); c.fill(path);');
  await differ('a copy after the stroke, and before it', 'c.fillRect(0, 0, 9, 9); copy();', 'copy(); c.fillRect(0, 0, 9, 9);');
  // (what is in an object, not which one it is: a path laid at another place, and the same bytes from elsewhere in a buffer)
  const laid = (e) => `path.addPath(new Path2D(), { a: 1, b: 0, c: 0, d: 1, e: ${e}, f: 0 }); c.fill(path);`;
  await same('a matrix of one\'s own, made twice', laid(4), `const m = { a: 0 }; ${laid(4)}`);
  await differ('a number of such a matrix', laid(4), laid(5));
  const some = (from) => `const b = new Uint8Array(12); b.set([1, 2, 3, 4, 5], ${from}); g.bufferData(g.ARRAY_BUFFER, b.subarray(${from}, ${from + 5}), g.STATIC_DRAW);`;
  await same('five bytes at one place of a buffer or another', some(0), some(3));
  const minus = 'new Uint32Array(big.buffer)[7] = 0xffc00000;';
  await same('a NaN and a NaN with other bits', 'big[7] = NaN; fill();', `${minus} fill();`);
  await differ('the bytes of a whole buffer', 'g.bufferData(g.ARRAY_BUFFER, new Uint8Array([1, 2]).buffer, g.STATIC_DRAW);', 'g.bufferData(g.ARRAY_BUFFER, new Uint8Array([1, 3]).buffer, g.STATIC_DRAW);');
  await same('a question to the card changes nothing', 'shade(1);', 'g.getParameter(g.VIEWPORT); shade(1);');
});

// ---------------------------------------------------------------------------------------------- the stand-in

test('events go down to their target and up again; a listener may stop them, be asked once, or say no', async () => {
  assert.deepEqual(await saidBy(`
    const [outer, inner] = ['outer', 'inner'].map((id) => document.getElementById(id)), heard = [];
    const hears = (name, el) => { for (const way of ['down', 'up']) el.addEventListener('ping', (e) => heard.push(name + ' ' + way + ' ' + e.eventPhase), way === 'down'); };
    hears('window', window); hears('outer', outer); hears('inner', inner);
    const ping = () => { inner.dispatchEvent(new CustomEvent('ping', { bubbles: true })); console.log(heard.splice(0).join(', ')); };
    ping();
    outer.addEventListener('ping', (e) => e.stopPropagation(), true);
    ping();
    const once = () => heard.push('once');
    inner.addEventListener('pong', once, { once: true }); inner.addEventListener('pong', once);
    inner.dispatchEvent(new Event('pong')); inner.dispatchEvent(new Event('pong'));
    console.log(heard.join());
    inner.addEventListener('no', (e) => e.preventDefault());
    console.log(inner.dispatchEvent(new Event('no', { cancelable: true })), inner.dispatchEvent(new Event('no')));
  `, {}, { body: '<div id="outer"><b id="inner"></b></div>' }), [
    'window down 1, outer down 1, inner down 2, inner up 2, outer up 3, window up 3', 'window down 1, outer down 1', 'once', 'false true',
  ]);
});

test('what shows on no canvas is a line all the same: an event held back, a clone, a message to nobody, words, the document as it stands', async () => {
  const body = '<p id="a" class="x">word<b>in</b></p><input id="in" value="1">', steps = [{ act: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 1 }];
  const lines = (script) => logOf(`const a = document.getElementById('a'), field = document.getElementById('in');\n${script}`, { steps }, { body });
  const told = await lines(`addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    a.append(a.lastElementChild.cloneNode(true)); a.firstChild.data = 'other'; dispatchEvent(new CustomEvent('done', { detail: { why: 1 } }));`);
  for (const l of ['held back #c2 wheel', 'clone b(#a>0) and all in it as b~1', 'append #a b~1', 'set #a text = other', 'dispatch window done {"why":1}']) {
    assert.ok(told.includes(l), `the log has: ${l}`);
  }
  // (each of these changes the document: the part of it that has another hash is the one it changed)
  const stands = async (script) => (await lines(script)).filter((l) => /^stands #(?:a|in) /.test(l)).slice(0, 2);
  const now = await stands('');
  assert.match(now.join(), /^stands #a [0-9a-f]{8},stands #in [0-9a-f]{8}$/);
  for (const [at, other] of [[0, 'a.className = "y"'], [0, 'a.append("!")'], [1, 'field.value = 2'], [0, 'a.lastElementChild.remove()'], [1, 'field.title = "x"']]) {
    assert.deepEqual((await stands(other)).map((l, i) => l === now[i]), [at !== 0, at !== 1], other);
  }
  assert.deepEqual(await stands('a.title = "t"; a.lang = "en"'), await stands('a.lang = "en"; a.title = "t"'), 'the order two attributes were given in is nobody\'s');
});

test('the document: selectors, HTML in and out, what the style sheet hides, and what a press does by itself', async () => {
  const body = `<ul id="list" class="a b"><li class="x">1</li><li data-n="2" hidden>2</li><li class="x y"><b>3</b> &amp; more</li></ul>
    <details id="more"><summary>open</summary><p id="in">in it</p></details><label id="word">w<input type="checkbox" id="box"></label>
    <input id="range" type="range" min="0" max="10" step="3" value="7">`;
  const css = '#list { --gap: 4px } @media (max-width: 900px) { #list { display: none } } .y { display: none }';
  const asked = ['li.x', 'ul > li:not(.x)', '.x:nth-child(2n+1)', 'li + li', 'li:first-child ~ .y b', '[data-n="2"], .y', '.a.b li:has(b)', ':is(b, summary)'];
  assert.deepEqual(await saidBy(`
    const [list, more, inside, word, box, range] = ['list', 'more', 'in', 'word', 'box', 'range'].map((id) => document.getElementById(id));
    for (const s of ${JSON.stringify(asked)}) console.log(document.querySelectorAll(s).map((e) => e.textContent.trim()).join('|'));
    console.log(list.outerHTML);
    const shown = (e) => e.getClientRects().length;
    console.log([list, list.children[1], inside, list.children[2]].map(shown).join());
    more.firstElementChild.click();
    console.log(shown(inside), more.open);
    box.addEventListener('change', () => console.log('changed', box.checked));
    word.click();
    range.value = 8;
    console.log(range.value, range.valueAsNumber);
    list.dataset.manyWords = 1;
    console.log(list.getAttribute('data-many-words'), getComputedStyle(list).getPropertyValue('--gap'));
    try { document.querySelector('li:nope('); } catch (e) { console.log(e.name); }
  `, {}, { body, css }), [
    '1|3 & more', '2', '1|3 & more', '2|3 & more', '3', '2|3 & more', '3 & more', '3|open',
    '<ul id="list" class="a b"><li class="x">1</li><li data-n="2" hidden="">2</li><li class="x y"><b>3</b> &amp; more</li></ul>',
    '1,0,0,0', '1 true', 'changed true', '9 9', '1 4px', 'SyntaxError',
  ]);
});

test('the ground is the style sheet\'s: one colour is told as a browser tells it, and any other is clear', async () => {
  const css = ':root { --ground: #131317 } html, body { background: var(--ground) } .short { background: #0af } .said { background-color: rgb(1, 2, 3) } .none { background: linear-gradient(red, blue) }';
  const body = '<p id="p" class="short"></p><p id="q" class="said"></p><p id="r" class="none"></p><p id="s" style="background: #ffffff"></p><p id="t"></p>';
  assert.deepEqual(await saidBy(`const ground = (e) => getComputedStyle(e).backgroundColor;
    console.log(ground(document.body), '|', ['p', 'q', 'r', 's', 't'].map((id) => ground(document.getElementById(id))).join(' | '));`, {}, { css, body }),
  ['rgb(19, 19, 23) | rgb(0, 170, 255) | rgb(1, 2, 3) | rgba(0, 0, 0, 0) | rgb(255, 255, 255) | rgba(0, 0, 0, 0)']);
});

test('what is put out of sight takes along what stands in it, as the pane that is not in front does with its canvas', async () => {
  const css = '.away { visibility: hidden } .seen { visibility: visible }', body = '<div class="away"><p id="p"></p><div class="seen"><p id="q"></p></div></div><p id="r"></p>';
  assert.deepEqual(await saidBy(`console.log(['p', 'q', 'r'].map((id) => getComputedStyle(document.getElementById(id)).visibility).join());`, {}, { css, body }), ['hidden,visible,visible']);
});

// (by it the page tells a picture, which has every finger, from a card, where the browser scrolls: until Thu 31 Dec 2026 the stand-in said it of nothing, and on a phone two fingers that slid over the picture were taken from it as if a card lay there)
test('what a finger may do on a thing is told as the style sheet says it, and as the thing itself does', async () => {
  const css = '.stage > canvas, #c2 { touch-action: none } button { touch-action: manipulation }', body = '<div class="stage"><canvas id="c2"></canvas><canvas id="q"></canvas></div><button id="b"></button><p id="p"></p><p id="s" style="touch-action: pan-y"></p>';
  assert.deepEqual(await saidBy(`console.log(['c2', 'q', 'b', 'p', 's'].map((id) => getComputedStyle(document.getElementById(id)).touchAction || 'auto').join());`, {}, { css, body }), ['none,none,manipulation,auto,pan-y']);
});

test('the card and the screen are those of the device: what a shader declares, what the card can, what the browser says it is', async () => {
  const script = `const g = document.getElementById('c2').getContext('webgl2'), p = g.createProgram();
    const add = (type, source) => { const s = g.createShader(type); g.shaderSource(s, source); g.compileShader(s); g.attachShader(p, s); };
    add(g.VERTEX_SHADER, 'layout(location = 3) in vec2 at; void main() {}');
    add(g.FRAGMENT_SHADER, 'const int N = 4;\\nuniform float a, b[N]; uniform sampler2D tex; uniform Block { vec4 c; };');
    g.linkProgram(p);
    const active = Array.from({ length: g.getProgramParameter(p, g.ACTIVE_UNIFORMS) }, (_, i) => g.getActiveUniform(p, i));
    console.log(active.map((u) => u.name + ' × ' + u.size).join(', '), g.getUniformBlockIndex(p, 'Block'), g.getAttribLocation(p, 'at'));
    console.log(!!g.getUniformLocation(p, 'b[2]'), g.getUniformLocation(p, 'none'), g.NO_SUCH, typeof g.noSuch);
    const names = g.getExtension('WEBGL_debug_renderer_info');
    console.log(g.getParameter(names.UNMASKED_RENDERER_WEBGL), !!g.getExtension('KHR_parallel_shader_compile'));
    const holds = (q) => matchMedia(q).matches;
    console.log(holds('(pointer: coarse) and (max-width: 500px)'), holds('(prefers-color-scheme: light)'), devicePixelRatio, innerWidth);
    console.log(/iPad|Android|Macintosh/.exec(navigator.userAgent)[0], navigator.vendor);`;
  const program = ['a × 1, b[0] × 4, tex × 1 0 3', 'true null undefined undefined'];
  assert.deepEqual(await saidBy(script), [
    ...program, 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version) true', 'false false 2 1705', 'Macintosh Google Inc.',
  ]);
  assert.deepEqual((await saidBy(script, { device: 'pixel-9', theme: 'light' })).slice(3), ['true true 2.25 448', 'Android Google Inc.']);
  assert.deepEqual((await saidBy(script, { device: 'ipad-chrome' })).slice(2), ['Apple GPU false', 'false false 2 1376', 'iPad Apple Computer, Inc.']);
  assert.deepEqual((await saidBy(script, { safari: true })).slice(2), ['Apple GPU false', 'false false 2 1705', 'Macintosh Apple Computer, Inc.']);
});

// (It never lost one until Mon 28 Dec 2026, and the page's ways back from a loss were played by no walk.)
test('a drawing context is lost as a browser loses one: the page hears of it in a later task, and has it back only where it held the event back and asks after it', async () => {
  const lines = await saidBy(`const c = document.getElementById('c2'), g = c.getContext('webgl2'), own = g.getExtension('WEBGL_lose_context'), told = (way) => () => console.log(way, g.isContextLost());
    let keeps = false;
    c.addEventListener('webglcontextlost', (e) => { if (keeps) e.preventDefault(); told('lost')(); setTimeout(() => { own.restoreContext(); setTimeout(told('a moment on'), 40); }, 0); });
    c.addEventListener('webglcontextrestored', told('back'));
    keeps = true; own.loseContext(); own.restoreContext(); told('at once')();
    setTimeout(() => { keeps = false; own.loseContext(); }, 120);`, { steps: rest(20) });
  assert.deepEqual(lines, ['at once true', 'lost true', 'back false', 'a moment on false', 'lost true', 'a moment on true']);
});

// (Until Thu 24 Dec 2026 it knew no usampler2D: the painter of the Clocks on a hyperbolic surface was never made in the twin.)
test('the card knows every kind of uniform that a shader of the page declares', async () => {
  const kinds = new Set(), dir = path.join(REPO, 'src'), declared = /\buniform\s+(?:(?:highp|mediump|lowp)\s+)?((?:[iu]?sampler|[biu]?vec|mat)\w+|float|u?int|bool)\b/g;
  for (const name of fs.readdirSync(dir)) if (name.endsWith('.js')) for (const [, kind] of fs.readFileSync(path.join(dir, name), 'utf8').matchAll(declared)) kinds.add(kind);
  assert.ok(kinds.size > 10, [...kinds].join(' '));
  const known = await saidBy(`const g = document.getElementById('c2').getContext('webgl2');
    for (const kind of ${JSON.stringify([...kinds])}) {
      const p = g.createProgram(), s = g.createShader(g.FRAGMENT_SHADER);
      g.shaderSource(s, 'uniform ' + kind + ' x;'); g.compileShader(s); g.attachShader(p, s); g.linkProgram(p);
      try { console.log(kind, g.getProgramParameter(p, g.ACTIVE_UNIFORMS), g.getActiveUniform(p, 0).type > 0); } catch (e) { console.log(kind, e.message); }
    }`);
  assert.deepEqual(known, [...kinds].map((kind) => `${kind} 1 true`));
});

test('the time: a frame a step at 60 beats, two on an iPad\'s 120; a page that stumbles loses two of three now and then', async () => {
  const script = 'let was = 0; requestAnimationFrame(function step(t) { console.log(was && Math.round((t - was) * 10) / 10); was = t; requestAnimationFrame(step); });';
  const beats = async (walk) => (await saidBy(script, { steps: rest(20), ...walk })).slice(1).map(Number);
  const most = (list) => list.filter((x) => x === 8.3).length, long = (list) => list.filter((x) => x === 50).length;
  const [laptop, ipad, slow] = [await beats({}), await beats({ device: 'ipad-chrome' }), await beats({ stumbles: true })];
  assert.deepEqual([...new Set(laptop)], [16.7]);
  assert.ok(most(ipad) > 40 && ipad.every((x) => x === 8.3 || x === 16.7), ipad.join(' '));
  assert.deepEqual([long(slow), slow.filter((x) => x === 16.7).length], [1, laptop.length - 1]);
  const burst = await beats({ steps: [...rest(4), { act: 'beats', n: 2 }, ...rest(4), { act: 'beats', n: 1 }, ...rest(4)] });
  assert.equal(most(burst), 10, burst.join(' '));
  // an animation a script asks for goes by the same clock, and ends
  assert.deepEqual(await saidBy(`const a = document.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 40 }), b = document.body.animate([], 40);
    b.currentTime = 30;
    for (const [k, x] of Object.entries({ a, b })) x.onfinish = () => console.log(k, x.playState, x.currentTime);
    b.finished.then((x) => console.log(x === b));
    const c = document.body.animate([], 10); c.oncancel = () => console.log('c', c.playState, c.currentTime); c.cancel();`), [
    'b finished 40', 'true', 'c idle null', 'a finished 40',
  ]);
});

test('the hand: a press on the picture, a field, a slider and a key reach the page as a browser would tell them', async () => {
  const kinds = 'pointerdown pointermove pointerup click wheel keydown beforeinput input change contextmenu focusin'.split(' ');
  const script = `for (const t of ${JSON.stringify(kinds)}) {
    addEventListener(t, (e) => console.log(t, e.target.id, e.key || e.data || Math.round(e.clientX) || e.target.value || ''), true);
  }`;
  const at = { x: 0.6, y: 0.5, type: 'mouse' }, body = '<input id="field"><input id="range" type="range" min="0" max="1" step="0.1"><button id="go">go</button><button id="out" style="visibility: hidden">out of sight</button>';
  const steps = [
    { act: 'down', ...at, x: 0.5 }, { act: 'move', ...at }, { act: 'up', ...at, click: true }, { act: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 1 },
    { act: 'write', on: '#field', text: 'ab', end: 'Enter' }, { act: 'range', on: '#range', f: 0.34 }, { act: 'range', on: '#range', f: 0.34, last: true },
    { act: 'click', on: '#go' }, { act: 'key', key: 'Shift+a' }, { act: 'rightclick', x: 0.1, y: 0.1 }, { act: 'run', js: 'return { a: -0, b: NaN, c: 1 }' },
    { act: 'hide' }, { act: 'show' }, { act: 'click', on: '#out' }, { act: 'press', u: 0.99 }, { act: 'run', js: 'document.getElementById("out").focus(); return document.activeElement.id' },
  ];
  assert.deepEqual(await saidBy(script, { steps }, { body }), [
    'pointerdown c2 853', 'pointermove c2 1023', 'pointerup c2 1023', 'click c2 1023', 'wheel c2 853', 'focusin field ', 'keydown field a',
    'beforeinput field a', 'input field a', 'keydown field b', 'beforeinput field b', 'input field b', 'keydown field Enter', 'input range 0.3',
    'change range 0.3', 'pointerdown go 216', 'focusin go ', 'pointerup go 216', 'click go 216', 'keydown go a', 'contextmenu c2 171',
    // (a key out of sight is pressed by nobody, not by its name and not by lot, and takes no focus: the last of those in sight is `go`)
    'pointerdown go 216', 'focusin go ', 'pointerup go 216', 'click go 216',
  ]);
  const log = await logOf(script, { steps }, { body });
  assert.ok(log.includes('  gives {"a":"(-0)","b":"(NaN)","c":1}'), 'what JSON drops is kept');
  assert.ok(log.includes('  none: 0 of #out') && log.includes('  gives "go"'), log.filter((l) => /none:|gives/.test(l)).join('\n'));
});

test('what is put off can be taken back: a timer, a frame, one of the same turn too; and what has run or never was is no line', async () => {
  const lines = await logOf(`
    const said = (w) => () => console.log(w), first = requestAnimationFrame(() => { console.log('first'); cancelAnimationFrame(second); });
    const second = requestAnimationFrame(said('second')), idle = requestIdleCallback(said('idle'), { timeout: 250 }), timer = setTimeout(said('timer'), 5);
    cancelIdleCallback(idle); clearTimeout(timer); clearTimeout(timer); clearTimeout(0); clearTimeout(99); cancelAnimationFrame(first + 50);
    const ran = setTimeout(() => { console.log('ran'); clearTimeout(ran); }, 1);
    scheduler.postTask(said('at 20'), { delay: 20 }); setTimeout(said('at 30'), 30);`, { steps: rest(3, { ms: 100 }) });
  assert.deepEqual(lines.filter((l) => /^(?:console\.log|clear|idle|frame \d+ off)/.test(l)).slice(0, 8), [
    'idle 3 250', 'idle 3 off', 'clearTimeout 4', 'console.log ran', 'console.log first', 'frame 2 off', 'console.log at 20', 'console.log at 30',
  ]);
});

test('a finger is a touch too, and two on an iPad a gesture; where the page holds a touch back no click comes of it', async () => {
  const kinds = 'pointerdown touchstart touchmove touchend gesturestart gesturechange gestureend mousedown click'.split(' ');
  const script = (more = '') => `for (const t of ${JSON.stringify(kinds)}) addEventListener(t, (e) => {
    const n = e.touches ? e.touches.length + ' ' + e.changedTouches[0].identifier : e.scale ? e.scale.toFixed(2) + ' ' + Math.round(e.rotation) : '';
    console.log((t + ' ' + e.target.id + ' ' + n).trim());
  });\n${more}`;
  const type = 'touch', one = [{ act: 'down', x: 0.5, y: 0.5, type }, { act: 'up', x: 0.5, y: 0.5, type, click: true }, { act: 'tap', on: '#go' }];
  const said = (steps, walk, more) => saidBy(script(more), { steps, device: 'ipad-chrome', ...walk }, { body: '<button id="go">go</button>' });
  assert.deepEqual(await said(one), [
    'pointerdown c2', 'touchstart c2 1 7', 'touchend c2 0 7', 'click c2', 'pointerdown go', 'touchstart go 1 7', 'touchend go 0 7', 'mousedown go', 'click go',
  ]);
  const held = "addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });";
  assert.deepEqual((await said(one, {}, held)).filter((l) => /^(?:mousedown|click)/.test(l)), []);
  assert.deepEqual(await said([{ ...one[0], type: 'mouse' }, { ...one[1], type: 'mouse' }]), ['pointerdown c2', 'click c2'], 'a mouse is none');
  // (two fingers, 0.2 of the pane apart, that part to 0.3)
  const two = [
    { ...one[0], x: 0.4, id: 7 }, { ...one[0], x: 0.6, id: 8 }, { act: 'two', x: 0.5, y: 0.5, apart: 0.15, type }, { act: 'up', x: 0.35, y: 0.5, type, id: 7 },
  ];
  assert.deepEqual((await said(two)).filter((l) => /^(?:touch|gesture)/.test(l)), [
    'touchstart c2 1 7', 'touchstart c2 2 8', 'gesturestart c2 1.00 0', 'touchmove c2 2 7', 'gesturechange c2 1.25 0', 'touchmove c2 2 8', 'gesturechange c2 1.50 0',
    'touchend c2 1 7', 'gestureend c2 1.50 0',
  ]);
  assert.ok(!(await said(two, { device: 'pixel-9' })).some((l) => l.startsWith('gesture')), 'Chrome knows no gesture');
});

test('the walks: each has a name of its own and acts the hand knows; a drawn one is the same for the same seed', () => {
  const all = [...ADDRESSES, ...TOURS], ids = all.map((w) => w.id);
  assert.equal(new Set(ids).size, ids.length);
  const acts = new Set([...ADDRESSES.flatMap((a) => randomWalk(a, { seed: 3 })), ...TOURS.flatMap((t) => t.steps)].map((s) => s.act));
  assert.deepEqual([...acts].filter((a) => a !== 'mark' && !ACTS[a]), [], 'acts the hand does not know');
  assert.deepEqual(Object.keys(ACTS).filter((a) => !acts.has(a)), [], 'acts no walk uses');
  assert.deepEqual(randomWalk(ADDRESSES[7]), randomWalk(ADDRESSES[7]));
  assert.notDeepEqual(randomWalk(ADDRESSES[7]), randomWalk(ADDRESSES[7], { seed: 2 }));
  assert.deepEqual(SAMPLE.filter((id) => !ids.includes(id)), [], 'the sample names walks that are there');
  assert.ok(SAMPLE.length >= 10 && SAMPLE.length <= 15, `${SAMPLE.length} walks in the sample`);
});

test('four walks over an open tile come with what a hand has done with it, in words that the page reads', () => {
  // (at the seed that is played their own hand shuts Unfold before it takes hold of anything there. Until Fri 25 Dec 2026 they came with none, and were the same on a page where no hand could slide the tile)
  const said = ADDRESSES.filter((a) => a.address.includes('hand=')).map(({ number, address }) => {
    const [k, hand] = ['k', 'hand'].map((w) => decodeURIComponent(new RegExp(`[#&]${w}=([^&]*)`).exec(address)[1])), { kind } = makeModel(parseSignature(k));
    return [number, handOf(hand, { H: 1, E: 0, S: -1 }[kind]) !== null];
  });
  assert.deepEqual(said, [[50, true], [51, true], [52, true], [59, true]]);
});

// ---------------------------------------------------------------------------------------------- the comparison

const LOG = [
  '== the page opens at x', 'listen #a click {}', 'listen #b click {passive:true}', 'listen window resize false', 'media (hover)',
  'says flags {"p":1,"q":{"r":2}}', '== frame 0', '> {"act":"down"}', 'class #a add on', 'listen #a click {}', 'listen #a click {passive:true}',
  '== frame 1', '  gives {"n":1,"flags":{"p":1,"q":2}}', '== frame 2',
  '== the page opens at y', 'media (hover)', '== frame 0', 'class #b add on', '== frame 1',
];
const LISTS = 'the flags or the knobs in another order', LISTENERS = 'listeners and observers of different things in another order';
/** The log with some lines put otherwise: [place, line], … */
const changed = (...edits) => { const l = [...LOG]; for (const [at, line] of edits) l[at] = line; return l; };
const verdict = (b, o) => { const v = compareLogs(LOG, b, o); return { ...v, passed: Object.fromEntries(v.passed) }; };
const isSame = (b, passed, o) => assert.deepEqual(verdict(b, o), { same: true, apart: null, orders: [], passed });
const parts = (b, part, a, what = '', o = undefined) => { const { apart, same } = verdict(b, o); assert.equal(same, false); assert.deepEqual([apart?.part, apart?.a], [part, a], what); };

test('two logs: the flags in another order pass and are counted; a flag of another value, or any other list turned, does not', () => {
  isSame([...LOG], {});
  isSame(changed([5, 'says flags {"q":{"r":2},"p":1}'], [12, '  gives {"n":1,"flags":{"q":2,"p":1}}']), { [LISTS]: 2 });
  parts(changed([5, 'says flags {"q":{"r":3},"p":1}']), 'the opening', 5);
  // bare, as the page's own object answers with them: they are known by their names, which have a dot
  const turned = (x, y) => compareLogs([`  gives {${x},${y}}`], [`  gives {${y},${x}}`]);
  assert.deepEqual([...turned('"p.a":1', '"p.b":{"def":2}').passed], [[LISTS, 1]]);
  assert.equal(turned('"p.a":1', '"b":2').same, false);
  parts(changed([12, '  gives {"flags":{"p":1,"q":2},"n":1}']), 'the walk', 12, 'the members of anything else keep their order');
});

test('two logs: listeners on different things may change places; on one thing, for one kind of event, they may not', () => {
  isSame(changed([1, LOG[3]], [2, LOG[1]], [3, LOG[2]]), { [LISTENERS]: 3 });
  parts(changed([9, LOG[10]], [10, LOG[9]]), 'the walk', 9);
  parts(changed([2, 'listen #b click {}']), 'the opening', 2, 'another option');
  parts([...LOG.slice(0, 11), 'listen #c click {}', ...LOG.slice(11)], 'the walk', 11, 'one more');
  // an observer set before a listener or after it; two observers of one kind the other way round
  const [listen, one, two, other] = ['listen window blur false', 'observe ResizeObserver #a', 'observe ResizeObserver #b', 'observe IntersectionObserver #a'];
  assert.deepEqual([...compareLogs([one, two, listen, other], [listen, one, other, two]).passed], [[LISTENERS, 4]]);
  assert.equal(compareLogs([one, two, listen, other], [two, one, listen, other]).same, false);
  // in an opening that may stand in any order those of one thing may not either
  const opening = ['== the page opens at x', 'class #a add on', 'listen #a click {}', 'media (hover)', 'listen #a click {passive:true}', '== frame 0'];
  const turned = (...order) => compareLogs(opening, order.map((i) => opening[i]), { openingAnyOrder: true });
  assert.equal(turned(0, 2, 3, 1, 4, 5).same, true);
  assert.deepEqual([turned(0, 1, 4, 3, 2, 5).same, turned(0, 1, 4, 3, 2, 5).apart], [false, { part: 'the opening', a: 2, b: 2 }]);
});

test('two logs: an opening with its lines in another order is told as that, and the rest is held all the same', () => {
  const turned = changed([3, LOG[4]], [4, LOG[3]]);
  assert.deepEqual(verdict(turned), { same: false, apart: null, orders: [{ part: 'the opening', moved: [4] }], passed: {} });
  parts(turned.with(17, 'class #b add off'), 'the second visit', 17);
  assert.deepEqual(verdict(turned, { openingAnyOrder: true }), { same: true, apart: null, orders: [{ part: 'the opening', moved: [4] }], passed: { [OPENING]: 1 } });
  parts(changed([7, LOG[8]], [8, LOG[7]]), 'the walk', 7, 'a walk never passes so', { openingAnyOrder: true });
  parts(LOG.slice(0, -1), 'the second visit', 18, 'one log goes on where the other ends');
  parts(LOG.slice(0, 14), 'the opening of the second visit', 14, 'or is not opened again');
  assert.deepEqual(momentOf(LOG, 9), { visit: 1, frame: 1, hand: '> {"act":"down"}' });
  assert.deepEqual(momentOf(LOG, 17), { visit: 2, frame: 1, hand: '' });
});

test('two logs: a change\'s own rules say what may differ or be left out, each with its why; the places stay the logs\' own', () => {
  const rules = checkRules([
    { name: 'on is off', why: 'a test', same: (a, b) => a === b.replace('off', 'on') },
    { name: 'no media', why: 'a test', drop: (l) => l.startsWith('media ') },
  ], 'here');
  const without = (l) => l.filter((x) => !x.startsWith('media '));
  isSame(without(changed([8, 'class #a add off'])), { 'on is off': 1, 'no media': 2 }, { rules });
  parts(without(changed([17, 'class #c add on'])), 'the second visit', 17, '', { rules });
  // (in an opening whose lines stand in another order besides)
  const turned = changed([1, 'media (hover)'], [4, 'listen #a click {off}']), alike = { name: 'off', why: 'a test', same: (a, b) => a.replace('{}', '{off}') === b };
  assert.equal(compareLogs(LOG, turned, { rules: [alike] }).orders.length, 1);
  assert.equal(compareLogs(LOG, turned).apart.part, 'the opening');
  assert.throws(() => checkRules([{ name: 'x', same() {} }], 'here'), /a why/);
  assert.throws(() => checkRules(undefined, 'here'), /no list of rules/);
});

test('what is written and never run: the HTML by its tags, the style sheet by its declarations, each with all it stands in', () => {
  const css = `:root { --gap: 4px; }\n/* why */ .a, .b { color: red; background: url("data:a;b") }\n@media (max-width: 9px) { .a { color: blue !important } }`;
  assert.deepEqual(linesOfPage(`<style>${css}</style><p id="x"><b>word</b></p><script>let a = '<i>';</script>`), [
    '<style>', '<p id="x">', '<b>word</b>', '</p>', '<script>', ':root { --gap: 4px', '.a, .b { color: red', '.a, .b { background: url("data:a;b")',
    '@media (max-width: 9px) .a { color: blue !important',
  ]);
  // (a statement without a block, and a rule within a rule)
  assert.deepEqual(linesOfPage('<style>@layer a, b; .a { color: red; .b { gap: 1px } } @import "x";</style>'), ['<style>', '@layer a, b', '.a { color: red', '.a .b { gap: 1px', '@import "x"']);
  const is = (other, o) => { const { same, gone, come, turned, passed } = compareWritten(page('', { css }), other, o); return [same, gone, come, turned, ...passed.values()]; };
  assert.deepEqual(is(page('', { css })), [true, [], [], '']);
  assert.deepEqual(is(page('let another = 1;', { css: css.replace('/* why */', '\n\n') })), [true, [], [], ''], 'a script and a comment are nothing of it');
  assert.deepEqual(is(page('', { css: css.replace(' !important', '') })), [false, ['@media (max-width: 9px) .a { color: blue !important'], ['@media (max-width: 9px) .a { color: blue'], '']);
  assert.deepEqual(is(page('', { css, body: '<i title="new"></i>' })), [false, [], ['<i title="new">', '</i>'], '']);
  assert.deepEqual(is(page('', { css: css.replace('color: red; background: url("data:a;b")', 'background: url("data:a;b"); color: red') })), [false, [], [], '.a, .b { color: red']);
  assert.deepEqual(is(page('', { css: css.replace(':root { --gap: 4px; }', '') }), [{ name: 'no gap', why: 'a test', drop: (l) => l.includes('--gap') }]), [true, [], [], '', 1]);
});

// ---------------------------------------------------------------------------------------------- the command

test('the command line: which walks it plays, and what it will not take', () => {
  const chosen = (...args) => walksOf(optionsOf(args)).map((w) => w.id);
  assert.deepEqual(chosen('--twice').sort(), [...SAMPLE].sort(), 'the sample, where nothing is said');
  assert.equal(chosen('--twice', '--full').length, ADDRESSES.length + TOURS.length);
  assert.ok(chosen('--twice', '--filter', 'chart=klein').includes('02 laptop #k=3333&print=weave&chart=klein'), 'a filter looks among all');
  assert.deepEqual(chosen('--twice', '--filter', 'of the ball', '--sample'), SAMPLE.filter((id) => id.includes('of the ball')), 'or the sample');
  assert.deepEqual(optionsOf(['--twice', '-j', '7', '--seed', '3', '--show', '0']), { ...optionsOf(['--twice']), jobs: 7, seed: 3, show: 0 });
  const refused = [['--frobnicate'], ['--against'], ['--a', 'x.html'], ['--twice', '--list'], ['--twice', '--jobs', '0'], ['--twice', '--seed', '1.5']];
  for (const args of refused) assert.throws(() => optionsOf(args), Error, args.join(' '));
  assert.throws(() => chosen('--twice', '--filter', 'no such walk'), /no walk's name/);
});

test('the command: two small pages that part at one number are told so, with the call and the place; and its exit codes', () => inFolder((at) => {
  const script = (n) => `const c = document.getElementById('c2').getContext('2d');
    addEventListener('pointerdown', function stroke(e) { c.beginPath(); c.lineTo(e.clientX, ${n}); });`;
  fs.writeFileSync(at('a.html'), page(script(7)));
  fs.writeFileSync(at('b.html'), page(script(7.5)));
  fs.writeFileSync(at('rules.mjs'), `export const rules = [{ name: 'a lower stroke', why: 'this test', same: (a, b) => [a, b].every((l) => /^paint #c2 2 /.test(l)) }];`);
  const two = ['--a', at('a.html'), '--b', at('b.html'), '--filter', '02 laptop', '--jobs', '2'];
  let r = run('page-twin.mjs', ...two, '--keep', at('logs'));
  assert.equal(r.status, 1, r.stdout + r.stderr);
  for (const re of [
    /02 laptop #k=3333&print=weave&chart=klein: PARTS in the walk, at line \d+ of \d+ and \d+ of \d+/,
    /visit 1, frame \d+, after > \{"act":"down",/, /\n {4}- \d+ {4}lineTo\([\d.]+, 7\)\n/, /\n {4}\+ \d+ {4}lineTo\([\d.]+, 7\.5\)\n/,
    /\n0 of 1 the same, 1 part; \d+ lines/,
  ]) assert.match(r.stdout, re);
  assert.deepEqual(fs.readdirSync(at('logs')).sort(), ['a', 'b'].map((side) => `02_laptop_k=3333_print=weave_chart=klein.${side}.log`));
  r = run('page-twin.mjs', ...two, '--rules', at('rules.mjs'));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /let pass: a lower stroke: \d+ lines in 1 walk\n/);
  // (one word of the HTML another: no walk comes to it, and it is told)
  fs.writeFileSync(at('c.html'), page(script(7)).replace('<title>small', '<title>little'));
  r = run('page-twin.mjs', '--a', at('a.html'), '--b', at('c.html'), '--filter', '02 laptop');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /the HTML and the style sheet: PART: 1 line gone, 1 come, \d+ lines\n {4}- <title>small<\/title>\n {4}\+ <title>little<\/title>\n/);
  assert.match(r.stdout, /\n0 of 1 the same, 1 part, the HTML or the style sheet is another; /);
  r = run('page-twin.mjs', '--a', at('a.html'), '--b', at('a.html'));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /one page, byte for byte/);
  r = run('page-twin.mjs', '--against', 'no-such-commit');
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /^page-twin: no-such-commit is no commit here/);
}));

// ---------------------------------------------------------------------------------------------- this tree's page

test('this tree\'s page: against itself the same; with one number changed, told, with the function and the file it is in', () => inFolder(async (at, dir) => {
  const build = run('build.mjs', '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet');
  assert.equal(build.status, 0, build.stderr);
  // (the governor's rest, 680 ms after the last frame that moved: src/page-lod.js, scheduleGovRest)
  const html = fs.readFileSync(at('index.html'), 'utf8'), text = 'setTimeout(askForRest, 680);';
  assert.equal(html.split(text).length - 1, 1, `the text to change stands once in the page: ${text} (choose another that a drag comes to)`);
  fs.writeFileSync(at('changed.html'), html.replace(text, 'setTimeout(askForRest, 681);'));
  const place = { x: 0.52, y: 0.5, type: 'mouse' }, walk = { id: 'a short one', device: 'laptop', address: '#k=2222&print=chain', theme: 'dark', steps: [
    { act: 'down', ...place, x: 0.5 }, { act: 'move', ...place }, { act: 'up', ...place }, { act: 'run', js: 'o.setMain("surface")' }, REST, { act: 'rest', ms: 40 }, ...rest(2),
  ] };
  const [a, b, c] = await Promise.all([
    playApart({ file: at('index.html'), walk }), playApart({ file: at('index.html'), walk }), playApart({ file: at('changed.html'), walk, where: true }),
  ]);
  for (const r of [a, b, c]) assert.equal(r.fell, undefined);
  assert.deepEqual(a.lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn))/.test(l)), [], 'the page runs without an error');
  assert.deepEqual(a.lines.filter((l) => /^says \S+ threw /.test(l)), [], 'it has an answer to every question (play.mjs, ALWAYS and AT_MARKS)');
  assert.deepEqual(compareLogs(a.lines, b.lines), { same: true, apart: null, orders: [], passed: new Map() });
  assert.deepEqual(b.looked, a.looked);
  const { apart } = compareLogs(a.lines, c.lines);
  assert.match(a.lines[apart.a], /^setTimeout \d+ 680$/);
  assert.match(c.lines[apart.b], /^setTimeout \d+ 681$/);
  assert.equal(c.where[apart.b][0], 'scheduleGovRest (src/page-lod.js)');
  // (and it was the whole page: it drew on its canvases, said what it is, and came back to where it had been)
  for (const [what, re] of Object.entries({
    'the pane': /^paint #c2 \d+ /, 'its card': /^paint canvas\(\S+\) \d+ /, 'the surface': /^paint #c3 \d+ /, 'its state': /^says state\.sig "2222"$/,
    'the second visit': /^== the page opens at \S+#\S*k=2222/,
  })) assert.ok(a.lines.some((l) => re.test(l)), what);
  // The Clocks and Draw by the painters that a browser has them from: at every pixel on a hyperbolic surface, on a ball, and laid by the
  // card while they move. (Until Thu 24 Dec 2026 all of it was laid on a plain canvas here: the card did not know a texture of theirs,
  // and no ground was known. Both sides of a comparison did that alike, so none told of it.)
  const state = { act: 'run', js: 'const c = o.clocks(), d = o.draw(); return d.on ? "drawn " + d.mesh.on : [c.fold ? "pixels" : c.ball ? "ball" : "laid", c.shutter, c.mesh].join(" ")' };
  const wheel = Array.from({ length: 4 }, () => ({ act: 'wheel', ...place, dx: 24, dy: 12 }));
  const painters = Object.entries({
    '3333&print=clocks': ['pixels  false', 'pixels pane true'], '333&print=clocks&chart=riemann': ['ball  true', 'ball  true'],
    '532&print=clocks': ['laid  false', 'laid own true'], '3333&print=draw': ['drawn false', 'drawn true'],
  });
  const by = await Promise.all(painters.map(([address]) => playApart({ file: at('index.html'), walk: { ...walk, id: 'the painters', address: `#k=${address}`, steps: [...rest(90), state, ...wheel, state] } })));
  painters.forEach(([address, want], i) => assert.deepEqual(by[i].lines.filter((l) => l.startsWith('  gives ')), want.map((w) => `  gives "${w}"`), address));
}));
