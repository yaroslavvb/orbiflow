// zip-address.test.js — the patch of Zip it up in the address: how a hand has turned it and how near it is, on the whole built page in Node (tools/lib/page-twin/). Until Wed 30 Dec 2026 the address had the step alone: a link that was made at a turned ball, or a reload,
// opened it from the front again (found by a pass over the live page; his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app"; DESIGN_PRINCIPLES.md, 5: every piece of state is in the address).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { lookOf, patchToken } from '../src/page-address.js';
import { decode } from '../src/model.js';
import { qAngle, qMul, qAxisAngle, qNormalize, viewFromAzEl, ZOOM_MAX, ZOOM_MIN } from '../src/vendor/zipper/render3d-camera.js';
import { rng } from './support.js';

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['chain'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
const patchIn = (words) => lookOf(`#k=oo&tab=surface&${words}`, decode('k=oo'), OPTS).patch, front = viewFromAzEl().q;

test('the word says any turn, any nearness and what two taps have taken it aside, says the same when it is read and said again, and is not there for a patch that stands as it opens', () => {
  const r = rng(5), some = (a, b) => a + (b - a) * r();
  assert.equal(patchToken({ q: front, zoom: 1, put: [0.4, 0.2] }), '', 'as it opens, wherever the figure stands in its pane: put has that');
  assert.equal(patchToken({ q: front.map((x) => -x), zoom: 1 }), '', 'the same turn by the other four numbers');
  assert.equal(patchToken(), '', 'none is up');
  for (let i = 0; i < 400; i++) {
    const q = qNormalize(qMul(qAxisAngle(some(-1, 1), some(-1, 1), some(-1, 1), some(0.01, 6)), front)), zoom = i % 5 ? some(ZOOM_MIN, ZOOM_MAX) : 1, lean = i % 3 || zoom <= 1 ? undefined : [some(-0.9, 0.9), some(-0.9, 0.9), some(ZOOM_MIN, zoom)];
    const word = patchToken({ q, zoom, ...(lean && { lean }) }), back = patchIn(`zip=2&patch=${word}`);
    assert.match(word, /^-?[\d.]+(_-?[\d.]+){4}((_-?[\d.]+){3})?$/, word);
    assert.ok(qAngle(back.q, q) < 1e-6 && Math.abs(back.zoom - zoom) <= 5.01e-4, `${word}: ${qAngle(back.q, q)}, ${back.zoom - zoom}`);
    if (lean) assert.ok(back.lean.every((x, k) => Math.abs(x - lean[k]) <= 5.01e-4), word); else assert.equal(back.lean, undefined);
    assert.equal(patchToken(back), word);
  }
  for (const zoom of [ZOOM_MIN, ZOOM_MAX]) assert.ok(patchToken({ q: front, zoom }), 'nearer alone, or farther');
});

test('an address without the word, or with one that says nothing, opens the patch as ever', () => {
  assert.equal(patchIn('zip=2.4'), null);
  for (const bad of ['', '1', '0_0_0_0_1', '0_0_0_1', '0_0_0_1_0', '0_0_0_1_-2', '0_0_0_1_x', '0_0_0_1_1_2', 'a_b_c_d_e', '0_0_0_1_1_200_0_1']) assert.equal(patchIn(`zip=2&patch=${bad}`), null, bad);
  // (and the shape's own eye under it is another thing)
  const look = lookOf('#k=oo&tab=surface&eye=0.5_0.3_1.4&zip=2&patch=0.4_0_0_0.9_1.2', decode('k=oo'), OPTS);
  assert.deepEqual([look.eye.az, look.eye.el, look.eye.zoom, look.patch.zoom, look.zip], [0.5, 0.3, 1.4, 1.2, 2]);
});

// ---- the page
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-address-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;                                // (the runner would take the build for a test)
const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), inPage = (js) => ({ act: 'run', js });
/** What is in the bar, the address that the page would give now, and how the patch stands. */
const ASK = inPage('const z = o.zip.state(); return JSON.stringify([[location.hash.slice(1), o.state().address.replace(/^[^#]*#/, ""), z.q, z.zoom, z.lean, z.pos, z.open]]);');
async function walk(address, steps, device = 'laptop') {
  assert.equal(build.status, 0, build.stderr);
  const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the patch', device, address: `#${address}`, theme: 'dark', brief: true, steps: [...rest(80), ...steps.flat(9)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "[')).map((l) => { const [[bar, now, q, zoom, lean, pos, open]] = JSON.parse(JSON.parse(l.slice(8))); return { bar, now, q, zoom, lean, pos, open, word: new URLSearchParams(now).get('patch') }; });
}
const drag = (dx, dy, n) => [{ act: 'down', x: 0.45, y: 0.5, type: 'mouse' }, ...Array.from({ length: n }, (_, i) => ({ act: 'move', x: 0.45 + (dx * (i + 1)) / n, y: 0.5 + (dy * (i + 1)) / n, type: 'mouse' }))], up = (dx, dy) => ({ act: 'up', x: 0.45 + dx, y: 0.5 + dy, type: 'mouse' });
const taps = (x, y) => [0, 1].flatMap(() => [{ act: 'down', x, y, type: 'touch' }, rest(3), { act: 'up', x, y, type: 'touch' }, rest(5)]), wheel = (dx, dy, more) => Array.from({ length: 5 }, () => ({ act: 'wheel', x: 0.45, y: 0.5, dx, dy, ...more })), key = (name) => [inPage('document.getElementById("zipc").focus()'), { act: 'key', key: name }];
/** What a hand does to the patch, one after another; and whether that turns it, and brings it nearer or farther. (The spin of a throw runs out in a second or two, and the address has it once it has) */
const HANDS = [
  ['a drag that stands still before it lets go', [drag(0.12, 0.05, 8), rest(12), up(0.12, 0.05)], true, false], ['two fingers on a trackpad', wheel(30, 12), true, false], ['two fingers that part', wheel(0, -30, { pinch: true }), false, true],
  ['an arrow of the keyboard', key('ArrowUp'), true, false], ['the key −', key('-'), false, true], ['two taps on one place', taps(0.42, 0.45), false, true], ['a throw', [drag(-0.1, 0.06, 6), up(-0.1, 0.06), rest(260)], true, false],
];

test('whatever turns the patch or brings it nearer is in the address once it rests; the key 0 and the target take it out again', async () => {
  const [first, ...moved] = await walk('k=oo&tab=surface&zip=1.4', [ASK, HANDS.map(([, hand]) => [hand, rest(60), ASK]), key('0'), rest(60), ASK, taps(0.42, 0.45), rest(60), ASK, { act: 'click', on: '#reset3' }, rest(60), ASK, wheel(30, 12), rest(60), inPage('o.zip.to(3)'), rest(40), ASK, inPage('o.zip.close()'), rest(60), ASK]), [zero, twice, home, on, shut] = moved.splice(HANDS.length);
  assert.ok(first.open && first.word === null && qAngle(first.q, front) < 1e-9 && first.zoom === 1, `as it opens: ${first.now}`);
  let was = first;
  for (const [i, [name, , turns, zooms]] of HANDS.entries()) {
    const now = moved[i];
    assert.deepEqual([qAngle(now.q, was.q) > 0.05, Math.abs(now.zoom / was.zoom - 1) > 0.05], [turns, zooms], `${name}: turned by ${qAngle(now.q, was.q)}, ${now.zoom / was.zoom} times as large`);
    assert.ok(now.word && now.word !== was.word && now.bar === now.now, `${name}: ${now.bar}`);
    assert.equal(now.word, patchToken({ ...now, lean: now.lean ?? undefined }), name);
    was = now;
  }
  assert.ok(moved[5].lean, 'two taps take it aside');
  assert.deepEqual([zero.zoom, zero.lean, zero.word], [1, null, patchToken({ q: was.q, zoom: 1 })], 'the key 0: as large as it opens, and turned as it was');
  // (from there two taps have all of their way to go, longer than the address waits for a hand that is gone)
  assert.ok(Math.abs(twice.zoom - 2) < 1e-6 && twice.lean && twice.word === patchToken(twice) && twice.bar === twice.now, `two taps from there: ${twice.bar}, and it stands at ${twice.zoom}`);
  assert.equal(home.word, null, `the target: ${home.now}`);
  assert.ok(on.word && on.pos === 3 && on.bar === on.now, 'it goes along from step to step');
  assert.doesNotMatch(shut.now, /patch=|zip=/, 'shut');
});

test('while a step plays under the hand that turns the patch the bar stays as it is, and has both once the step has landed', async () => {
  // (no address is written while a picture moves: page-url.js)
  const [first, under, landed] = await walk('k=o&tab=surface&zip=1', [ASK, inPage('o.zip.go(1)'), rest(6), wheel(30, 12), rest(50), ASK, rest(420), ASK]);
  assert.ok(under.pos > 1 && under.pos < 2 && under.word, `half way: ${under.now}`);
  assert.equal(under.bar, first.bar, 'half way the bar is as it was');
  assert.ok(landed.pos === 2 && landed.word && landed.bar === landed.now, landed.bar);
});

test('the address of a turned patch opens it as it stood, and says the same: at a reload, typed over another one, and after the browser\'s Back', async () => {
  const stood = { q: qNormalize(qMul(qAxisAngle(0.4, 1, 0.2, 0.9), front)), zoom: 1.62, lean: [0.11, -0.07, 1.1] }, word = patchToken(stood), as = `k=3333&tab=surface&zip=2.25&patch=${word}`;
  const [first, typed, bare, back] = await walk(as, [ASK, { act: 'address', hash: `k=oo&tab=surface&zip=1&patch=${patchToken({ q: stood.q, zoom: 1 })}` }, rest(60), ASK, { act: 'address', hash: 'k=22x&tab=surface&zip=1' }, rest(60), ASK, { act: 'address', hash: as }, rest(60), ASK]);
  for (const [name, now] of [['a reload', first], ['Back', back]]) {
    assert.ok(qAngle(now.q, stood.q) < 1e-6 && Math.abs(now.zoom - stood.zoom) < 1e-3 && now.lean.every((x, i) => Math.abs(x - stood.lean[i]) < 1e-3), `${name}: ${JSON.stringify(now)}`);
    assert.deepEqual([now.word, now.pos, now.bar], [word, 2.25, now.now], name);
  }
  assert.ok(qAngle(typed.q, stood.q) < 1e-6 && typed.zoom === 1 && typed.lean === null && typed.word === patchToken({ q: stood.q, zoom: 1 }), 'typed over a patch that is up');
  assert.ok(bare.open && bare.word === null && qAngle(bare.q, front) < 1e-9, 'an address that says nothing of it opens it from the front');
});
