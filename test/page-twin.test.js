// The whole page, twice, in Node (tools/page-twin.mjs, tools/lib/page-twin/), held to what it promises: a page against itself
// is the same; one number changed is told, with its place; nothing the page sends leaves the process; and what two builds may
// do differently is that and no more. Most of it on small pages written here, which play in a blink; then this tree's own.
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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), TOOL = path.join(REPO, 'tools', 'page-twin.mjs');
const cleanEnv = () => { const env = { ...process.env }; delete env.NODE_TEST_CONTEXT; return env; };
const tool = (...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd: REPO, encoding: 'utf8', env: cleanEnv(), maxBuffer: 1 << 26 });

/** A small page with what the hand asks of the real one: the pane and the surface, and an object that says where it is. */
const page = (script, { css = '', body = '' } = {}) => `<!doctype html><html lang="en"><head><title>small</title><style>${css}</style></head><body>
<div id="slot-main"><div id="stage2" class="stage" data-pane="0"><canvas id="c2"></canvas></div></div><div id="slot-small"><canvas id="c3"></canvas></div>${body}
<script>window.orbiflow = { state: () => ({ address: location.hash }) };\n${script}</script></body></html>`;
const WALK = { id: 'small', device: 'laptop', address: '#k=1', theme: 'dark', steps: [{ act: 'rest' }] };
const logOf = async (script, { steps = WALK.steps, ...more } = {}, parts) => (await play({ html: page(script, parts), walk: { ...WALK, ...more, steps } })).lines;
/** What a page writes to its console, a line each (of its first visit). */
const saidBy = async (...a) => { const lines = await logOf(...a), end = lines.findIndex((l, i) => i && l.startsWith('== the page opens')); return lines.slice(0, end).filter((l) => l.startsWith('console.log ')).map((l) => l.slice(12)); };

// ---------------------------------------------------------------------------------------------- nothing leaves

test('nothing leaves the process: every way out writes into the log what was sent, and hears what a page without a network hears', async () => {
  const reached = [], server = http.createServer((q, r) => { reached.push(q.url); r.end('{}'); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${server.address().port}`;
  try {
    const lines = await logOf(`
      const at = ${JSON.stringify(at)}, tell = (way) => (e) => console.log(way + ': ' + (e.message || e.type) + (e.code ? ' ' + e.code : ''));
      fetch(at + '/fetch', { method: 'POST', body: 'one' }).then(tell('fetch came'), (e) => console.log('fetch: ' + (e instanceof TypeError) + ' ' + e.message));
      console.log('beacon: ' + navigator.sendBeacon(at + '/beacon', new Blob(['two'])));
      const x = new XMLHttpRequest(); x.open('POST', at + '/xhr'); x.onerror = tell('xhr'); x.onload = tell('xhr came'); x.send('three');
      const s = new WebSocket(at.replace('http', 'ws') + '/ws'); s.onopen = tell('socket opened'); s.onerror = tell('socket'); s.onclose = tell('socket');
      const v = new EventSource(at + '/events'); v.onerror = tell('events');
      const w = new Worker(URL.createObjectURL(new Blob(['onmessage = () => postMessage([typeof fetch, typeof XMLHttpRequest, typeof importScripts].join(" "));'])));
      w.onmessage = (e) => console.log('worker: ' + e.data); w.postMessage(0);
      import(at + '/module.js').then(tell('module came'), () => console.log('module: refused'));
      new Image().src = at + '/image.png';
      const l = document.createElement('script'); l.src = at + '/script.js'; document.head.append(l);
      console.log(['process', 'require', 'module', 'global', 'Buffer', 'setImmediate', 'Deno'].map((n) => typeof globalThis[n]).join(' '));
    `, { steps: Array.from({ length: 8 }, () => ({ act: 'rest', ms: 800 })) });
    await new Promise((r) => { setTimeout(r, 150); });
    assert.deepEqual(reached, [], 'what reached the server');
    const has = (l) => assert.ok(lines.includes(l), `the log has: ${l}\n${lines.filter((x) => /^console|^fetch|^beacon|^request|^socket|^event/.test(x)).join('\n')}`);
    for (const l of [`fetch POST ${at}/fetch one`, `beacon ${at}/beacon two`, `request POST ${at}/xhr three`, `socket ${at.replace('http', 'ws')}/ws`, `event source ${at}/events`]) has(l);
    for (const l of ['fetch: true Failed to fetch', 'beacon: true', 'xhr: error', 'socket: error', 'socket: close 1006', 'events: error', 'worker: undefined undefined undefined', 'module: refused']) has(`console.log ${l}`);
    has('console.log undefined undefined undefined undefined undefined undefined undefined');
    assert.ok(!lines.some((l) => / came: | opened: /.test(l)), 'nothing answered');
  } finally { server.close(); }
});

// ---------------------------------------------------------------------------------------------- the same, always

test('a page against itself is one log: its numbers, its clock, its promises, its worker and its storage are the same every time', async () => {
  const script = `
    const c = document.getElementById('c2').getContext('2d');
    localStorage.setItem('visits', 1 + Number(localStorage.getItem('visits')));
    console.log('visit', localStorage.getItem('visits'), Math.random(), new Date().toISOString(), Date.now() - performance.timeOrigin, crypto.randomUUID());
    const w = new Worker(URL.createObjectURL(new Blob(['onmessage = (e) => postMessage(Float32Array.of(e.data[0] * Math.random()));'])));
    w.onmessage = (e) => { console.log('worker', e.data instanceof Float32Array, e.data.length); c.fillRect(0, 0, e.data[0] > 0, 1); };
    w.postMessage(new Float32Array([3]));
    setInterval(() => c.fillText(performance.now().toFixed(3), 1, 2), 40);
    (async () => { for (let i = 0; i < 5; i++) { await null; await new Promise((r) => setTimeout(r, 7)); console.log('turn', i, performance.now()); } })();
    requestAnimationFrame(function step(t) { c.lineTo(t, Math.random()); if (t < 1300) requestAnimationFrame(step); });
    new ResizeObserver((l) => console.log('size', l[0].contentRect.width)).observe(document.getElementById('c2'));
  `, steps = [{ act: 'rest' }, { act: 'down', x: 0.5, y: 0.5, type: 'mouse' }, { act: 'up', x: 0.5, y: 0.5, type: 'mouse', click: true }, { act: 'size', dw: -300, dh: 0 }, ...Array.from({ length: 9 }, () => ({ act: 'rest' }))];
  // (once in this thread, once more, and once in a thread of its own while this one is kept busy)
  const [first, second] = [await logOf(script, { steps }), await logOf(script, { steps })];
  assert.deepEqual(second, first);
  assert.ok(first.some((l) => l.startsWith('console.log visit 1 ')) && first.some((l) => l.startsWith('console.log visit 2 ')), 'the second visit finds what the first one kept');
  assert.ok(first.some((l) => l.startsWith('console.log worker true 1')), 'a worker\'s array is one of the page\'s own kind');
  assert.ok(first.some((l) => /^console\.log size 1405$/.test(l)), 'the window made smaller is told');
  assert.ok(first.some((l) => /^paint #c2 \d+ [0-9a-f]{8}$/.test(l)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-twin-test-')), file = path.join(dir, 'small.html');
  try {
    fs.writeFileSync(file, page(script));
    const apart = playApart({ file, walk: { ...WALK, steps } });
    for (const until = Date.now() + 120; Date.now() < until;);
    assert.deepEqual((await apart).lines, first);
    assert.match((await playApart({ file, walk: { ...WALK, steps: [{ act: 'no such act' }] } })).lines.join('\n'), /ERROR .*is not a function/, 'a step it does not know is an error of the walk');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('what a canvas is told: every bit of it is in the line, and a copy taken before a stroke is not one taken after', async () => {
  const painted = async (script) => (await logOf(`const c = document.getElementById('c2').getContext('2d'), g = document.getElementById('c3').getContext('webgl2'), big = new Float32Array(5000);\n${script}`)).filter((l) => l.startsWith('paint ')).join('\n');
  const differ = async (what, a, b) => assert.notEqual(await painted(a), await painted(b), what);
  const same = async (what, a, b) => assert.equal(await painted(a), await painted(b), what);
  await same('itself', 'c.moveTo(1, 2);', 'c.moveTo(1, 2);');
  await differ('one number, by its last bit', 'c.moveTo(0.3, 2);', 'c.moveTo(0.1 + 0.2, 2);');
  await differ('zero and minus zero', 'c.moveTo(0, 2);', 'c.moveTo(-0, 2);');
  await differ('two signs turned', 'c.moveTo(3, 5);', 'c.moveTo(-3, -5);');
  await differ('two numbers changed over', 'c.moveTo(3, 5);', 'c.moveTo(5, 3);');
  await differ('the last value of a long array', 'g.bufferData(g.ARRAY_BUFFER, big, g.STATIC_DRAW);', 'big[4999] = 1e-9; g.bufferData(g.ARRAY_BUFFER, big, g.STATIC_DRAW);');
  await differ('one letter of a shader', 'g.shaderSource(g.createShader(g.VERTEX_SHADER), "void main() { x = 1.0; }");', 'g.shaderSource(g.createShader(g.VERTEX_SHADER), "void main() { x = 1.1; }");');
  await differ('a path by how it was made', 'const p = new Path2D(); p.lineTo(1, 1); c.fill(p);', 'const p = new Path2D(); p.lineTo(1, 2); c.fill(p);');
  await differ('a copy before the stroke, and after it', 'c.fillRect(0, 0, 9, 9); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, document.getElementById("c2"));',
    'g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, document.getElementById("c2")); c.fillRect(0, 0, 9, 9);');
  await same('a question to the card changes nothing', 'g.clear(g.COLOR_BUFFER_BIT);', 'g.getParameter(g.VIEWPORT); g.clear(g.COLOR_BUFFER_BIT);');
});

// ---------------------------------------------------------------------------------------------- the stand-in

test('the stand-in answers as a browser: events, selectors, what is shown, presses, media, the card', async () => {
  const events = await saidBy(`
    const [outer, inner] = ['outer', 'inner'].map((id) => document.getElementById(id)), said = [];
    for (const [name, el] of [['window', window], ['outer', outer], ['inner', inner]]) for (const capture of [false, true]) el.addEventListener('ping', (e) => said.push(name + (capture ? ' down ' : ' up ') + e.eventPhase), capture);
    inner.dispatchEvent(new CustomEvent('ping', { bubbles: true })); console.log(said.splice(0).join(', '));
    outer.addEventListener('ping', (e) => e.stopPropagation(), true); inner.dispatchEvent(new Event('ping', { bubbles: true })); console.log(said.splice(0).join(', '));
    const once = () => said.push('once'); inner.addEventListener('pong', once, { once: true }); inner.addEventListener('pong', once); inner.dispatchEvent(new Event('pong')); inner.dispatchEvent(new Event('pong')); console.log(said.join());
    inner.addEventListener('no', (e) => e.preventDefault()); console.log(inner.dispatchEvent(new Event('no', { cancelable: true })), inner.dispatchEvent(new Event('no')));
  `, {}, { body: '<div id="outer"><b id="inner"></b></div>' });
  assert.deepEqual(events, ['window down 1, outer down 1, inner down 2, inner up 2, outer up 3, window up 3', 'window down 1, outer down 1', 'once', 'false true']);

  const body = '<ul id="list" class="a b"><li class="x">1</li><li data-n="2" hidden>2</li><li class="x y"><b>3</b> &amp; more</li></ul><details id="d"><summary>open</summary><p id="in">in it</p></details><label id="l">w<input type="checkbox" id="box"></label><input id="r" type="range" min="0" max="10" step="3" value="7">';
  const tree = await saidBy(`
    const ask = (s) => document.querySelectorAll(s).map((e) => e.textContent.trim()).join('|');
    console.log(['li.x', 'ul > li:not(.x)', '.x:nth-child(2n+1)', 'li + li', 'li:first-child ~ .y b', '[data-n="2"], .y', '.a.b li:has(b)', ':is(b, summary)'].map(ask).join(' / '));
    console.log(list.outerHTML);
    const shown = (e) => e.getClientRects().length; console.log([list, list.children[1], document.getElementById('in'), document.querySelector('.y')].map(shown).join());
    d.firstElementChild.click(); console.log(shown(document.getElementById('in')), d.open); box.addEventListener('change', () => console.log('changed', box.checked)); l.click();
    r.value = 8; console.log(r.value, r.valueAsNumber); list.dataset.manyWords = 1; console.log(list.getAttribute('data-many-words'), getComputedStyle(list).getPropertyValue('--gap'));
    try { document.querySelector('li:nope('); } catch (e) { console.log(e.name); }
  `.replaceAll('list', "document.getElementById('list')").replace(/\b(d|box|l|r)\b(?=\.)/g, "document.getElementById('$1')").replace(/'(\w+)'\)'\)/g, "'$1')"), {}, { body, css: '#list { --gap: 4px } @media (max-width: 900px) { #list { display: none } } .y { display: none }' });
  assert.deepEqual(tree, [
    '1|3 & more / 2 / 1|3 & more / 2|3 & more / 3 / 2|3 & more / 3 & more / 3|open',
    '<ul id="list" class="a b"><li class="x">1</li><li data-n="2" hidden="">2</li><li class="x y"><b>3</b> &amp; more</li></ul>',
    '1,0,0,0', '1 true', 'changed true', '9 9', '1 4px', 'SyntaxError',
  ]);

  const card = `const g = document.getElementById('c2').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'), p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, 'layout(location = 3) in vec2 at; void main() {}'], [g.FRAGMENT_SHADER, 'uniform float a, b[4];\\nuniform sampler2D tex; void main() {}']]) { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); g.attachShader(p, x); }
    g.linkProgram(p); console.log(g.getParameter(e.UNMASKED_RENDERER_WEBGL), !!g.getExtension('KHR_parallel_shader_compile'), g.getProgramParameter(p, g.ACTIVE_UNIFORMS), g.getAttribLocation(p, 'at'), !!g.getUniformLocation(p, 'b[2]'), g.getUniformLocation(p, 'none'), g.NO_SUCH, typeof g.noSuch);
    console.log(matchMedia('(pointer: coarse) and (max-width: 500px)').matches, matchMedia('(prefers-color-scheme: light)').matches, devicePixelRatio, innerWidth, /iPad|Android|Macintosh/.exec(navigator.userAgent)[0], navigator.vendor);`;
  assert.deepEqual(await saidBy(card), ['ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version) true 3 3 true null undefined undefined', 'false false 2 1705 Macintosh Google Inc.']);
  assert.deepEqual((await saidBy(card, { device: 'pixel-9', theme: 'light' }))[1], 'true true 2.25 448 Android Google Inc.');
  assert.deepEqual((await saidBy(card, { device: 'ipad-chrome' })).map((l) => l.replace(/ 3 3 .*/, '')), ['Apple GPU false', 'false false 2 1376 iPad Apple Computer, Inc.']);
});

test('the hand: a press on the picture, a key, a field, a slider and a drawn walk reach the page as a browser would tell them', async () => {
  const script = `for (const t of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel', 'keydown', 'beforeinput', 'input', 'change', 'contextmenu', 'focusin']) addEventListener(t, (e) => console.log(t, e.target.id || e.target.localName, e.key || e.data || Math.round(e.clientX) || e.target.value || '', e.isTrusted), true);`;
  const body = '<input id="field"><input id="range" type="range" min="0" max="1" step="0.1"><button id="go">go</button>';
  const steps = [
    { act: 'down', x: 0.5, y: 0.5, type: 'mouse' }, { act: 'move', x: 0.6, y: 0.5, type: 'mouse' }, { act: 'up', x: 0.6, y: 0.5, type: 'mouse', click: true }, { act: 'wheel', x: 0.5, y: 0.5, dx: 0, dy: 1 },
    { act: 'write', on: '#field', text: 'ab', end: 'Enter' }, { act: 'range', on: '#range', f: 0.34 }, { act: 'range', on: '#range', f: 0.34, last: true }, { act: 'click', on: '#go' }, { act: 'key', key: 'Shift+a' }, { act: 'rightclick', x: 0.1, y: 0.1 },
    { act: 'run', js: 'return { a: -0, b: NaN, c: 1 }' }, { act: 'hide' }, { act: 'show' },
  ];
  const lines = await logOf(script, { steps }, { body }), said = lines.slice(0, lines.indexOf('== frame 13')).filter((l) => l.startsWith('console.log ')).map((l) => l.slice(12));
  assert.deepEqual(said, [
    'pointerdown c2 853 true', 'pointermove c2 1023 true', 'pointerup c2 1023 true', 'click c2 1023 true', 'wheel c2 853 true', 'focusin field  true', 'keydown field a true', 'beforeinput field a true', 'input field a true',
    'keydown field b true', 'beforeinput field b true', 'input field b true', 'keydown field Enter true', 'input range 0.3 true', 'change range 0.3 true', 'pointerdown go 216 true', 'focusin go  true', 'pointerup go 216 true', 'click go 216 true',
    'keydown go A true'.replace('A', 'a'), 'contextmenu c2 171 true',
  ]);
  assert.ok(lines.includes('  gives {"a":"(-0)","b":"(NaN)","c":1}'), 'what JSON drops is kept');
  // every act a walk names is one the hand has, and a walk is the same for the same seed
  const acts = new Set([...ADDRESSES.flatMap((a) => randomWalk(a, { seed: 3 })), ...TOURS.flatMap((t) => t.steps)].map((s) => s.act));
  assert.deepEqual([...acts].filter((a) => a !== 'mark' && !ACTS[a]), []);
  assert.deepEqual(Object.keys(ACTS).filter((a) => !acts.has(a)), [], 'acts no walk uses');
  assert.deepEqual(randomWalk(ADDRESSES[7]), randomWalk(ADDRESSES[7]));
  assert.notDeepEqual(randomWalk(ADDRESSES[7]), randomWalk(ADDRESSES[7], { seed: 2 }));
  const ids = [...ADDRESSES, ...TOURS].map((w) => w.id);
  assert.equal(new Set(ids).size, ids.length, 'each walk has a name of its own');
  assert.deepEqual(SAMPLE.filter((id) => !ids.includes(id)), [], 'the sample names walks that are there');
  assert.ok(SAMPLE.length >= 10 && SAMPLE.length <= 15, `${SAMPLE.length} walks in the sample`);
});

// ---------------------------------------------------------------------------------------------- the comparison

const LOG = ['== the page opens at x', 'listen #a click {}', 'listen #b click {passive:true}', 'listen window resize false', 'media (hover)', 'says flags {"p":1,"q":{"r":2}}', '== frame 0', '> {"act":"down"}', 'class #a add on', 'listen #a click {}', 'listen #a click {passive:true}', '== frame 1', '  gives {"n":1,"flags":{"p":1,"q":2}}', '== frame 2',
  '== the page opens at y', 'media (hover)', '== frame 0', 'class #b add on', '== frame 1'];
const changed = (edits) => { const l = [...LOG]; for (const [at, line] of edits) l[at] = line; return l; };

test('two logs: what may differ is let pass and counted, and nothing else is', () => {
  const verdict = (b, o) => { const v = compareLogs(LOG, b, o); return { same: v.same, apart: v.apart && [v.apart.part, v.apart.a], orders: v.orders.map((x) => [x.part, x.moved]), passed: Object.fromEntries(v.passed) }; };
  assert.deepEqual(verdict([...LOG]), { same: true, apart: null, orders: [], passed: {} });
  // the flags and the knobs in another order; a value of one that is another
  assert.deepEqual(verdict(changed([[5, 'says flags {"q":{"r":2},"p":1}'], [12, '  gives {"n":1,"flags":{"q":2,"p":1}}']])), { same: true, apart: null, orders: [], passed: { 'the flags or the knobs in another order': 2 } });
  assert.deepEqual(verdict(changed([[5, 'says flags {"q":{"r":3},"p":1}']])).apart, ['the opening', 5]);
  assert.deepEqual(verdict(changed([[12, '  gives {"flags":{"p":1,"q":2},"n":1}']])).apart, ['the walk', 12], 'the order of anything else');
  // listeners on different things in another order; on one thing, for one kind of event; one more, one fewer, another option
  const LISTENERS = 'listeners and observers of different things in another order';
  assert.deepEqual(verdict(changed([[1, LOG[3]], [2, LOG[1]], [3, LOG[2]]])), { same: true, apart: null, orders: [], passed: { [LISTENERS]: 3 } });
  // an observer set before a listener or after it; two observers of one kind changed over
  const [listen, one, two, seen] = ['listen window blur false', 'observe ResizeObserver #a', 'observe ResizeObserver #b', 'observe IntersectionObserver #a'], opening = (...l) => compareLogs([one, two, listen, seen], l);
  assert.deepEqual([...opening(listen, one, seen, two).passed], [[LISTENERS, 4]]);
  assert.equal(opening(two, one, listen, seen).same, false);
  assert.deepEqual(verdict(changed([[9, LOG[10]], [10, LOG[9]]])).apart, ['the walk', 9]);
  assert.deepEqual(verdict(changed([[2, 'listen #b click {}']])).apart, ['the opening', 1 + 1]);
  assert.deepEqual(verdict([...LOG.slice(0, 11), 'listen #c click {}', ...LOG.slice(11)]).apart, ['the walk', 11]);
  // an opening with its lines in another order is told as that, and the rest is still held; with the option it passes; a walk never does
  const turned = changed([[3, LOG[4]], [4, LOG[3]]]);
  assert.deepEqual(verdict(turned), { same: false, apart: null, orders: [['the opening', [4]]], passed: {} });
  assert.deepEqual(verdict(turned.with(17, 'class #b add off')).apart, ['the second visit', 17]);
  assert.deepEqual(verdict(turned, { openingAnyOrder: true }), { same: true, apart: null, orders: [], passed: { [OPENING]: 1 } });
  assert.deepEqual(verdict(changed([[7, LOG[8]], [8, LOG[7]]]), { openingAnyOrder: true }).apart, ['the walk', 7]);
  // one log goes on where the other ends, or is never opened again
  assert.deepEqual(verdict(LOG.slice(0, -1)).apart, ['the second visit', 18]);
  assert.deepEqual(verdict(LOG.slice(0, 14)).apart, ['the opening of the second visit', 14]);
  // a change's own rules: a line that may say another thing, and one that is left out; the places are the logs' own
  const rules = checkRules([{ name: 'on is off', why: 'a test', same: (a, b) => a === b.replace('off', 'on') }, { name: 'no media', why: 'a test', drop: (l) => l.startsWith('media ') }], 'here');
  assert.deepEqual(verdict(changed([[8, 'class #a add off']]).filter((l) => !l.startsWith('media ')), { rules }), { same: true, apart: null, orders: [], passed: { 'on is off': 1, 'no media': 2 } });
  assert.deepEqual(verdict(changed([[17, 'class #c add on']]).filter((l) => !l.startsWith('media ')), { rules }).apart, ['the second visit', 17]);
  assert.throws(() => checkRules([{ name: 'x', same() {} }], 'here'), /a why/);
  assert.throws(() => checkRules(undefined, 'here'), /no list of rules/);
  assert.deepEqual(momentOf(LOG, 9), { visit: 1, frame: 1, hand: '> {"act":"down"}' });
  assert.deepEqual(momentOf(LOG, 17), { visit: 2, frame: 1, hand: '' });
});

test('the command: two small pages that part at one number are told so, with the call, the function and the place; exit codes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-twin-test-')), at = (name) => path.join(dir, name);
  const script = (n) => `const c = document.getElementById('c2').getContext('2d');\nfunction stroke(x) {\n  c.beginPath();\n  c.lineTo(x, ${n});\n}\naddEventListener('pointerdown', (e) => stroke(e.clientX));`;
  try {
    for (const [name, n] of [['a', 7], ['b', 7.5]]) fs.writeFileSync(at(`${name}.html`), page(script(n)));
    fs.writeFileSync(at('rules.mjs'), 'export const rules = [{ name: "the stroke is lower", why: "this test", same: (a, b) => /^paint #c2 2 /.test(a) && /^paint #c2 2 /.test(b) }];\n');
    const walk = ['--filter', '02 laptop', '--jobs', '2'];
    let r = tool('--a', at('a.html'), '--b', at('b.html'), ...walk, '--keep', at('logs'));
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /02 laptop #k=3333&print=weave&chart=klein: PARTS in the walk, at line \d+ of \d+ and \d+ of \d+/);
    assert.match(r.stdout, /visit 1, frame \d+, after > \{"act":"down",/);
    assert.match(r.stdout, /\n {4}- \d+ {4}lineTo\([\d.]+, 7\)\n/);
    assert.match(r.stdout, /\n {4}\+ \d+ {4}lineTo\([\d.]+, 7\.5\)\n/);
    assert.match(r.stdout, /\n0 of 1 the same, 1 part; \d+ lines/);
    assert.deepEqual(fs.readdirSync(at('logs')).sort(), ['02_laptop_k=3333_print=weave_chart=klein.a.log', '02_laptop_k=3333_print=weave_chart=klein.b.log']);
    r = tool('--a', at('a.html'), '--b', at('b.html'), ...walk, '--rules', at('rules.mjs'));
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /let pass: the stroke is lower, \d+ lines/);
    r = tool('--a', at('a.html'), '--b', at('a.html'), ...walk);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /one page, byte for byte/);
    r = tool('--against', 'no-such-commit');
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /^page-twin: no-such-commit is no commit here/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the command line: which walks it plays, and what it will not take', () => {
  const chosen = (...args) => walksOf(optionsOf(args)).map((w) => w.id);
  assert.deepEqual(chosen('--twice').sort(), [...SAMPLE].sort(), 'the sample, where nothing is said');
  assert.equal(chosen('--twice', '--full').length, ADDRESSES.length + TOURS.length);
  assert.ok(chosen('--twice', '--filter', 'chart=klein').includes('02 laptop #k=3333&print=weave&chart=klein'), 'a filter looks among all of them');
  assert.deepEqual(chosen('--twice', '--filter', 'of the ball', '--sample'), SAMPLE.filter((id) => id.includes('of the ball')), 'or among the sample');
  assert.deepEqual(optionsOf(['--twice', '-j', '7', '--seed', '3', '--show', '0']), { ...optionsOf(['--twice']), jobs: 7, seed: 3, show: 0 });
  for (const args of [['--frobnicate'], ['--against'], ['--a', 'x.html'], ['--twice', '--list'], ['--twice', '--jobs', '0'], ['--twice', '--seed', '1.5']]) assert.throws(() => optionsOf(args), Error, args.join(' '));
  assert.throws(() => chosen('--twice', '--filter', 'no such walk'), /no walk's name/);
});

// ---------------------------------------------------------------------------------------------- this tree's page

test('this tree\'s page: against itself the same; with one number changed, told, with the function and the file it is in', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-twin-test-')), file = path.join(dir, 'index.html'), other = path.join(dir, 'changed.html');
  try {
    const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env: cleanEnv() });
    assert.equal(build.status, 0, build.stderr);
    // (the governor's rest, 680 ms after the last frame that moved: src/page-lod.js, scheduleGovRest)
    const html = fs.readFileSync(file, 'utf8'), text = '}, 680);';
    assert.equal(html.split(text).length - 1, 1, `the text to change stands once in the page: ${text} (choose another that a drag comes to)`);
    fs.writeFileSync(other, html.replace(text, '}, 681);'));
    const type = 'mouse', walk = { id: 'a short one', device: 'laptop', address: '#k=2222&print=chain', theme: 'dark', steps: [
      { act: 'down', x: 0.5, y: 0.5, type }, { act: 'move', x: 0.52, y: 0.5, type }, { act: 'up', x: 0.52, y: 0.5, type }, { act: 'run', js: 'o.setMain("surface")' },
      ...[17, 40, 17, 17].map((ms) => ({ act: 'rest', ms })),
    ] };
    const [a, b, c] = await Promise.all([{ file }, { file }, { file: other, where: true }].map((job) => playApart({ ...job, walk })));
    for (const r of [a, b, c]) assert.equal(r.fell, undefined);
    assert.deepEqual(a.lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn))/.test(l)), [], 'the page runs without an error');
    assert.deepEqual(compareLogs(a.lines, b.lines), { same: true, apart: null, orders: [], passed: new Map() });
    assert.deepEqual(b.looked, a.looked);
    const { apart } = compareLogs(a.lines, c.lines);
    assert.match(a.lines[apart.a], /^setTimeout \d+ 680$/);
    assert.match(c.lines[apart.b], /^setTimeout \d+ 681$/);
    assert.match(c.where[apart.b][0], /^scheduleGovRest \(src\/page-lod\.js\)$/);
    // (and it was the whole page: it drew on its canvases, said what it is, and came back to where it had been)
    for (const [what, re] of [['the pane', /^paint #c2 \d+ /], ['its card', /^paint canvas\(\S+\) \d+ /], ['the surface', /^paint #c3 \d+ /], ['its state', /^says state\.sig "2222"$/], ['its second visit', /^== the page opens at \S+#\S*k=2222/]]) assert.ok(a.lines.some((l) => re.test(l)), what);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
