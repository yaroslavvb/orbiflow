// The GL tape (tools/plan-tape.mjs): its canonical form, its digest, its differ, the stand-in's refusals, the device
// rows against the page's own classifier, the pair schedule against an enumeration of its own, and three cells that
// play twice to the same tape. Node only, a few seconds.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fnum, inum, describeFloats, describeData, enumName, createTape, createTapeGL, digestOfLines, diffTapes, readShaderInterface } from '../tools/lib/gl-tape.mjs';
import { DEVICE_ROWS, PAIR_AXES, allowPair, CLOCKS_AXES, allowClocks, allCells, pickCells, resolveCell, governorClassOf, levelsReached } from '../tools/lib/tape-cells.mjs';
import { createSkipMeter, meterByOf, hardMotionOf, pageGovernor, MOVED_KEYS } from '../tools/lib/tape-governor.mjs';
import { playAll } from '../tools/plan-tape.mjs';
import { classifyGpu, detectGovernorDevice } from '../src/governor.js';
import { straightRim } from '../src/chart-kinds.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('the canonical form: a float as the card takes it, an integer as an integer, a constant by its name', () => {
  assert.equal(fnum(0.1), '0.100000001');           // (0.1 as a 32-bit float)
  assert.equal(fnum(1 / 3), '0.333333343');
  assert.equal(fnum(-0), '-0');
  assert.equal(fnum(0), '0');
  assert.equal(fnum(NaN), 'NaN');
  assert.equal(fnum(2.5), '2.5');
  assert.equal(fnum(1e40), 'Infinity');               // (over a float's range)
  assert.equal(fnum(16777217), '16777216');           // (an integer a float cannot hold)
  assert.equal(inum(3.9), '3');
  assert.equal(inum(-1.5), '-1');
  assert.equal(describeFloats([1, 2.5, 0.1]), '[1,2.5,0.100000001]');
  assert.equal(describeFloats(new Float64Array([0.1])), describeFloats(new Float32Array([0.1])));
  assert.match(describeFloats(new Float32Array(17)), /^f32\[17\]#[0-9a-f]{16}$/);
  assert.notEqual(describeFloats(new Float32Array(17)), describeFloats(new Float32Array(17).fill(1)));
  assert.equal(describeData(new Uint16Array([1, 2, 3])), 'u16[1,2,3]');
  assert.match(describeData(new Uint8Array(4096)), /^u8\[4096\]#[0-9a-f]{16}$/);
  assert.equal(describeData(64), 'size:64');
  assert.throws(() => describeData({}), /cannot describe/);
  assert.equal(enumName(0x0DE1), 'TEXTURE_2D');
  assert.equal(enumName(0x84C0 + 3), 'TEXTURE3');
  const tape = createTape({ keep: true });
  const gl = createTapeGL({ tape });
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 64, 32, 0, gl.RGBA, gl.HALF_FLOAT, null);
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  assert.deepEqual(tape.lines, [
    'g1|createTexture() -> tex1[unset]',
    'g1|bindTexture(TEXTURE_2D, tex1[unset])',
    'g1|texImage2D(TEXTURE_2D, 0, RGBA16F, 64, 32, 0, RGBA, HALF_FLOAT, null)',
    'g1|createFramebuffer() -> fbo1',
    'g1|bindFramebuffer(FRAMEBUFFER, fbo1[empty])',
    'g1|framebufferTexture2D(FRAMEBUFFER, COLOR_ATTACHMENT0, TEXTURE_2D, tex1[64x32 RGBA16F], 0)',
  ]);
});

test('a program by the hash of its sources, a uniform by its name and value, and what a card would refuse', () => {
  const tape = createTape({ keep: true });
  const gl = createTapeGL({ tape });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 aPos;\nvoid main(){gl_Position=vec4(aPos,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;\nuniform sampler2D uTex;\nuniform vec2 uTexel;\nuniform float uK[4];\nout vec4 o;\nvoid main(){o=texture(uTex,uTexel)*uK[0];}'));
  gl.linkProgram(p);
  gl.useProgram(p);
  gl.uniform2f(gl.getUniformLocation(p, 'uTexel'), 0.1, 0.25);
  gl.uniform1fv(gl.getUniformLocation(p, 'uK'), [1, 2, 3, 4]);
  gl.uniform1f(gl.getUniformLocation(p, 'uTex'), 1);     // (a sampler is set with an integer: a card refuses this)
  const lines = tape.lines.join('\n');
  assert.match(lines, /linkProgram\(prog1:unlinked\) = [0-9a-f]{8}/);
  assert.match(lines, /uniform2f\(uTexel@prog1:[0-9a-f]{8}, 0\.100000001, 0\.25\)/);
  assert.match(lines, /uniform1fv\(uK@prog1:[0-9a-f]{8}, \[1,2,3,4\]\)/);
  assert.match(lines, /uniform1f\(uTex@prog1:[0-9a-f]{8}, 1\) !INVALID_OPERATION\(sampler2D set as f\)/);
  assert.equal(tape.stats().faults, 1);
  assert.equal(gl.getError(), gl.INVALID_OPERATION);
  assert.deepEqual(readShaderInterface('uniform vec3 a, b[2]; uniform Block { float x; } blk;').uniforms.map((u) => u.name + u.size), ['a1', 'b2']);
});

test('the stand-in refuses what it does not know, and keeps the refusal where a try would swallow it', () => {
  const tape = createTape();
  const gl = createTapeGL({ tape });
  assert.throws(() => gl.compressedTexImage2D(), /does not know WebGL2's compressedTexImage2D/);
  assert.throws(() => gl.getExtension('WEBGL_compressed_texture_astc'), /an extension the stand-in has not been taught/);
  assert.throws(() => gl.getParameter(0x0B21), /a parameter the stand-in has not been taught/);
  assert.throws(() => gl.uniform1f(), /was called with 0 arguments and takes 2/);
  assert.throws(() => gl.drawArrays(gl.TRIANGLES, 0, 3, 1), /teach it the overload/);
  try { gl.makeXRCompatible(); } catch { /* an engine's try */ }
  assert.ok(tape.refusals.length >= 4);
  assert.ok(tape.refusals.some((r) => /makeXRCompatible/.test(r)));
});

test('the digest is the SHA-256 of the lines, however they were fed; the differ shows where two tapes part', () => {
  const a = createTape({ keep: true });
  const lines = [];
  for (let i = 0; i < 4000; i++) lines.push(`g1|uniform1f(u@prog${i % 7}, ${fnum(i / 7)})${'x'.repeat(i % 50)}`);
  for (const l of lines) a.push(l);
  assert.equal(a.digest(), digestOfLines(lines));
  assert.equal(a.digest(), a.digest());
  const b = lines.slice();
  b.splice(2000, 0, '# picture 12');
  b[2101] = 'g1|drawArrays(TRIANGLES, 0, 3)';
  assert.notEqual(digestOfLines(b), digestOfLines(lines));
  const d = diffTapes(lines, b, { context: 10 });
  assert.equal(d.same, false);
  assert.equal(d.at, 2000);
  assert.match(d.text, /the tapes part at line 2001/);
  assert.equal(d.text.split('\n').filter((l) => /^ {4} +\d+ {2}/.test(l)).length, 10);   // (the ten lines before)
  assert.deepEqual(diffTapes(lines, lines.slice()), { same: true, at: -1, text: '' });
  const e = diffTapes([...lines.slice(0, 50), '# picture 3', 'g1|flush()'], [...lines.slice(0, 50), '# picture 3', 'g1|finish()']);
  assert.match(e.text, /after the mark "# picture 3"/);
});

test('every device row the page can give is what the page\'s classifier says of it; the others are dressed', () => {
  for (const [id, row] of Object.entries(DEVICE_ROWS)) {
    const isPhone = row.form === 'phone', isTouch = row.form !== 'desk';
    const said = classifyGpu(row.caps.debugRendererInfo === false ? '' : row.caps.renderer, { isPhone, isTouch, maxTextureSize: row.caps.maxTextureSize }).gpuClass;
    if (row.dress) assert.notEqual(said, row.klass, `${id} is dressed, and a renderer gives its class: use the renderer`);
    else assert.equal(said, row.klass, id);
  }
  const spec = Object.values(DEVICE_ROWS).filter((r) => r.spec);
  assert.equal(spec.length, 18);
  assert.equal(new Set(spec.map((r) => r.form + '|' + r.klass)).size, 18);
});

test('the class the governor gives each row, and the levels it reaches, are the governor\'s own (its detector and classifier)', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'screen');
  try {
    for (const [id, row] of Object.entries(DEVICE_ROWS)) {
      // (the page's governor: page-governor.js hands it the Fluid's phone and touch where they are true; it finds the rest)
      Object.defineProperty(globalThis, 'screen', { value: { width: row.screen[0], height: row.screen[1] }, configurable: true, writable: true });
      const win = { navigator: { userAgent: row.ua, maxTouchPoints: row.maxTouchPoints }, matchMedia: (q) => ({ matches: q === '(pointer: coarse)' && !!row.coarse }), innerWidth: row.win[0], innerHeight: row.win[1], devicePixelRatio: row.dpr };
      const both = row.form === 'phone';
      const det = both ? { isPhone: true, isTouch: true, highResTablet: false } : detectGovernorDevice(win);
      const isPhone = row.form === 'phone' ? true : det.isPhone;
      const renderer = row.caps.debugRendererInfo === false ? 'WebKit WebGL' : row.caps.renderer;
      for (const touched of [false, true]) {
        const isTouch = touched || (row.form !== 'desk' ? true : det.isTouch) || isPhone;
        const p = classifyGpu(renderer, { isPhone, isTouch, maxTextureSize: row.caps.maxTextureSize, highResTablet: det.highResTablet });
        const mine = governorClassOf(row, { touched });
        assert.deepEqual([mine.gpuClass, mine.floor, mine.max, mine.extreme, mine.locked], [p.gpuClass, p.floorTier, p.maxTier, p.extremeMaxTier, p.locked], `${id}${touched ? ', touched' : ''}`);
      }
      const p = governorClassOf(row);
      assert.deepEqual(levelsReached(row), p.locked ? [p.floor] : Array.from({ length: p.extreme - p.floor + 1 }, (_, i) => p.floor + i), id);
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'screen', had); else delete globalThis.screen;
  }
  // (a cell at a level its class never reaches says so; every row is played at each level it reaches in the levels family)
  const cells = allCells();
  assert.ok(cells.some((c) => c.reach === 'held only') && cells.some((c) => c.reach === 'own'));
  const levels = cells.filter((c) => c.why.startsWith('levels:') || c.why.startsWith('triples:'));
  for (const [id, row] of Object.entries(DEVICE_ROWS)) for (const l of levelsReached(row)) for (const print of ['jets', 'fluid']) {
    assert.ok(levels.some((c) => c.device === id && c.level === l && (c.print || 'jets') === print), `${id} at level ${l} with the ${print}`);
  }
});

test('the skip meter counts as the page\'s runStats: a late picture by its cause, the screen\'s counts only when by shown', () => {
  const m = createSkipMeter('shown');
  for (let i = 0; i < 10; i++) m.count(i === 3 || i === 7, i === 3 ? 'gpu' : 'clock');
  m.count(true, 'work');
  assert.deepEqual(m.stats(), { frames: 11, shown: 11, skips: 3, clockSkips: 1, inTimeSkips: 1, gpuShownSkips: 1, by: 'shown' });
  const h = createSkipMeter('handover');
  h.count(true, 'gpu'); h.count(false);
  assert.deepEqual(h.stats(), { frames: 2, shown: 0, skips: 1, clockSkips: 0, inTimeSkips: 0, gpuShownSkips: 0, by: 'handover' });
  assert.throws(() => createSkipMeter('frames'), /shown, handover or clock/);
  assert.throws(() => h.count(true, 'heat'), /gpu, the clock or the work/);
  assert.equal(meterByOf(DEVICE_ROWS['phone-mobile_mid']), 'shown');      // (Chrome on Android)
  assert.equal(meterByOf(DEVICE_ROWS['tablet-tablet_high']), 'handover'); // (Chrome on an iPad is WebKit)
  assert.equal(meterByOf(DEVICE_ROWS['desk-desktop_high']), 'shown');
  assert.throws(() => resolveCell({ engine: 'fluid', device: 'desk-desktop_high', level: 0, view: 'H-disc', motion: 'rest', meter: 'shown:gpu:9' }), /no segment for it/);
});

test('the rule of a hard motion is page-lod.js\'s, over every input it reads; moved() hands it the surface\'s B, and takes what the players hand it and nothing else', () => {
  // (the GL tape's second look, Sun 13 Dec 2026, G1: the copy read a `cusps` the players never handed, so its clause of a
  //  half-plane with a boundary never held; and the tape does not run page-lod.js, so a change of the page's rule was
  //  seen by no cell. Here the copy is set against the page's own expression, read out of src/page-lod.js)
  const src = fs.readFileSync(path.join(ROOT, 'src', 'page-lod.js'), 'utf8');
  const found = /const hardMotion = \(([\s\S]*?)\n\s*\);/.exec(src);
  assert.ok(found, 'src/page-lod.js has no `const hardMotion = (…);` any more: say here where the rule of a hard motion is, and hold tools/lib/tape-governor.mjs hardMotionOf to it');
  let page = null;
  try { page = new Function('m', 'chartKind', 'lodGov', 'fluidy', 'straightRim', `return (${found[1]});`); } catch (e) { assert.fail(`src/page-lod.js's rule of a hard motion does not read as an expression: ${e.message}`); }
  let n = 0;
  for (const kind of ['H', 'E', 'S']) for (const chart of ['disc', 'uhp', 'band', 'klein', 'plane', 'globe']) for (const isFluid of [false, true]) {
    for (const st of [undefined, {}, { B: 0 }, { B: 1 }, { B: 2 }]) for (const velEma of [0, 0.13, 0.1399, 0.14, 0.15, 0.19, 0.1999, 0.2, 0.21, 0.27, 0.2799, 0.28, 0.29, 1.5]) {
      let want;
      try { want = !!page({ kind, st }, chart, { velEma }, () => isFluid, straightRim); } catch (e) { assert.fail(`src/page-lod.js's rule of a hard motion reads a name this test does not hand it (${e.message}): hand it here, and to hardMotionOf in tools/lib/tape-governor.mjs`); }
      assert.equal(!!hardMotionOf({ kind, chart, isFluid, B: st && st.B, velEma }), want, `the copy and src/page-lod.js part: kind ${kind}, chart ${chart}, fluid ${isFluid}, m.st ${JSON.stringify(st)}, velEma ${velEma}: change tools/lib/tape-governor.mjs hardMotionOf with the page's rule`);
      n++;
    }
  }
  assert.equal(n, 3 * 6 * 2 * 5 * 14);
  // moved(), as both players call it: the surface's B reaches the rule (0.16 on the half-plane is hard with a boundary,
  // and not without one)
  const heard = [];
  const governor = { tier: 0, mode: 'auto', snapshot: () => ({ reason: '' }), noteMotion: (t, o) => { heard.push(o.hardMotion); return false; }, noteRest: () => false };
  const timers = [globalThis.setTimeout, globalThis.clearTimeout];
  globalThis.setTimeout = () => 0; globalThis.clearTimeout = () => {};
  try {
    const hooks = () => pageGovernor({ governor, page: { mark() {} }, isFluid: false, by: 'shown', workloadKey: 'k', genLog: () => ({ br: (0.16 / 0.7) * 5, bi: 0 }) });
    for (const B of [1, 2, 0, undefined]) hooks().moved(0, { kind: 'H', chart: 'uhp', deltaH: {}, stepSec: 1 / 60, Rpx: 0, B });
    assert.deepEqual(heard, [true, true, false, false]);
    // (a player that hands what moved() does not read, or leaves out what it reads, is out of step with it: it throws)
    assert.deepEqual([...MOVED_KEYS], ['kind', 'chart', 'deltaH', 'stepSec', 'Rpx', 'B']);
    assert.throws(() => hooks().moved(0, { kind: 'H', chart: 'uhp', deltaH: {}, stepSec: 1 / 60, Rpx: 0, cusps: 1 }), /moved\(\) takes kind, chart, deltaH, stepSec, Rpx, B, and was handed kind, chart, deltaH, stepSec, Rpx, cusps/);
    assert.throws(() => hooks().moved(0, { kind: 'H', chart: 'uhp', deltaH: {}, stepSec: 1 / 60, Rpx: 0 }), /moved\(\) takes/);
    assert.throws(() => hooks().moved(0, { kind: 'H', chart: 'uhp', deltaH: {}, stepSec: 1 / 60, Rpx: 0, B: 1, cusps: 1 }), /moved\(\) takes/);
  } finally { [globalThis.setTimeout, globalThis.clearTimeout] = timers; }
});

test('the governor hears the page: late pictures step a level down above its rate and not below it, a touched desk changes class, a late picture is late', async () => {
  const at = (device, view, motion, meter, extra = {}) => ({ engine: 'fluid', device, level: 'auto', view, motion, print: 'jets', theme: 'dark', meter, ...extra });
  const cells = [
    at('phone-mobile_mid', 'E-wide', 'govern-finger', 'shown:gpu:15'),      // (1 in 15 pictures late, shown late: above 0.06)
    at('phone-mobile_mid', 'E-wide', 'govern-finger', 'shown:gpu:20'),      // (1 in 20: below it)
    at('desk-1x', 'H-uhp', 'govern-finger', 'shown:gpu:20'),                // (a desk of a fine pointer, touched, in a hard motion)
    { engine: 'fluid', device: 'desk-desktop_high', level: 0, view: 'H-disc', motion: 'finger-late', print: 'jets', theme: 'dark' },
  ].map((c) => ({ ...c, id: resolveCell(c).id }));
  const res = await playAll(cells, { root: ROOT, jobs: 4 });
  const f = cells.map((c) => { const r = res.get(c.id); assert.ok(r && r.ok, `${c.id}: ${r && r.error}`); return r.facts; });
  assert.equal(f[0].governor.reason, 'gpu-skips');
  assert.ok(f[0].governor.transitions >= 1 && f[0].governor.tier >= 1, JSON.stringify(f[0].governor));
  assert.ok(f[0].meter.gpuShownSkips >= 15, JSON.stringify(f[0].meter));
  assert.equal(f[1].governor.transitions, 0, JSON.stringify(f[1].governor));
  assert.ok(f[1].meter.gpuShownSkips >= 12, JSON.stringify(f[1].meter));
  // (while the finger is down the desk's card is no longer desktop_high's: the governor is free to move, and moves back)
  assert.ok(f[2].governor.transitions >= 1 && f[2].governor.gpuClass === 'desktop_high', JSON.stringify(f[2].governor));
  assert.equal(f[3].played.lateSeen, true);
});

/**
 * The pair check, written here apart from tape-cells.mjs: the legal rows of the product (what allowPair lets stand),
 * projected onto every two columns, against the pairs the schedule's cells hold. Gives the pairs left out.
 */
function missingPairs(rows, AXES = PAIR_AXES, allow = allowPair) {
  const names = Object.keys(AXES);
  const key = (a, x, b, y) => `${a}:${x}/${b}:${y}`;
  const valid = new Set();
  const idx = new Array(names.length).fill(0), row = {};
  for (;;) {
    for (let i = 0; i < names.length; i++) row[names[i]] = AXES[names[i]][idx[i]];
    if (allow(row)) for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) valid.add(key(names[a], row[names[a]], names[b], row[names[b]]));
    let i = names.length - 1;
    while (i >= 0 && ++idx[i] === AXES[names[i]].length) { idx[i] = 0; i--; }
    if (i < 0) break;
  }
  const held = new Set();
  for (const r of rows) for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) held.add(key(names[a], r[names[a]], names[b], r[names[b]]));
  return { valid, missing: [...valid].filter((k) => !held.has(k)) };
}

test('the pair schedule holds every valid pair of its six inputs, and the check sees a pair taken away', () => {
  const rows = allCells().filter((c) => c.why.startsWith('pairs:'));
  for (const r of rows) assert.ok(allowPair(r), `a pair cell the rules do not allow: ${r.id}`);
  const { valid, missing } = missingPairs(rows);
  assert.ok(valid.size > 2000, `${valid.size} valid pairs`);
  assert.deepEqual(missing, [], `${missing.length} valid pairs no cell holds`);
  // the only row of some pair, taken away, is seen
  const names = Object.keys(PAIR_AXES);
  const holders = new Map();
  rows.forEach((r, i) => { for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) { const k = `${names[a]}:${r[names[a]]}/${names[b]}:${r[names[b]]}`; if (!holders.has(k)) holders.set(k, []); holders.get(k).push(i); } });
  const lone = [...holders.entries()].filter(([, at]) => at.length === 1);
  assert.ok(lone.length > 0);
  for (const [k, [at]] of [lone[0], lone[Math.floor(lone.length / 2)], lone[lone.length - 1]]) {
    const spoiled = rows.filter((_, i) => i !== at);
    assert.ok(missingPairs(spoiled).missing.includes(k), `the check did not see ${k} taken away`);
  }
});

test('the Clocks\' pair schedule holds every valid pair of its five inputs', () => {
  const rows = allCells().filter((c) => c.engine === 'clocks' && c.why.startsWith('clocks pairs:'));
  assert.ok(rows.length >= CLOCKS_AXES.view.length * CLOCKS_AXES.motion.length);
  const { valid, missing } = missingPairs(rows, CLOCKS_AXES, allowClocks);
  assert.ok(valid.size > 500, `${valid.size} valid pairs`);
  assert.deepEqual(missing, []);
  assert.ok(missingPairs(rows.slice(1), CLOCKS_AXES, allowClocks).missing.length > 0 || missingPairs(rows.slice(0, -1), CLOCKS_AXES, allowClocks).missing.length > 0);
});

test('the quick set and every cell resolve; ids are unique', () => {
  const cells = allCells();
  assert.equal(new Set(cells.map((c) => c.id)).size, cells.length);
  for (const c of cells) resolveCell(c);
  const quick = pickCells('quick');
  assert.ok(quick.length >= 30 && quick.length <= 60, `${quick.length} quick cells`);
});

test('four cells (three of the Fluid and the Jets, one of the Clocks) play twice to the same tape, each in a thread of its own', async () => {
  const cells = [
    { engine: 'fluid', device: 'tablet-tablet_high', level: 1, view: 'H-funnel-uhp', motion: 'finger', print: 'jets', theme: 'dark' },
    { engine: 'fluid', device: 'desk-desktop_high', level: 0, view: 'E-wide', motion: 'zoom', print: 'fluid', theme: 'light' },
    { engine: 'fluid', device: 'phone-mobile_mid', level: 'auto', view: 'S-globe', motion: 'play16', print: 'jets', theme: 'dark' },
    { engine: 'clocks', device: 'tablet-tablet_high', level: 0, view: 'E-riemann', motion: 'drag', print: 'scrolls', theme: 'light' },
  ].map((c) => ({ ...c, id: resolveCell(c).id }));
  const one = await playAll(cells, { root: ROOT, jobs: 4 });
  const two = await playAll(cells, { root: ROOT, jobs: 4 });
  for (const c of cells) {
    const x = one.get(c.id), y = two.get(c.id);
    assert.ok(x.ok, `${c.id}: ${x.error}`);
    assert.ok(y.ok, `${c.id}: ${y.error}`);
    assert.equal(x.digest, y.digest, c.id);
    assert.ok(x.stats.draws > 50, `${c.id} drew ${x.stats.draws}`);
    assert.equal(x.stats.faults, 0, `${c.id}: calls a card would refuse`);
  }
});
