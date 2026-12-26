// Draw open in two tabs of one browser on one surface (src/draw-keep.js, and joinDrawing in src/draw-model.js): one drawing. Until Fri 25 Dec 2026 each tab wrote its whole drawing over the other's, a tab that only took another
// print too, and lines that had been kept were gone. DESIGN_PRINCIPLES.md, "Two Orbiflow windows at once": they have two open at times.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDrawKeep } from '../src/draw-keep.js';
import { addItem, clearDrawing, makeElement, makeStroke, packDrawing, redo, removeItems, replaceItem, undo } from '../src/draw-model.js';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { rnd } from './_draw-helpers.js';

const SIG = { E: 'E|632', H: 'H|3333', S: 'S|532' }, KEY = 'orbiflow.draw.1.' + SIG.E;
/** A browser's store, and the tabs that hear of each other's writing: at once, or, asleep, not at all. room: whether it takes anything more. (at: where a tab's picture has the things that a surface comes with) */
function browser(kind = 'E') { return { kind, held: new Map(), tabs: [], room: true, open: true, writes: 0 }; }
function tab(B, at = [0, 0, 1]) {
  const store = {
    getItem: (k) => { if (!B.open) throw new Error('SecurityError'); return B.held.get(k) ?? null; },
    setItem: (k, v) => { if (!B.open) throw new Error('SecurityError'); if (!B.room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); if (B.held.get(k) === v) return; B.held.set(k, v); B.writes++; for (const t of B.tabs) if (t !== T && !t.sleeps) t.keep.heard(k); },
  };
  const ui = { cur: null, sig: '', kind: '', set: null, locate: null, pickedId: null, pickedM: null }, said = { shown: 0 };
  let fr = { sig: SIG[B.kind], kind: B.kind, set: {}, locate: null, start: () => ({ c: at, r: 0.5 }) };
  const pick = (id) => { ui.pickedId = id; }, parts = { bar: { soon() {}, sayState() {} }, hand: { forget() {} }, acts: { pick, pickedItem: () => ui.cur?.items.find((x) => x.id === ui.pickedId) ?? null, showPicked: () => { said.shown++; } } };
  const keep = createDrawKeep({ ui, parts, store, view: { frame: () => fr, touch() {} } });
  const T = { ui, keep, said, sleeps: false, to: (sig) => { fr = { ...fr, sig, set: {} }; keep.frame(); }, wake: () => { T.sleeps = false; keep.heard(); }, names: () => ui.cur.items.map(nameOf), changed: () => { ui.cur.starter = false; keep.save(); } };
  B.tabs.push(T);
  keep.frame();
  return T;
}
let made = 0;
/** A line that no other is: its name is where it begins. */
const line = () => { const x = 2 + ++made / 1000; return makeStroke('E', [x, 0.1, 1, x + 0.2, 0.3, 1], { ink: 'c1', w: 0.02 }); };
const nameOf = (it) => (it.type === 'stroke' ? `l${Math.round(1000 * it.raw[0])}` : it.type);
const draws = (T) => { const it = line(); addItem(T.ui.cur, it); T.changed(); return nameOf(it); };
const inStore = (B) => JSON.parse(B.held.get('orbiflow.draw.1.' + SIG[B.kind])).items.map((x) => (x.t === 's' ? `l${Math.round(1000 * x.p[0])}` : { w: 'wheel', c: 'cannon', p: 'pulse' }[x.t]));
const FIRST = 3;                                                              // (the things that a surface comes with: a wheel, a cannon and a line)

test('what is drawn in either of two tabs is in both and in the store, in whichever order, and a tab that only looks harms nothing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const order of ['ab', 'ba', 'aab', 'abba', 'bbbaab']) for (const quick of [false, true]) {
    const B = browser(), a = tab(B), b = tab(B, [0.4, -0.3, 1]), drawn = [];
    for (const who of order) { drawn.push(draws(who === 'a' ? a : b)); if (!quick) t.mock.timers.tick(400); }
    t.mock.timers.tick(2000);
    for (const [name, has] of [['the store', inStore(B)], ['a', a.names()], ['b', b.names()]]) { assert.deepEqual(drawn.filter((l) => !has.includes(l)), [], `${order}, ${quick ? 'within the 400 ms' : 'one after the other'}: ${name} has ${has}`); const lines = has.filter((l) => l[0] === 'l'); assert.equal(new Set(lines).size, lines.length, `${name}: nothing twice, ${has}`); }
    assert.deepEqual(a.names(), b.names()); assert.deepEqual(a.names(), inStore(B), 'in one order');
    // (what a surface comes with is nobody's, and stands elsewhere in a window of another size: it gives way to what the other tab has made of it)
    if (!quick) assert.equal(a.names().length, FIRST + drawn.length, `${a.names()}`);
    // (Draw is left: the tab writes nothing over what the other has)
    const { writes } = B; b.keep.saveNow(); a.keep.saveNow(); assert.equal(B.writes, writes);
    // a page that is loaded again
    assert.deepEqual(tab(B).names(), a.names());
  }
});

test('a tab that slept through it, or has another surface up, has what was drawn meanwhile when it is seen again or comes back, and what it draws first is kept beside it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const B = browser(), a = tab(B), b = tab(B);
  const first = draws(a); t.mock.timers.tick(400); assert.ok(b.names().includes(first));
  b.sleeps = true;
  const second = draws(a); t.mock.timers.tick(400); assert.ok(!b.names().includes(second), 'it has not heard');
  const own = draws(b); t.mock.timers.tick(400);
  for (const l of [first, second, own]) { assert.ok(inStore(B).includes(l), `${l} is kept`); assert.ok(b.names().includes(l) && a.names().includes(l), l); }
  const third = draws(a); t.mock.timers.tick(400); b.wake(); assert.ok(b.names().includes(third));
  a.to('E|442'); const fourth = draws(b); t.mock.timers.tick(400); assert.ok(!a.names().includes(fourth)); a.to('E|632'); assert.ok(a.names().includes(fourth), 'back on the surface');
  assert.ok(b.said.shown > 0 && a.said.shown > 0, 'and the picture is drawn anew');
});

test('a step back takes away what was done in this tab, and never a line of the other; what was taken away there comes back by one', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const B = browser(), a = tab(B), b = tab(B), tick = () => t.mock.timers.tick(400);
  const mine = draws(b); tick();
  const theirs = draws(a), more = draws(a); tick();
  undo(b.ui.cur); b.changed(); tick();
  for (const T of [a, b]) assert.deepEqual([T.names().includes(mine), T.names().includes(theirs), T.names().includes(more)], [false, true, true]);
  redo(b.ui.cur); b.changed(); tick(); assert.ok(a.names().includes(mine) && inStore(B).includes(mine));
  // all of it cleared in the one: gone in the other, and there again by one step back
  const all = b.names();
  clearDrawing(a.ui.cur); a.changed(); tick(); assert.deepEqual([b.names(), inStore(B)], [[], []]);
  const late = draws(a); tick();
  undo(b.ui.cur); b.changed(); tick(); assert.deepEqual(new Set(b.names()), new Set([...all, late])); assert.deepEqual(new Set(a.names()), new Set(b.names()));
  // no step is one that changes nothing
  for (const T of [a, b]) for (let n = 0; n < 40 && T.ui.cur.past.length; n++) { const was = T.names().join(); undo(T.ui.cur); assert.notEqual(T.names().join(), was); }
});

test('the thing that is chosen stays chosen and keeps its name while the other tab draws, and is let go where that took it away', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const B = browser(), a = tab(B), b = tab(B), wheel = makeElement('E', 'wheel', [0.4, 0.2, 1], [0, 1, 0], { r: 0.1 });
  addItem(b.ui.cur, wheel); b.ui.pickedId = wheel.id; b.changed(); t.mock.timers.tick(400);
  draws(a); t.mock.timers.tick(400);
  assert.equal(b.ui.pickedId, wheel.id); assert.ok(b.ui.cur.items.includes(wheel));
  // (a count of it changed here as a line is drawn there: both)
  replaceItem(b.ui.cur, wheel.id, { ...wheel, n: 9 }); b.changed(); const l = draws(a); t.mock.timers.tick(400);
  for (const T of [a, b]) { assert.ok(T.names().includes(l)); assert.deepEqual(T.ui.cur.items.filter((x) => x.type === 'wheel').map((x) => x.n).sort((x, y) => x - y).at(-1), 9); }
  const its = a.ui.cur.items.find((x) => x.type === 'wheel' && x.n === 9); removeItems(a.ui.cur, [its.id]); a.changed(); t.mock.timers.tick(400);
  assert.equal(b.ui.pickedId, null);
});

test('where the store is full or refused nothing that is on the screen goes, and what waited is kept once there is room', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const B = browser(), a = tab(B), b = tab(B), first = draws(a); t.mock.timers.tick(400);
  B.room = false;
  const waits = draws(b); t.mock.timers.tick(400);
  assert.equal(b.ui.cur.notKept, 'full'); assert.ok(b.names().includes(waits) && !inStore(B).includes(waits));
  B.room = true;
  const next = draws(a); t.mock.timers.tick(400);                             // (the other tab keeps something: this one hears it, has a line that nobody has, and there is room)
  t.mock.timers.tick(400);
  for (const l of [first, waits, next]) assert.ok(inStore(B).includes(l) && a.names().includes(l) && b.names().includes(l), l);
  assert.equal(b.ui.cur.notKept, '');
  B.open = false;
  const lost = draws(a); t.mock.timers.tick(400); a.keep.heard(); b.keep.heard(); assert.equal(a.ui.cur.notKept, 'refused'); assert.ok(a.names().includes(lost) && a.names().includes(first));
  B.open = true; a.keep.saveNow(); assert.ok(inStore(B).includes(lost) && inStore(B).includes(waits));
  // the store emptied from outside: the drawing stays, and is there whole after the next line. And what cannot be read in it takes nothing away
  B.held.clear(); a.keep.heard(null); assert.ok(a.names().includes(first)); draws(a); t.mock.timers.tick(400); assert.ok(inStore(B).includes(first));
  for (const text of ['{', '{"v":9}', '{"v":1,"kind":"H","items":[]}', 'null']) { B.held.set(KEY, text); const was = b.names(); b.keep.heard(KEY); assert.deepEqual(b.names(), was, text); assert.equal(tab(browserWith(text)).names().length, FIRST, `${text}: a page opens with the first drawing`); }
});
const browserWith = (text) => Object.assign(browser(), { held: new Map([[KEY, text]]) });

test('by lot: two tabs that draw, erase, step back and forward, sleep, and find the store full. No line that was kept is gone that nobody took away, and in the end all three have one drawing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // (on a plane, on the hyperbolic plane and on a ball: read and written anew, a wheel's heading had another ninth place on those two, and each tab took the other's for a new one)
  const PLACE = { E: () => [2 + ++made / 1000, 0.1, 1], H: () => { const d = 1 + (++made % 3000) / 1000; return [Math.sinh(d) * 0.6, Math.sinh(d) * 0.8, Math.cosh(d)]; }, S: () => { const a = ++made / 1000; return [Math.sin(a) * 0.6, Math.sin(a) * 0.8, Math.cos(a)]; } };
  let kept = 0, taken = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const kind = 'EHS'[seed % 3], B = browser(kind), T = [tab(B), tab(B)], u = rnd(seed * 7919), things = new Map(), gone = new Set();
    /** The things of a list by name: one is known by its place, as that stands in the store. */
    const named = (items) => packDrawing({ items }, kind).items.map((x) => `${x.t}${(x.p ?? x.q).slice(0, 2)}`), names = (who) => named(who.ui.cur.items);
    const makes = (who) => { const at = PLACE[kind](), it = u() < 0.6 ? makeStroke(kind, [...at, ...PLACE[kind]()], { ink: 'c1', w: 0.02 }) : makeElement(kind, u() < 0.5 ? 'wheel' : 'pulse', at, null, { r: 0.1 * u() + 0.05, speed: 1 + u() }); addItem(who.ui.cur, it); who.changed(); things.set(named([it])[0], it); };
    /** What a hand has taken away in a tab, by what is there before and after. (Brought back, it may be gone or not: the other tab may have taken it away too) */
    const by = (who, does) => { const was = names(who); does(who.ui.cur); const is = new Set(names(who)); for (const l of was) if (!is.has(l)) gone.add(l); if (was.length !== is.size) who.changed(); };
    for (let i = 0; i < 26; i++) {
      const who = T[u() < 0.5 ? 0 : 1], k = u();
      if (k < 0.42) makes(who);
      else if (k < 0.52) by(who, (cur) => { if (cur.items.length > 1) removeItems(cur, [cur.items[Math.floor(u() * cur.items.length)].id]); });
      else if (k < 0.64) by(who, undo); else if (k < 0.7) by(who, redo);
      else if (k < 0.76) who.sleeps = true; else if (k < 0.86) { if (who.sleeps) who.wake(); }
      else if (k < 0.9) B.room = !B.room; else who.keep.saveNow();
      if (u() < 0.6) t.mock.timers.tick(u() < 0.5 ? 150 : 400);
    }
    B.room = true; for (const who of T) who.wake(); for (const who of T) { who.keep.saveNow(); t.mock.timers.tick(400); } t.mock.timers.tick(2000);
    const all = names(tab(B)), { writes } = B;
    assert.deepEqual([new Set(names(T[0])), new Set(names(T[1]))], [new Set(all), new Set(all)], `walk ${seed}`);
    assert.equal(new Set(all).size, all.length, `walk ${seed}: nothing twice, ${all}`);
    for (const l of things.keys()) if (!gone.has(l)) assert.ok(all.includes(l), `walk ${seed}: ${l} is gone, and nobody took it away`);
    t.mock.timers.tick(60000); assert.equal(B.writes, writes, `walk ${seed}: and nobody writes any more`);
    kept += all.length; taken += gone.size;
  }
  assert.ok(kept > 2000 && taken > 400, `${kept} things kept, ${taken} taken away`);
});

// ---- the page's own ears: the built page in Node (tools/lib/page-twin/), and what another tab would write
let dir = '';
function builtPage() {
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), env = { ...process.env };
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draw-two-tabs-'));
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

test('the page hears another tab, and asks when it is seen again; and one that only takes another print or another surface leaves what that has kept', async () => {
  const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => [{ act: 'run', js: `${js}; return '';` }, ...rest(4)];
  const stroke = (y) => [{ act: 'down', x: 0.4, y, type: 'mouse' }, ...Array.from({ length: 8 }, (_, i) => ({ act: 'move', x: 0.4 + 0.012 * (i + 1), y: y + 0.002 * (i + 1), type: 'mouse' })), { act: 'up', x: 0.5, y: y + 0.02, type: 'mouse' }, ...rest(40)];
  /** Another tab keeps one line more. told: and the browser says so to this one. */
  const other = (at, told) => run(`const d = JSON.parse(localStorage.getItem('${KEY}')); d.items.push({ t: 's', ink: 'c2', w: 0.03, a: 1, b: 0, sp: 1, r: 0, p: [${at}, 0.1, ${at} + 0.2, 0.2] }); localStorage.setItem('${KEY}', JSON.stringify(d)); if (${told}) window.dispatchEvent(Object.assign(new Event('storage'), { key: '${KEY}' }))`);
  const SAYS = { act: 'run', js: `const at = (l) => l.filter((x) => (x.type ?? x.t)[0] === 's').map((x) => Math.round(1000 * (x.raw ?? x.p)[0])); return JSON.stringify([at(o.drawDo('items')), at(JSON.parse(localStorage.getItem('${KEY}')).items)]);` };
  const seen = run("document.hidden = false; document.visibilityState = 'visible'; document.dispatchEvent(new Event('visibilitychange'))");
  const steps = [...rest(40), run("o.drawDo('tool', 'pen')"), stroke(0.3), SAYS, other(0.311, true), SAYS, other(0.322, false), seen, SAYS, other(0.333, false), stroke(0.5), SAYS, other(0.344, false), run("o.setPrint('chain')"), rest(40), run("o.setPrint('draw')"), rest(20), SAYS, run("location.hash = '#k=442&print=draw'"), rest(40), other(0.355, false), run("location.hash = '#k=632&print=draw'"), rest(40), SAYS];
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'two tabs', device: 'laptop', address: '#k=632&print=draw', theme: 'dark', steps: steps.flat(Infinity) } });
  assert.equal(fell, undefined); assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), []);
  const said = lines.filter((l) => l.startsWith('  gives "[[')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.equal(said.length, 6);
  const theirs = [311, 322, 333, 344, 355], first = said[0][0].length;
  assert.deepEqual(said.map(([here]) => theirs.filter((l) => here.includes(l))), [[], [311], [311, 322], [311, 322, 333], [311, 322, 333, 344], theirs], 'told; seen again; as it draws itself; from another print; and from another surface');
  said.forEach(([here, there], i) => { assert.equal(here.length, first + theirs.filter((l) => here.includes(l)).length + (i > 2 ? 1 : 0), `${i}: ${here}`); assert.deepEqual(there, here, `${i}: the store has what is on the screen`); });
});
