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
import { addItem, clearDrawing, makeElement, makeStroke, movedItem, packDrawing, redo, removeItems, replaceItem, undo } from '../src/draw-model.js';
import { slide } from '../src/draw-geom.js';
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
  const pick = (id) => { ui.pickedId = id; }, parts = { bar: { soon() {}, sayState() {} }, hand: { forget() {} }, acts: { pick, pickedItem: () => ui.cur?.items.find((x) => x.id === ui.pickedId) ?? null, showPicked: () => { said.shown++; }, retell() {} } };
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
    // (where the two windows are of one size these are the same three in both, though each tab came with its own)
    if (quick) { const C = browser(), c = tab(C), d = tab(C), both = [...order].map((who) => draws(who === 'a' ? c : d)); t.mock.timers.tick(2000); for (const T of [c, d]) assert.deepEqual(new Set(T.names()), new Set([...tab(browser()).names(), ...both])); assert.equal(d.names().length, FIRST + both.length, `${d.names()}`); }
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
  // no step is one that changes nothing, or nothing but the order
  for (const T of [a, b]) for (let n = 0; n < 40 && T.ui.cur.past.length; n++) { const was = T.names().sort().join(); undo(T.ui.cur); assert.notEqual(T.names().sort().join(), was); }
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

test('a thing that one tab has moved or changed is one thing in the other, whatever was done to it and however far that one steps back', (t) => {
  // (it came as a new thing: a step back in the other tab stood the wheel as it had been beside it, and a count slid from 5 to 11 left seven wheels on one spot. Found Fri 25 Dec 2026 by a second reader)
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const wheelsOf = (T) => T.ui.cur.items.filter((x) => x.type === 'wheel').map((x) => [x.at[0], x.n, x.ink]), tick = () => t.mock.timers.tick(400);
  const does = (T, more) => { const w = T.ui.cur.items.find((x) => x.type === 'wheel'); replaceItem(T.ui.cur, w.id, { ...w, ...more }); T.changed(); }, back = (T) => { undo(T.ui.cur); T.changed(); tick(); };
  // (a drawing that an older build has kept names nothing, and it is so there too)
  for (const old of [false, true]) {
    const B = browser();
    if (old) { const T = tab({ ...B, tabs: [] }); draws(T); tick(); const o = JSON.parse(B.held.get(KEY)); for (const x of o.items) delete x.id; delete o.no; B.held.set(KEY, JSON.stringify(o)); }
    const a = tab(B), b = tab(B), own = draws(b), mine = () => b.names().includes(own); tick();
    const chosen = b.ui.pickedId = b.ui.cur.items.find((x) => x.type === 'wheel').id;
    does(a, { at: [0.7, 0.4, 1] }); tick();
    assert.deepEqual([wheelsOf(b), b.ui.pickedId, mine()], [[[0.7, 5, 'c0']], chosen, true], 'moved, and still the one that is chosen');
    for (let n = 6; n <= 11; n++) { does(a, { n }); tick(); }
    // moved, counted and coloured while the other slept
    b.sleeps = true; does(a, { at: [0.2, 0.9, 1] }); does(a, { n: 3 }); does(a, { ink: 'c2' }); tick(); b.wake();
    assert.deepEqual([wheelsOf(b), b.ui.pickedId], [[[0.2, 3, 'c2']], chosen]);
    back(b); assert.equal(mine(), false, 'the first step back takes what was drawn here');
    for (const T of [a, b]) assert.deepEqual(wheelsOf(T), [[0.2, 3, 'c2']], 'and the wheel is as the other tab left it');
    for (let i = 0; i < 9; i++) { back(b); for (const T of [a, b]) assert.equal(wheelsOf(T).length, 1, `${i + 2} steps back`); }
    // and that one goes back over its own ten steps, once it has the other's line back by one: one wheel at each
    back(a); assert.ok(a.names().includes(own));
    for (let i = 0; i < 10; i++) { back(a); for (const T of [a, b]) assert.equal(wheelsOf(T).length, 1, `${i + 1} steps back in the other`); }
    assert.deepEqual(wheelsOf(b), [[0, 5, 'c0']]);
    // changed in both before they have heard of each other: one, as the last of them has it
    does(a, { n: 7 }); does(b, { n: 8 }); tick(); tick(); for (const T of [a, b]) assert.equal(wheelsOf(T).length, 1); assert.deepEqual(wheelsOf(a), wheelsOf(b));
  }
  // what this page has changed or taken away and not kept yet stays so while the other keeps something else
  {
    const B = browser(), a = tab(B), b = tab(B); draws(a); tick(); const l = draws(a); t.mock.timers.tick(300);
    const cannons = (T) => T.ui.cur.items.filter((x) => x.type === 'cannon').length; does(b, { n: 9 }); removeItems(b.ui.cur, [b.ui.cur.items.find((x) => x.type === 'cannon').id]); b.changed(); t.mock.timers.tick(100);
    assert.deepEqual([b.names().includes(l), wheelsOf(b)[0][1], cannons(b), cannons(a)], [true, 9, 0, 1], 'it has heard, and has its own'); tick(); tick();
    for (const T of [a, b, tab(B)]) assert.deepEqual([T.names().includes(l), wheelsOf(T)[0][1], cannons(T)], [true, 9, 0]);
  }
  // two dots on one spot in a drawing that an older build has kept are two
  {
    const B = browser(), T = tab(browser()), dot = () => makeStroke('E', [2.5, 0.1, 1], { ink: 'c1', w: 0.02 }); addItem(T.ui.cur, dot()); addItem(T.ui.cur, dot());
    const o = JSON.parse(JSON.stringify(packDrawing(T.ui.cur, 'E'))); for (const x of o.items) delete x.id; delete o.no; B.held.set(KEY, JSON.stringify(o));
    const a = tab(B), b = tab(B), dots = (T) => T.names().filter((l) => l === 'l2500').length; assert.equal(dots(a), 2); removeItems(a.ui.cur, [a.ui.cur.items.at(-1).id]); a.changed(); tick(); assert.deepEqual([dots(a), dots(b)], [1, 1]);
  }
  // what was made here, and moved there, goes by a step back here
  const B = browser(), a = tab(B), b = tab(B), pulse = makeElement('E', 'pulse', [0.5, 0.5, 1], null, {}), pulses = (T) => T.ui.cur.items.filter((x) => x.type === 'pulse').length;
  addItem(b.ui.cur, pulse); b.changed(); tick(); const its = a.ui.cur.items.find((x) => x.type === 'pulse'); replaceItem(a.ui.cur, its.id, { ...its, at: [1, 1, 1] }); a.changed(); tick();
  assert.deepEqual([pulses(a), pulses(b)], [1, 1]); back(b); assert.deepEqual([pulses(a), pulses(b)], [0, 0]); back(a); assert.deepEqual([pulses(a), pulses(b)], [1, 1], 'and is there again by one there');
});

// (theirs stay open for days, and a new page beside an old one is what they have right after a release. Two readers of the joined page, Sat 26 Dec 2026)
test('a tab that still has the page of before is left apart: nothing that it keeps takes a thing from the picture here or brings one twice, not even once it is loaded anew, and what is drawn here is kept as before', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tick = () => t.mock.timers.tick(400);
  for (const kind of ['E', 'H', 'S']) {
    const B = browser(kind), key = 'orbiflow.draw.1.' + SIG[kind], POINT = { E: (x) => [2 + x, 0.4, 1], H: (x) => [0.8, 0.6 + x, Math.hypot(1, 0.8, 0.6 + x)], S: (x) => [Math.cos(x), 0, Math.sin(x)] }[kind];
    const stroke = (x) => makeStroke(kind, [...POINT(0), ...POINT(x)], { ink: 'c1', w: 0.02 }), adds = (T, it) => { addItem(T.ui.cur, it); T.changed(); tick(); return it.id; }, ids = (T) => T.ui.cur.items.map((x) => x.id), had = () => JSON.parse(B.held.get(key)).items;
    /** The page of before keeps these things: with no names, and the ninth place of a heading another one, for it reads and writes them anew. */
    const older = (items) => { const its = JSON.parse(JSON.stringify(items)); for (const it of its) { delete it.id; if (it.d) it.d = it.d.map((v) => v + 1e-9); } const text = JSON.stringify({ v: 1, kind, items: its }); B.held.set(key, text); for (const T of B.tabs) T.keep.heard(key); return text; };
    const a = tab(B); adds(a, stroke(0.1)); const wheel = adds(a, makeElement(kind, 'wheel', POINT(0.5), null, { r: 0.11 })), before = had(), two = adds(a, stroke(0.2)), all = ids(a), steps = a.ui.cur.past.length;
    // it does not know of the second line, and keeps one of its own; it has carried the wheel; it leaves Draw; it has cleared its drawing
    for (const items of [[...before, { ...before.at(-2), w: 0.031 }], before.map((it) => (it.id === wheel ? { ...it, q: POINT(0.7).slice(0, it.q.length) } : it)), before, []]) {
      const text = older(items);
      assert.deepEqual([ids(a), a.ui.cur.past.length], [all, steps], `${kind}: ${text}`);
      a.keep.saveNow(); assert.deepEqual(had().map((x) => x.id), all, 'and as Draw is left here, that is what is kept, as before');
    }
    // a step back takes the last line and nothing else, one forward brings it, and what is drawn next is in the store with all the others
    undo(a.ui.cur); a.changed(); tick(); assert.deepEqual(ids(a), all.filter((l) => l !== two)); redo(a.ui.cur); a.changed(); tick(); older(before);
    const three = adds(a, stroke(0.3)); assert.deepEqual(ids(a), [...all, three]); assert.deepEqual(had().map((x) => x.id), [...all, three]);
    // two new tabs are one drawing, whatever the old one keeps in between: what is drawn, and what is taken away
    const b = tab(B); older(before); const four = adds(b, stroke(0.4)); for (const T of [a, b]) assert.deepEqual(new Set(ids(T)), new Set([...all, three, four]), kind);
    older(before); removeItems(b.ui.cur, [two]); b.changed(); tick(); for (const T of [a, b]) assert.ok(!ids(T).includes(two) && ids(T).length === all.length + 1);
    // the old one is loaded anew: it has what it kept, and those two have theirs, whoever draws; and what is opened next is one with it
    older(before); const mine = ids(a), c = tab(B), d = tab(B), five = adds(c, stroke(0.5)); assert.equal(c.ui.cur.items.length, before.length + 1); assert.deepEqual([ids(a), new Set(ids(b))], [mine, new Set(mine)], kind); assert.deepEqual(ids(d), ids(c));
    const six = adds(a, stroke(0.6)); assert.ok(ids(b).includes(six) && !ids(c).includes(six) && ids(d).includes(five)); assert.deepEqual(ids(tab(B)), ids(a));
  }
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

test('by lot: two tabs that draw, move, change, erase, step back and forward, sleep, and find the store full. No line that was kept is gone that nobody took away, nothing is there twice at any time, and in the end all three have one drawing', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // (on a plane, on the hyperbolic plane and on a ball: read and written anew, a wheel's heading had another ninth place on those two, and each tab took the other's for a new one)
  const PLACE = { E: () => [2 + ++made / 1000, 0.1, 1], H: () => { const d = 1 + (++made % 3000) / 1000; return [Math.sinh(d) * 0.6, Math.sinh(d) * 0.8, Math.cosh(d)]; }, S: () => { const a = ++made / 1000; return [Math.sin(a) * 0.6, Math.sin(a) * 0.8, Math.cos(a)]; } }, I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let kept = 0, taken = 0, changed = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const kind = 'EHS'[seed % 3], B = browser(kind), T = [tab(B), tab(B, kind === 'S' ? [0.6, 0, 0.8] : [0.3, 0.2, kind === 'H' ? Math.hypot(1, 0.3, 0.2) : 1])], u = rnd(seed * 7919), things = new Map(), gone = new Set(), handled = new Map(T.map((who) => [who, new Set()]));
    /** A thing's name is this test's own, by the text that it has in the store: what was moved keeps it, and the page does not see it. */
    const named = new Map(), textOf = (it) => JSON.stringify(packDrawing({ items: [it] }, kind).items[0]), nameOf = (it) => { const k = textOf(it); if (!named.has(k)) named.set(k, `first ${named.size}`); return named.get(k); }, names = (who) => who.ui.cur.items.map(nameOf);
    const makes = (who) => { const at = PLACE[kind](), it = u() < 0.6 ? makeStroke(kind, [...at, ...PLACE[kind]()], { ink: 'c1', w: 0.02 }) : makeElement(kind, u() < 0.5 ? 'wheel' : 'pulse', at, null, u() < 0.5 ? { r: 0.1 } : { r: 0.1 * u() + 0.05, speed: 1 + u() }); named.set(textOf(it), `n${things.size}`); things.set(nameOf(it), who); addItem(who.ui.cur, it); who.changed(); };
    const changes = (who) => {
      const { cur } = who.ui, it = cur.items[Math.floor(u() * cur.items.length)];
      if (!it) return;
      const name = nameOf(it), next = it.type !== 'stroke' && u() < 0.5 ? movedItem(kind, it, I, slide(kind, PLACE[kind](), [...PLACE[kind]()])) : it.type !== 'stroke' && u() < 0.6 ? { ...it, n: 1 + (it.n % 4) } : { ...it, ink: `c${Math.floor(5 * u())}` };
      if (!next) return;
      replaceItem(cur, it.id, next); named.set(textOf(cur.items.find((x) => x.id === it.id)), name); who.changed(); changed++;
    };
    /** What a hand has taken away in a tab, by what is there before and after. (Brought back, it may be gone or not: the other tab may have taken it away too.) A step back takes away what was made in that tab alone, and one forward what was erased there, or brought back by a step. */
    const by = (who, does, mayTake) => { const was = names(who), { rev } = who.ui.cur; does(who.ui.cur); const is = new Set(names(who)); for (const l of was) if (!is.has(l)) { assert.ok(mayTake(l), `walk ${seed}: a step took ${l} of the other tab`); gone.add(l); } for (const l of is) if (!was.includes(l)) handled.get(who).add(l); if (who.ui.cur.rev !== rev) who.changed(); };
    for (let i = 0; i < 26; i++) {
      const who = T[u() < 0.5 ? 0 : 1], k = u();
      if (k < 0.32) makes(who); else if (k < 0.46) changes(who);
      else if (k < 0.54) by(who, (cur) => { if (cur.items.length > 1) removeItems(cur, [cur.items[Math.floor(u() * cur.items.length)].id]); }, (l) => handled.get(who).add(l));
      else if (k < 0.66) by(who, undo, (l) => things.get(l) === who); else if (k < 0.72) by(who, redo, (l) => handled.get(who).has(l));
      else if (k < 0.78) who.sleeps = true; else if (k < 0.87) { if (who.sleeps) who.wake(); }
      else if (k < 0.9) B.room = !B.room; else who.keep.saveNow();
      if (u() < 0.6) t.mock.timers.tick(u() < 0.5 ? 150 : 400);
      for (const x of T) assert.equal(new Set(names(x)).size, x.ui.cur.items.length, `walk ${seed}, step ${i}: nothing twice, ${names(x)}`);
    }
    B.room = true; for (const who of T) who.wake(); for (const who of T) { who.keep.saveNow(); t.mock.timers.tick(400); } t.mock.timers.tick(2000);
    const all = names(tab(B)), { writes } = B;
    assert.deepEqual([new Set(names(T[0])), new Set(names(T[1]))], [new Set(all), new Set(all)], `walk ${seed}`);
    for (const who of T) assert.deepEqual(who.ui.cur.items.map(textOf), JSON.parse(B.held.get('orbiflow.draw.1.' + SIG[kind]) ?? '{"items":[]}').items.map((x) => JSON.stringify(x)), `walk ${seed}: in one form and one order`);
    for (const l of things.keys()) if (!gone.has(l)) assert.ok(all.includes(l), `walk ${seed}: ${l} is gone, and nobody took it away`);
    t.mock.timers.tick(60000); assert.equal(B.writes, writes, `walk ${seed}: and nobody writes any more`);
    kept += all.length; taken += gone.size;
  }
  assert.ok(kept > 1800 && taken > 400 && changed > 800, `${kept} things kept, ${taken} taken away, ${changed} moved or changed`);
});

// ---- the page's own ears: the built page in Node (tools/lib/page-twin/), and what another tab would write
let dir = '';
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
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
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'two tabs', device: 'laptop', address: '#k=632&print=draw', theme: 'dark', brief: true, steps: steps.flat(Infinity) } });
  assert.equal(fell, undefined); assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), []);
  const said = lines.filter((l) => l.startsWith('  gives "[[')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
  assert.equal(said.length, 6);
  const theirs = [311, 322, 333, 344, 355], first = said[0][0].length;
  assert.deepEqual(said.map(([here]) => theirs.filter((l) => here.includes(l))), [[], [311], [311, 322], [311, 322, 333], [311, 322, 333, 344], theirs], 'told; seen again; as it draws itself; from another print; and from another surface');
  said.forEach(([here, there], i) => { assert.equal(here.length, first + theirs.filter((l) => here.includes(l)).length + (i > 2 ? 1 : 0), `${i}: ${here}`); assert.deepEqual(there, here, `${i}: the store has what is on the screen`); });
});

// (2222 has a plane of its own for each two points that it is told from, flat.js, and a drawing's places are in that. "Time + Color" goes by one name for them all since Sat 26 Dec 2026, and by that one alone nobody would find what was kept
// before; and after a cut the lines would lie elsewhere in the picture)
test('a drawing of 2222 is kept by the two points that this is told from: the one that is in the store is found, gives way to another after a cut about two others, and is there again after one about the first two', async () => {
  const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js, n = 4) => [{ act: 'run', js: `${js}; return '';` }, ...rest(n)], cut = (a, b) => run(`if (o.model().st.vis) o.join(1); o.setDecompose(true); o.choose(null); o.choose({ f: ${a} }); o.choose({ f: ${b} }); o.cut()`, 50);
  const text = JSON.stringify(packDrawing({ items: [{ ...makeStroke('E', [0.411, 0.1, 1, 0.6, 0.2, 1], { ink: 'c2', w: 0.03 }), id: 1 }] }, 'E'));
  const SAYS = { act: 'run', js: "return JSON.stringify([o.model().st.pair.join(), o.drawDo('items').filter((x) => x.type === 'stroke' && Math.round(1000 * x.raw[0]) === 411).length, Object.keys(localStorage).filter((k) => k.startsWith('orbiflow.draw.1.')).length]);" };
  const steps = [rest(30), run(`localStorage.setItem('orbiflow.draw.1.E|2222:0,1', '${text}')`), run("location.hash = '#k=2222&print=draw'", 50), SAYS, cut(0, 3), SAYS, cut(0, 1), SAYS];
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a pillow', device: 'laptop', address: '#k=442&print=draw', theme: 'dark', brief: true, steps: steps.flat(Infinity) } });
  assert.equal(fell, undefined); assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), []);
  assert.deepEqual(lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8))).slice(0, 2)), [['0,1', 1], ['0,3', 0], ['0,1', 1]]);
});
