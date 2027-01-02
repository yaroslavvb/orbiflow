// open-hand-link.test.js — a link made on the page, and opened in another: the whole built page in Node (tools/lib/page-twin/), so that each line which writes a word of the address and each that reads one is the page's own.
// (test/open-hand-address.test.js, copy-address.test.js and color-address.test.js ask the words themselves, and did by hand what the page does with them: with copy= neither written nor read by the page not one test of the suite
// failed. A second reader found it, Fri 25 Dec 2026.) DESIGN_PRINCIPLES.md, 5: a link reopens what he saw.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'open-hand-link-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// ---- what is asked of the page: written here, and run there
/** What the stage is told of the open tile is kept. */
const LISTEN = `const { stage } = o, tell = stage.setTorusUnfold; stage.setTorusUnfold = (f) => { globalThis.__told = f; return tell(f); }; if (o.unfold.state().open) o.unfold.to(o.unfold.state().j);`;
/** Its address, how the Pattern stands, and where the open tile and each of its copies lie. */
const SAYS = `const f = globalThis.__told, s = f && f.shape, { st } = o.model(), few = (g) => (g ? [g[0], g[2], g[3], g[5]].map((v) => +v.toFixed(4)) : 0);
return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), behind: s?.behind ?? null, perm: st.colorPerm ?? null, root: st.root ?? null, tile: f?.tile ?? null, by: f?.hand ? [...f.hand.by] : null, goes: s?.goes ? [...s.goes] : null, copies: s?.copies && f.tile ? Array.from({ length: Math.min(300, s.copies.count) }, (_, i) => few(s.copies.at(i, f.tile))) : null });`;
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js: `${js}; return '';` }), says = { act: 'run', js: SAYS };
/** A mouse drags by dx, dy px of the pane, and holds still before it lifts. */
const drag = (dx, dy, x = 0.45, y = 0.48) => [{ act: 'down', x, y, type: 'mouse' }, ...Array.from({ length: 10 }, (_, k) => ({ act: 'move', x: x + (dx * (k + 1)) / 17050, y: y + (dy * (k + 1)) / 10260, type: 'mouse' })), ...rest(10), { act: 'up', x: x + dx / 1705, y: y + dy / 1026, type: 'mouse' }];
const many = (n) => Array.from({ length: n }, (_, k) => drag(230, k % 2 ? 90 : -40));
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a link', device: 'laptop', address: `#${address}`, theme: 'dark', steps: [...rest(60), run(LISTEN), ...rest(3), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
const word = (s, name) => new URLSearchParams(s.address).get(name);
/** The page that its address opens says the same words, and has what lies open where it lay. */
async function opensAgain(s, what) {
  const [again] = await walk(s.address, rest(60), says);
  assert.equal(again.address, s.address, `${what}: the same words again`);
  assert.deepEqual([again.root, again.perm], [again.by ? again.root : s.root, again.by ? again.perm : s.perm], what);
  assert.ok(Math.abs((again.tile ?? 0) - (s.tile ?? 0)) < 1e-9, `${what}: the copies are ${again.tile} of their way, and were ${s.tile}`);
  for (const k of ['by', 'goes']) { assert.equal(!again[k], !s[k], `${what}: ${k}`); s[k]?.forEach((v, i) => assert.ok(Math.abs(again[k][i] - v) < 1e-5 * (1 + Math.abs(v)), `${what}: ${k} is ${again[k]}, and was ${s[k]}`)); }
  if (!s.copies) return again;
  let other = 0; s.copies.forEach((p, i) => { const q = again.copies[i]; if (!p !== !q || (p && p.some((v, k) => Math.abs(v - q[k]) > 0.01 * (1 + Math.abs(v))))) other++; });
  assert.equal(other, 0, `${what}: ${other} of ${s.copies.length} copies lie elsewhere`);
  return again;
}

test('with Time + Color a link says which copy the view stands on, and the page that it opens stands there; also while a hand has slid the open tile, whatever print he has taken meanwhile', async () => {
  const LAW = { 3333: 'c3.1.1.1', o3: 'c3.1.0' };
  for (const [sig, law] of Object.entries(LAW)) {
    const prints = ['jets', 'clocks', 'scrolls'], [pattern, slid, ...after] = await walk(`k=${sig}&print=scrolls&tc=${law}`, many(3), rest(40), says, run('o.setMain("surface")'), rest(60), run('o.unfold.open(0.7)'), rest(90), many(3), rest(60), says, prints.map((kind) => [run(`o.setPrint('${kind}')`), rest(90), says]), { act: 'key', key: '0' }, rest(100), says), home = after.pop();
    assert.match(word(pattern, 'copy') ?? '', /^\d(\.\d){2}_\d+$/, `${sig}: dragged so far it stands on another copy than the first`);
    await opensAgain(pattern, `${sig}, the Pattern`);
    assert.ok(slid.by && Math.acosh(slid.by[8]) > 1, `${sig}: ${slid.by}`);
    for (const s of [slid, ...after]) { assert.equal(word(s, 'copy'), word(pattern, 'copy'), `${sig}: under a hand, in the ${word(s, 'print')}, it is the copy of before`); assert.equal(word(s, 'hand'), word(slid, 'hand'), sig); }
    assert.equal(word(home, 'copy'), word(pattern, 'copy'), `${sig}: and so it is at home`);
    await opensAgain(slid, `${sig}, slid`); await opensAgain(after.at(-1), `${sig}, slid, after three other prints`);
  }
});

test('an assignment that is put on while a hand has slid the open tile: the link has it open the same copy, on the copy of the pattern that the page has it on', async () => {
  for (const [sig, law] of [['3333', 'c3.1.1.1'], ['442', 'c2.1.0'], ['*642', 'c2.0.0.1']]) {
    const [slid, home] = await walk(`k=${sig}&print=scrolls&tab=surface&unf=0.62`, many(3), rest(60), run(`o.tc('${law}')`), rest(90), says, { act: 'key', key: '0' }, rest(100), says), says2 = `${sig}, ${law}`;
    assert.ok(slid.by && word(slid, 'tc') === law, says2);
    assert.equal(word(slid, 'copy'), word(home, 'copy'), `${says2}: home it stands on the copy that was said`);
    slid.goes.forEach((v, i) => assert.ok(Math.abs(home.goes[i] - v) < 1e-6 * (1 + Math.abs(v)), `${says2}: and the tile that lay open lies open there`));
    await opensAgain(slid, says2);
  }
});

test('the square torus\'s own link has the colours of the page that made it', async () => {
  // (it says a side as 1.41421, so one of two equal sides was the shorter by 7e-6 in the page that it opened, and the first generator there: 35 of 79 scrolls had the other colour. Until Fri 25 Dec 2026)
  const scrolls = { act: 'run', js: `const c = o.clocks(); return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), at: c.at.map((p) => [p.x, p.y, c.classes[p.vi].colour]) });` };
  const [made] = await walk('k=o&print=scrolls&tc=c2.1.0', scrolls), [again] = await walk(made.address, scrolls);
  assert.match(made.address, /e=1\.41421_0/);
  assert.equal(new Set(made.at.map((p) => p[2])).size, 2, 'two colours are on');
  const there = made.at.map(([x, y]) => again.at.find((p) => Math.hypot(p[0] - x, p[1] - y) < 1.5));
  assert.ok(made.at.length > 60 && there.every(Boolean), `${made.at.length} scrolls, each where it was`);
  assert.equal(made.at.filter((p, i) => p[2] !== there[i][2]).length, 0, 'scrolls of another colour');
});

// (after a Cut the Scrolls, the Clocks and Draw go on round the place where they stood, and an assignment is said for the generators of that piece. The page that a link opened laid the Clocks' fluid first, which stands on the
//  surface's new piece, and took the offsets for that one's: of 138 links made in the Clocks after a cut 38 opened in other colours. Fri 25 Dec 2026)
test('and so has a link made after a cut, in the Clocks and in Draw', async () => {
  const seen = { act: 'run', js: `o.tcCard('color'); const rows = o.tc().card.gens.map((g) => [g.label, g.col].join(' +')); o.tcCard(false); const c = o.clocks(1.3), at = (c.at || []).slice(0, 90).map((p) => [p.x, p.y, c.classes[p.vi]?.colour]);
return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), rows, at, cuts: o.state().cuts.length });` };
  for (const [sig, kind, a, b, law] of [['3333', 'clocks', 0, 2, 'c3.1.0.0'], ['22222', 'clocks', 0, 3, 'c2.1.1.0.0'], ['3333', 'draw', 0, 2, 'c3.1.0.0']]) {
    const what = `${sig} in ${kind}, ${law} put on after a cut round ${a} and ${b}`;
    const [made] = await walk(`k=${sig}&print=${kind}&dec=1`, run(`o.choose(null); o.choose({ f: ${a} }); o.choose({ f: ${b} }); o.cut()`), rest(40), run(`o.tc('${law}')`), rest(20), seen), [again] = await walk(made.address, seen);
    assert.equal(word(made, 'tc'), law, what); assert.ok(word(made, 'sf'), `${what}: the print stands on a piece of its own`);
    assert.deepEqual(again.rows, made.rows, `${what}: what the card's rows say`);
    if (kind === 'draw') continue;
    const there = made.at.map(([x, y]) => again.at.find((p) => Math.hypot(p[0] - x, p[1] - y) < 1.5)).filter(Boolean);
    assert.ok(there.length > 0.8 * made.at.length && made.at.length > 20, `${what}: ${there.length} of ${made.at.length} scrolls stand where they stood`);
    assert.equal(made.at.filter(([x, y, c]) => there.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1.5 && p[2] !== c)).length, 0, `${what}: scrolls of another colour`);
  }
});

// (an assignment went by the two points that 2222 is told from, and a cut about any other two put out all its colours and times, in every print, and took them out of the address. Told by a reader, Fri 25 Dec 2026)
test('and a cut of 2222 leaves the colours and the times on, in every print that has them, and its link has them too', async () => {
  const seen = { act: 'run', js: `o.tcCard('color'); const { text, index, card } = o.tc(), rows = card.gens.map((g) => [g.label, g.col].join(' +')); o.tcCard(false); const c = o.clocks(1.3), at = (c.at || []).map((p) => [p.x, p.y, c.classes[p.vi]?.colour, c.classes[p.vi]?.phase]);
return JSON.stringify({ address: String(o.state().address).replace(/^#/, ''), text, index, rows, at, pair: o.model().st.pair.join('') });` };
  for (const [kind, a, b] of [['clocks', 0, 3], ['jets', 1, 2], ['draw', 1, 3]]) {
    const what = `2222 in ${kind}, cut about ${a} and ${b}`, [was, made] = await walk(`k=2222&print=${kind}&tc=c2.1.0.0_t2.0.0.1&dec=1`, seen, run(`o.choose(null); o.choose({ f: ${a} }); o.choose({ f: ${b} }); o.cut()`), rest(40), seen), [again] = await walk(made.address, seen);
    assert.equal(made.pair, `${a}${b}`, what);
    assert.ok(word(made, 'tc') && made.text === word(made, 'tc') && made.index === was.index, `${what}: ${made.text || 'the assignment is gone'}, ${made.index} of ${was.index} copies`);
    assert.deepEqual([again.text, again.index, again.rows], [made.text, made.index, made.rows], `${what}: by the link`);
    if (kind !== 'clocks') continue;
    assert.ok(was.at.length > 100, `${what}: ${was.at.length} scrolls`);
    for (const [then, how] of [[made, 'over the cut'], [again, 'by the link']]) assert.equal(was.at.filter(([x, y, ...its]) => !then.at.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1.5 && its.every((v, i) => v === p[2 + i]))).length, 0, `${what}: scrolls of another colour or time ${how}`);
  }
});

// (the shape goes by how 2222 was told before its cuts, and the link has that in copy=. The page has to have read it before it makes the shape: with a guess in its place another tile lay open in the middle of Unfold, and nine
// tenths of the picture had other colours. The reader of that mend, Sat 26 Dec 2026)
test('and its Unfold opens the same tile by the link, with the colours that it had, also where a hand has slid it', async () => {
  for (const [law, a, b] of [['c2.1.0.0', 0, 2], ['c2.0.1.1', 1, 2]]) {
    const what = `2222 under ${law}, cut about ${a} and ${b}`, [s, slid] = await walk(`k=2222&print=clocks&tc=${law}&dec=1`, run(`o.choose(null); o.choose({ f: ${a} }); o.choose({ f: ${b} }); o.cut()`), rest(40), run('o.setDecompose(false); o.setMain("surface")'), rest(60), run('o.unfold.open(0.6)'), rest(100), says, drag(120, -40), rest(60), says);
    assert.match(word(s, 'copy') ?? '', /^-?\d+(_-?\d+(\.5)?){5}$/, `${what}: the link says how it was told`);
    assert.ok(!s.by && slid.by && word(slid, 'hand'), what); assert.equal(word(slid, 'copy'), word(s, 'copy'), `${what}: under a hand too`);
    await opensAgain(s, what); await opensAgain(slid, `${what}, slid`);
  }
});

test('a link to ∗238c made after a drag opens in the same order of its three colours', async () => {
  const [s] = await walk('k=*238c&print=pebbles', many(2), rest(40), says);
  assert.equal(word(s, 'dp'), s.perm.join('')); assert.notEqual(word(s, 'dp'), '012');
  const again = await opensAgain(s, '∗238c');
  assert.deepEqual(again.perm, s.perm);
});

test('where Unfold has laid open the shape that the scissors cut, a link opens that shape', async () => {
  // (its copies come another way round than those of the page's own, and the wall lies elsewhere: a tile of ∗22222 that a hand had slid stood 200 px off)
  for (const [address, steps] of [['k=*22222&print=quotient&tab=surface', []], ['k=3333&print=quotient&tab=surface', [run('o.setDecompose(true)'), rest(60)]]]) {
    const [s, slid] = await walk(address, steps, run('o.unfold.open(0.85)'), rest(120), says, many(3), rest(60), says);
    assert.ok(!s.by && slid.by, address);
    await opensAgain(s, `${address}, with no hand`); await opensAgain(slid, `${address}, slid`);
  }
});

test('the copies are as far on their way in a link as he has them, though he has slid the Pattern at the end of Unfold since', async () => {
  // (the farther that has to go at the end, the longer is the way laid out as Unfold opens)
  const [s] = await walk('k=ooo&print=scrolls&tab=surface&unf=0.62', run('o.unfold.to(1)'), rest(60), drag(260, -60), rest(60), drag(260, -60), rest(60), run('o.unfold.to(0.75)'), rest(60), drag(60, 20), rest(60), says);
  assert.ok(s.by && Math.acosh(s.goes[8]) > 1.5 && s.tile === 0.5, `${s.goes}`);
  assert.notEqual(word(s, 'unf'), '0.75');
  await opensAgain(s, 'ooo');
});

// (src/torus-print.js, sideWord; src/page-open-hand.js, lead. The side that the eye sees as the way sets out is the one that opens, and where the Pattern stands as its surface opens it is stood about the middle of that tile)
test('a link to a surface that was opened from behind has the same side open, also once the eye has gone round to the other one; and it says nowhere that Unfold itself has the Pattern about its tile', async () => {
  const turn = (az, el) => run(`o.stage.view = { ...o.stage.view, az: ${az}, el: ${el} }`);
  for (const [sig, print, ...charts] of [['ooo', 'quotient', 'klein', 'disc'], ['oo', 'chain', 'uhp', 'disc']]) {
    const [shut, open, there, round, slid, end, home] = await walk(`k=${sig}&print=${print}&tab=surface&eye=2.8_0.3_1`, rest(60), says, run('o.unfold.open(0.7)'), rest(60), says, charts.map((chart) => [run(`o.setChart('${chart}')`), rest(40)]), says, turn(-0.3, 0.2), rest(60), says, drag(160, -50), rest(60), says, { act: 'key', key: '0' }, rest(90), run('o.unfold.to(1)'), rest(60), drag(160, -50), rest(60), { act: 'key', key: '0' }, rest(90), says,
      run('o.unfold.to(0)'), rest(30), run('o.unfold.close()'), rest(60), says), what = `${sig} in the ${print}`;
    // (that side is made ahead as well, and the Pattern stays where it is for as long as nothing is to open)
    for (const s of [shut, home]) assert.deepEqual([word(s, 'v'), word(s, 'side')], [null, null], `${what}: ${s.address}`);
    assert.equal(word(end, 'v'), null, `${what}: ${end.address}`);
    // (Unfold does not open onto the half-plane, which has the Pattern as the surface opens: back on the disc it stands about the tile again)
    assert.equal(there.address, open.address, what);
    assert.ok(open.behind && round.behind && slid.behind, `${what}: its back is what was cut, for the eye saw that`);
    assert.deepEqual([open, round].map((s) => [word(s, 'v'), word(s, 'side')]), [[null, 'back'], [null, 'back']], `${what}: ${round.address}`);
    // (in the middle of the picture, where Reload brings it at the end as well; and the Pattern at home again once the figure is shut)
    for (const s of [open, there, round, end]) assert.ok(Math.hypot(s.goes[2], s.goes[5]) < 1e-5, `${what}: the tile ends ${Math.hypot(s.goes[2], s.goes[5])} aside`);
    await opensAgain(open, what); await opensAgain(slid, `${what}, turned round and slid`);
  }
  // (and on another surface, whose way ends on the Pattern as that opens)
  const [far] = await walk('k=532&print=chain&tab=surface&eye=2.8_0.3_1', rest(60), run('o.unfold.open(0.7)'), rest(60), says);
  assert.ok(far.behind && word(far, 'v') === null && Math.hypot(far.goes[2], far.goes[5]) > 0.1, far.address); await opensAgain(far, '532 from behind');
});
