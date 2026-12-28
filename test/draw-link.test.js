// A link opens the drawing that was made (src/draw-keep.js, open and word; src/draw-word.js has the word itself), and takes nothing from the one that its reader has made on that surface: DESIGN_PRINCIPLES.md, 5. Until Sun 27 Dec 2026 no
// address said a word of a drawing, and a link opened the reader's own, or the first one that a surface comes with.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDrawKeep } from '../src/draw-keep.js';
import { addItem, makeStroke, redo, undo } from '../src/draw-model.js';
import { createPageReport } from '../src/page-report.js';
import { drawnWord } from '../src/draw-word.js';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

const KEY = 'orbiflow.draw.1.E|632';
/** A page of a browser whose store is `held` (null: it gives none), opened with this word in its address; `isOwn`, null, as the page says them. */
function page(held, word = null, isOwn = false) {
  const store = held && { getItem: (k) => held.get(k) ?? null, setItem: (k, v) => held.set(k, v) };
  const ui = { cur: null, sig: '', kind: '', set: null, locate: null, pickedId: null, pickedM: null }, said = { told: 0 };
  let fr = { sig: 'E|632', kind: 'E', set: {}, locate: null, start: () => ({ c: [0, 0, 1], r: 0.5 }) };
  const parts = { bar: { soon() {}, sayState() {} }, hand: { forget() {} }, acts: { pick() {}, pickedItem: () => null, showPicked() {}, retell() { said.told++; } } };
  const keep = createDrawKeep({ ui, parts, store, view: { frame: () => fr, touch() {} } });
  const P = {
    ui, keep, said, open(w, own) { keep.open(w, own); fr = { ...fr, set: {} }; keep.frame(); return P; }, to(sig, w = null) { fr = { ...fr, sig }; return P.open(w); },
    draws(x) { addItem(ui.cur, line(x)); P.touched(); return P; }, touched() { Object.assign(ui.cur, { starter: false, lent: false, loan: null }); keep.saveNow(); },         // (draw-ui.js, mine and changed)
    lines: () => ui.cur.items.filter((it) => it.type === 'stroke').map((it) => Math.round(1000 * it.raw[0])), kept: () => { const o = held.get(KEY); return o ? JSON.parse(o).items.filter((it) => it.t === 's').map((it) => Math.round(1000 * it.p[0])) : null; },
  };
  return P.open(word, isOwn);
}
const line = (x) => makeStroke('E', [x, 0.125, 1, x + 0.25, 0.375, 1], { ink: 'c1', w: 0.02 });
/** The word for a drawing of these lines, as somebody's page has it in its address. */
const wordFor = (...xs) => { const P = page(new Map()); P.ui.cur.items = []; for (const x of xs) P.draws(x); return P.keep.word(); };
const own = (...xs) => { const held = new Map(), P = page(held); P.ui.cur.items = []; for (const x of xs) P.draws(x); return held; };

test('a link opens its drawing, whatever this browser has of the surface, and to look at it keeps nothing: his own is there as before', () => {
  const word = wordFor(1, 2);
  for (const held of [new Map(), own(3), null]) {
    const before = held?.get(KEY), P = page(held, word);
    assert.deepEqual([P.lines(), P.ui.cur.lent, P.keep.isLent(), P.keep.word()], [[1000, 2000], true, true, word]);
    // (the print is left, the page is left, another tab is seen, another surface is up and this one again)
    P.keep.saveNow(); P.keep.saveDue(); P.keep.heard(); P.keep.heard(KEY); P.to('E|442').to('E|632');
    assert.deepEqual([P.lines(), P.keep.isLent(), held?.get(KEY)], [[1000, 2000], true, before]);
    if (held) assert.deepEqual(page(held).lines(), before ? [3000] : page(new Map()).lines(), 'a page with no word in its address has his own, or the first one');
  }
});

test('once he draws on it it is his and is kept, and his own is the step before it', () => {
  const word = wordFor(1, 2), held = own(3), P = page(held, word).draws(4);
  assert.deepEqual([P.lines(), P.kept(), P.keep.isLent()], [[1000, 2000, 4000], [1000, 2000, 4000], false]);
  assert.notEqual(P.keep.word(), word);
  undo(P.ui.cur); P.touched(); assert.deepEqual([P.lines(), P.keep.word()], [[1000, 2000], word]);
  undo(P.ui.cur); P.touched(); assert.deepEqual([P.lines(), P.kept()], [[3000], [3000]]); assert.equal(undo(P.ui.cur), false);
  redo(P.ui.cur); P.touched(); assert.deepEqual(P.kept(), [1000, 2000]);
  // (with nothing of his own there is no step before it)
  assert.equal(undo(page(new Map(), word).ui.cur), false);
});

test('a link to the drawing that this browser has opens that one, to its last digit and by its names; an older one opens as it was then', () => {
  const held = own(1.000004, 2), names = JSON.parse(held.get(KEY)).items.map((it) => it.id), word = page(held).keep.word(), P = page(held, word);
  assert.deepEqual([P.ui.cur.items.map((it) => it.id), P.ui.cur.items[0].raw[0], P.keep.isLent()], [names, 1.000004, false]);
  P.draws(3);
  const older = page(held, word);
  assert.deepEqual([older.lines(), older.keep.isLent(), older.kept()], [[1000, 2000], true, [1000, 2000, 3000]]);
});

test('a page that is loaded again: his drawing as it was last, though the address is a line behind; a link\'s, which he has not touched, as the link has it', () => {
  const held = own(1, 2), behind = page(held).keep.word();
  page(held).draws(3);
  assert.deepEqual([page(held, behind, true).lines(), page(held, behind, true).keep.isLent()], [[1000, 2000, 3000], false]);
  // (where the browser keeps nothing the address is all there is)
  assert.deepEqual(page(null, behind, true).lines(), [1000, 2000]);
  const word = wordFor(7), P = page(held, word);
  assert.deepEqual([page(held, P.keep.word(), !P.keep.isLent()).lines(), P.kept()], [[7000], [1000, 2000, 3000]]);
});

test('another address in the page that is open: its drawing; with none in it his own; and the way back to one from the book leaves what is up', () => {
  const held = own(1), P = page(held), rev = () => `${P.ui.cur.rev}`, seen = new Set([rev()]);
  const goes = (w, lines, lent) => { P.open(w); assert.deepEqual([P.lines(), P.keep.isLent()], [lines, lent], String(w)); };
  const next = (w, lines, lent) => { goes(w, lines, lent); assert.ok(!seen.has(rev()), 'the view knows another drawing by its number'); seen.add(rev()); };
  next(wordFor(5), [5000], true); next(wordFor(6), [6000], true); goes(null, [6000], true); next('', [1000], false); next(wordFor(5), [5000], true); next(page(held).keep.word(), [1000], false);
  goes('', [1000], false); goes('9zzz', [1000], false);
  assert.deepEqual(P.kept(), [1000]);
  // and until its drawing is up a surface tells what its address said, and none of another surface's
  P.keep.open(wordFor(8)); assert.deepEqual([P.keep.word(), P.keep.isLent()], [wordFor(8), true]); P.keep.open(null); assert.deepEqual([P.keep.word(), P.keep.isLent()], ['', false]);
});

test('the drawing that a surface comes with is nobody\'s and is in no address; one that he has cleared is, and opens empty', () => {
  const P = page(new Map());
  assert.deepEqual([P.keep.word(), P.ui.cur.starter], ['', true]);
  P.ui.cur.items = []; P.touched();
  const word = P.keep.word();
  assert.ok(word.length > 0 && word.length < 4, word);
  assert.deepEqual(page(own(3), word).ui.cur.items, []);
});

test('two tabs, one with a link\'s drawing and one with his own: neither comes into the other, until he draws on the link\'s', () => {
  const held = own(1), a = page(held), b = page(held, wordFor(5));
  a.draws(2); b.keep.heard(KEY); assert.deepEqual([b.lines(), b.keep.isLent()], [[5000], true]);
  b.keep.saveNow(); a.keep.heard(KEY); assert.deepEqual([a.lines(), a.kept()], [[1000, 2000], [1000, 2000]]);
  b.draws(6); a.keep.heard(KEY); assert.deepEqual([a.lines(), a.kept()], [[1000, 2000], [5000, 6000]]);
});

// ---- the built page, whole, in Node (tools/lib/page-twin/)
let dir = '';
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), env = { ...process.env };
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draw-link-'));
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js, n = 4) => [{ act: 'run', js: `${js}; return '';` }, ...rest(n)];
const stroke = (x, y, dx, dy) => [{ act: 'down', x, y, type: 'mouse' }, ...Array.from({ length: 8 }, (_, i) => ({ act: 'move', x: x + (dx * (i + 1)) / 8, y: y + (dy * (i + 1)) / 8 + 0.004 * Math.sin(i), type: 'mouse' })), { act: 'up', x: x + dx, y: y + dy, type: 'mouse' }, ...rest(6)];
const SAYS = { act: 'run', js: `const d = o.draw(), s = o.state(), all = (store) => Object.fromEntries(Array.from({ length: store.length }, (_, i) => [store.key(i), store.getItem(store.key(i))])), kept = { local: all(localStorage), session: all(sessionStorage) };
  return JSON.stringify({ bar: decodeURIComponent(location.hash), print: s.print, things: o.drawDo('items').map((x) => [x.type, x.ink, x.a, x.beads ?? x.n, Array.from(x.raw ? x.raw.slice(0, 2) : x.at.slice(0, 2)), x.w]), lent: d.ui.lent, starter: d.ui.starter, undo: d.ui.canUndo, stored: Object.entries(kept.local).filter(([k]) => k.startsWith('orbiflow.draw.1.')).map(([, v]) => JSON.parse(v).items.length), kept });` };
async function visit(address, kept, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a link', device: 'laptop', address, kept, theme: 'dark', brief: true, steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** The same things in the same places, but for so much of a line's width. */
const alike = (a, b, says, off) => {
  assert.deepEqual(b.things.map((x) => x.slice(0, 4)), a.things.map((x) => x.slice(0, 4)), says);
  a.things.forEach((x, i) => assert.ok(Math.hypot(b.things[i][4][0] - x[4][0], b.things[i][4][1] - x[4][1]) < off * x[5], `${says}: the ${x[0]} stands ${b.things[i][4]} for ${x[4]}`));
};

/** The store of a browser that has a drawing of its own there: the same things, drawn with a wider pen. */
const wider = (local) => Object.fromEntries(Object.entries(local).map(([k, v]) => [k, k.startsWith('orbiflow.draw.1.') ? JSON.stringify({ ...JSON.parse(v), items: JSON.parse(v).items.map((it) => ({ ...it, w: 1.5 * it.w })) }) : v]));

test('what somebody draws stays out of the page\'s record, which is told the address without it', () => {
  const was = globalThis.location, page = { view: { m: null, patZoom: 1 }, print: { kind: 'draw' } };
  globalThis.location = { hash: '#k=632&print=draw&drawn=' + wordFor(1, 2) };
  try {
    for (const now of ['', 'k=632&z=2&print=draw&drawn=' + wordFor(3)]) {
      const says = createPageReport({ page, getFluid: () => null, getPlayCtrl: () => ({ getPlay: () => null }), fluidy: () => false, activeChart: () => '' }, { governor: {} }, { getUiFlags: () => ({}), addressNow: () => now });
      assert.deepEqual([says.getAddressHash(), says.getView().url], [now ? '#k=632&z=2&print=draw' : '#k=632&print=draw', '#k=632&print=draw']);
    }
    // (a link that a line's end was put into on its way)
    globalThis.location = { hash: '#k=632&print=draw&drawn=' + wordFor(1, 2).replace(/^(.{9})/, '$1%20') + '&theme=dark' };
    assert.equal(createPageReport({ page, getFluid: () => null, getPlayCtrl: () => ({ getPlay: () => null }), fluidy: () => false, activeChart: () => '' }, { governor: {} }, { getUiFlags: () => ({}), addressNow: () => '' }).getView().url, '#k=632&print=draw&theme=dark');
  } finally { globalThis.location = was; }
});

test('on the page: what a hand has drawn is in the bar as soon as it rests, a new browser opens it, the page loaded again has his own, and the other prints say nothing of it', async () => {
  // (one surface: tools/check/draw/a-link-opens-the-drawing-that-was-made.mjs has fourteen views in a browser)
  const tools = [['pen', 'c1', { beads: 2 }, 0.42, 0.4, 0.1, 0.07], ['wheel', 'c3', {}, 0.55, 0.45, 0.03, 0.02], ['cannon', '#f2b134', {}, 0.45, 0.6, 0.04, -0.03], ['pulse', 'c0', { alpha: 0.5 }, 0.57, 0.6, 0.02, 0.03]];
  const [bare, drawn, jets, again] = await visit('#k=*642&print=draw', undefined, SAYS, run("o.drawDo('clear')"), tools.map(([tool, ink, set, ...way]) => [run(`o.drawDo('tool', '${tool}'); o.drawDo('ink', '${ink}'); o.drawDo('set', ${JSON.stringify(set)})`), stroke(...way)]), rest(40), SAYS, run("o.setPrint('jets')", 40), SAYS, run("o.setPrint('draw')", 40), SAYS);
  assert.ok(!/drawn=/.test(bare.bar) && bare.starter, bare.bar);
  assert.equal(drawn.things.length, 4); assert.match(drawn.bar, /&drawn=1[\w-]+$/, drawn.bar);
  assert.ok(!/drawn=/.test(jets.bar), jets.bar); assert.equal(again.bar.split('&drawn=')[1], drawn.bar.split('&drawn=')[1]);
  const [linked] = await visit(drawn.bar, undefined, SAYS), [his] = await visit(drawn.bar, drawn.kept, SAYS), [other] = await visit(drawn.bar, { local: wider(drawn.kept.local), session: {} }, SAYS);
  alike(drawn, linked, 'in a new browser', 0.15); assert.deepEqual([linked.bar, linked.lent, linked.stored], [drawn.bar, true, []]);
  alike(drawn, his, 'loaded again', 1e-4); assert.deepEqual([his.lent, his.bar], [false, drawn.bar]);
  alike(drawn, other, 'over a drawing of his own', 0.15); assert.deepEqual([other.lent, other.undo, other.stored], [true, true, [4]]);
});

test('on the page: a step back to his own and on to the link\'s again, and two fingers that come down with the eraser in the hand, make the link\'s none of his; a line that he draws on it does', async () => {
  const key = 'orbiflow.draw.1.H|*642', wide = (x, ink) => ({ t: 's', ink, w: 0.6, a: 1, b: 0, sp: 1, r: 0, p: [x, -0.4, x + 0.1, 0, x, 0.4] }), own = JSON.stringify({ v: 1, kind: 'H', no: 1, items: [{ id: 'dhis', ...wide(0.3, 'c1') }] });
  const step = (what) => run(`o.drawDo('${what}')`, 40), finger = (act, id) => ({ act, x: id === 7 ? 0.47 : 0.57, y: 0.5, type: 'touch', id }), two = [run("o.drawDo('tool', 'eraser')"), finger('down', 7), ...rest(3), finger('down', 8), ...rest(3), finger('up', 8), finger('up', 7), ...rest(40)];
  const said = await visit(`#k=*642&print=draw&drawn=${drawnWord({ kind: 'H', items: [wide(-0.2, 'c3')] })}`, { local: { [key]: own }, session: {} }, SAYS, step('undo'), SAYS, step('redo'), SAYS, two, SAYS, run("o.drawDo('tool', 'pen')"), stroke(0.42, 0.4, 0.1, 0.07), rest(40), SAYS);
  assert.deepEqual(said.map((x) => [x.things.map(([, ink]) => ink).join(), x.lent, x.kept.local[key] === own]), [['c3', true, true], ['c1', false, true], ['c3', true, true], ['c3', true, true], [`c3,${said.at(-1).things.at(-1)[1]}`, false, false]]);
});
