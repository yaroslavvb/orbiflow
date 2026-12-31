// The list of views in its two forms (src/page-views.js, src/view-list.js), and the two lists of the page that have a short form and a long one, side by side. His note of Mon 28 Dec 2026, 14:03 (n-1228-140352), in Chrome on the laptop,
// at × in the Pebbles: "the long press on the projection view has too many controls. The zoom, turn, and center, those need to be gone. Instead, just have it as an expanded list. … simplify the extended projection view." And of the prints'
// (typed, Tue 22 Dec): "I want the long press to give me the expanded view."
//
// The class: every kind of surface with its views, whichever is in front, the ones that the long list alone has among them; every hand that opens a list, and every way that one goes; on a wide window, where a list floats, and on a phone, where
// it is a drawer of the page. The last two on the built page in Node (tools/lib/page-twin/). Where the list stands and how it looks is a browser's to say: tools/check/ui/the-views-key-held-shows-every-view.mjs.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { longList } from '../src/view-list.js';
import { createViewsUI } from '../src/page-views.js';
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED, chartsListed, isHypChart } from '../src/chart.js';
import { RADIAL_CHARTS } from '../src/radial-chart.js';
import { SPHERE_CHARTS_MORE, sphereChartsFor, sphereChartsListed } from '../src/sphere-chart.js';
import { euclidChartsFor } from '../src/euclid-chart.js';
import { playApart } from '../tools/lib/page-twin/thread.mjs';

// ---------------------------------------------------------------------------------------------- which views it has

/** Each family's views (views-note.js, viewFamily): all of them, and what the short list has with `now` in front. */
const FAMILIES = {
  H: [[...CHARTS_OFFERED, ...CHARTS_MORE], chartsListed], H_unf: [[...CHARTS_OFFERED, ...CHARTS_MORE], chartsListed],
  S_centro: [sphereChartsFor('centro'), (now) => sphereChartsListed('centro', now)], S_noncentro: [sphereChartsFor('noncentro'), (now) => sphereChartsListed('noncentro', now)],
  ...Object.fromEntries(['wallpaper', 'frieze', 'rosette'].map((sub) => [sub, [euclidChartsFor(sub), () => euclidChartsFor(sub)]])),
};

test('the long list is the short one grown longer: its views in their places, and after them every other that the surface has, whichever is in front', () => {
  for (const [family, [all, short]] of Object.entries(FAMILIES)) {
    const first = short(all[0]);
    for (const now of all) {
      const long = longList(family, short(now));
      assert.deepEqual(long, all, `${family}, ${now} in front`);
      assert.deepEqual(long.slice(0, first.length), first, `${family}: it begins as the short one does`);
      assert.ok(short(now).includes(now) && long.includes(now), `${family}: the view in front stands in both`);
    }
  }
  // (what the page can show of the hyperbolic plane and is in no list is the half-plane, off it at his word of Thu 17 Dec 2026. A link opens it, and then it stands in both)
  const hyp = [...new Set([...CHARTS, ...RADIAL_CHARTS])];
  assert.ok(hyp.every(isHypChart)); assert.deepEqual(hyp.filter((c) => !FAMILIES.H[0].includes(c)), ['uhp']);
  assert.deepEqual(longList('H', chartsListed('uhp')), ['disc', 'log', 'band', 'uhp', 'klein', 'equi', 'area', 'soft']);
  // (a flat surface has as many in both, and a held key shows them all the same)
  for (const sub of ['wallpaper', 'frieze', 'rosette']) assert.deepEqual(longList(sub, euclidChartsFor(sub)), euclidChartsFor(sub));
  assert.deepEqual(longList(null, []), [], 'a bad surface has none');
  assert.ok(SPHERE_CHARTS_MORE.every((c) => ['centro', 'noncentro'].some((sub) => sphereChartsFor(sub).includes(c))));
});

// ---------------------------------------------------------------------------------------------- a gray line

/** An element as large as the list needs one. */
function el(className = '') {
  const attrs = new Map(), heard = {}, own = {
    className, hidden: false, disabled: false, title: '', dataset: {}, style: { setProperty() {} }, children: [], offsetHeight: 38, scrollHeight: 0, clientHeight: 0,
    get textContent() { return ''; }, set textContent(v) { own.children = []; }, get firstElementChild() { return own.children[0] ?? null; },
    append(...es) { for (const e of es) { e.parentElement = own; own.children.push(e); } },
    setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'class') own.className = v; }, getAttribute: (k) => attrs.get(k) ?? null, removeAttribute(k) { attrs.delete(k); if (k.startsWith('data-')) delete own.dataset[k.slice(5)]; },
    addEventListener(type, fn, capture) { heard[type] ??= []; heard[type][capture ? 'unshift' : 'push'](fn); },
    tell(type, more = {}) { let on = true; const e = { type, target: own, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() { on = false; }, ...more }; for (const fn of heard[type] || []) if (on) fn(e); },
    closest(sel) { for (let e = own; e; e = e.parentElement) if (e.className.split(' ').includes(sel.slice(1))) return e; return null; },
    querySelector: (sel) => own.children.find((c) => (sel === '[aria-checked="true"]' ? c.getAttribute('aria-checked') === 'true' : false)) ?? null, querySelectorAll: () => [], contains: () => false,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }), focus() { doc.activeElement = own; },
  };
  own.ownerDocument = doc;
  return own;
}
const doc = { activeElement: null, addEventListener() {}, createElement: () => el(), getElementById: () => el() };

test('a view that a print has no picture for is gray in the long list, as in the short one: pressed it says why, takes nothing, and the list stays', (t) => {
  const names = { document: doc, window: { addEventListener() {}, innerHeight: 900 }, Element: Object, getComputedStyle: () => ({ position: 'absolute', getPropertyValue: () => 'none' }) }, was = Object.keys(names).map((k) => [k, globalThis[k]]);
  Object.assign(globalThis, names); t.after(() => { for (const [k, v] of was) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; });
  const said = [], taken = [], told = [], key = el(), rows = el(), page = { view: { m: { kind: 'H' }, chartKind: 'disc' } };
  createViewsUI({
    stage2: el(), barEl: el(), chartBtn: { querySelector: () => null }, viewsKey: key, viewsNote: el(), viewsHeadEl: el(), viewsRowsEl: rows, viewsNowName: el(), still: true, page,
    isUnfoldOpen: () => false, setChart: (c) => taken.push(c), closePrintMenu() {}, hostFoot() {}, whyNot: (c) => (RADIAL_CHARTS.includes(c) ? 'Not with this print' : ''), onWhy: (line, why) => said.push([line.dataset.view, why]),
    onViewsNoteChange: (open, all) => told.push([open, all]),
  });
  const isUp = () => key.getAttribute('aria-expanded') === 'true', press = (view) => rows.tell('click', { target: rows.children.find((b) => b.dataset.view === view) });
  key.tell('contextmenu', { button: 2 });
  assert.deepEqual([isUp(), rows.children.map((b) => b.dataset.view), told], [true, FAMILIES.H[0], [[true, true]]]);
  assert.deepEqual(rows.children.filter((b) => b.getAttribute('aria-disabled') === 'true').map((b) => b.dataset.view), ['log', 'equi', 'area', 'soft']);
  press('soft'); press('log');
  assert.deepEqual([said, taken, isUp()], [[['soft', 'Not with this print'], ['log', 'Not with this print']], [], true]);
  press('klein'); assert.deepEqual([taken, isUp()], [['klein'], false], 'one that can be had is taken, and the list goes');
  key.tell('click'); press('log'); press('band');
  assert.deepEqual([rows.children.length, said.length, taken, isUp(), told.map(([open, all]) => (open ? (all ? 'long' : 'short') : 'away'))], [3, 3, ['klein', 'band'], true, ['long', 'away', 'short']], 'the short one stays');
});

// ---------------------------------------------------------------------------------------------- the two lists, on the page

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. (LISTS_PAGE: another one, so that these can be seen to fail on the page before) */
function builtPage() {
  if (process.env.LISTS_PAGE) return process.env.LISTS_PAGE;
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'views-list-forms-'));
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

// (a drawer is 180 ms on its way: one long frame, and a few to come to rest)
const rest = (n, ms) => Array.from({ length: n }, () => ({ act: 'rest', ...(ms ? { ms } : {}) })), still = [...rest(2), ...rest(1, 450), ...rest(2)], click = (on, n = 0) => [{ act: 'click', on, n }, ...still], key = (k) => [{ act: 'key', key: k }, ...still], run = (js) => [{ act: 'run', js }, ...still];
const hold = (on) => [{ act: 'pointerdown', on }, ...rest(2, 300), { act: 'pointerup' }, ...still], ask = (fn) => ({ act: 'run', js: `return JSON.stringify((${fn})(o))` });
const onPicture = (dx) => [{ act: 'down', x: 0.3, y: 0.4 }, { act: 'move', x: 0.3 + dx, y: 0.4 }, { act: 'up', x: 0.3 + dx, y: 0.4, click: !dx }, ...still];
/** What the page answered to each question of a walk, in their order. type: the hand that holds a key and strokes the picture. */
async function walk(address, steps, device = 'laptop', type = device === 'laptop' ? 'mouse' : 'touch') {
  const all = [...rest(20), ...steps.flat(Infinity).map((s) => (/^(pointerdown|pointerup|down|move|up)$/.test(s.act) ? { ...s, type } : s))];
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the lists', device, address: `#${address}`, theme: 'dark', steps: all } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

/** The two lists: the key, the list, its lines, and which of them is another than the one in front. (Of the prints one with nothing to set: from its line the Tab key goes out of the list. The Waves, the second line since Wed 30 Dec 2026, have three rows) */
const LISTS = { prints: ['#print-pick', '#print-menu', '.print-opt', '[data-print="chain"]'], views: ['#views-key', '#views-note', '.views-row', '[data-view="band"]'] };
/** How the two stand: 'long', 'short' or 'away', and '*' where the keyboard is on the key. */
const STAND = ask((o) => {
  const said = (key, all) => (key.getAttribute('aria-expanded') === 'true' ? (all ? 'long' : 'short') : 'away') + (document.activeElement === key ? '*' : ''), $ = (id) => document.getElementById(id);
  return { prints: said($('print-pick'), $('print-menu').dataset.all === '1'), views: said($('views-key'), o.views().whole) };
});
/** What a hand does to one of them, `L` its four selectors, and how it stands then. */
const HANDS = {
  'a press': [(L) => click(L[0]), 'short'],
  'a hold': [(L) => hold(L[0]), 'long'],
  'the right button': [(L) => run(`document.querySelector('${L[0]}').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))`), 'long'],
  'an arrow key on the key': [(L) => [run(`document.querySelector('${L[0]}').focus()`), key('ArrowDown')], 'long'],
  'a hold on the key of the short one': [(L) => [click(L[0]), hold(L[0])], 'long'],
  'held, and held again': [(L) => [hold(L[0]), hold(L[0])], 'long'],
  'held, and the key pressed': [(L) => [hold(L[0]), click(L[0])], 'away'],
  'held, and pressed twice': [(L) => [hold(L[0]), click(L[0]), click(L[0])], 'short'],
  'held, and another line pressed': [(L) => [hold(L[0]), click(`${L[1]} ${L[2]}${L[3]}`)], 'away*'],
  'held, and the line in front pressed': [(L) => [hold(L[0]), click(`${L[1]} ${L[2]}[aria-checked="true"]`)], 'away*'],
  'held, and Escape': [(L) => [hold(L[0]), key('Escape')], 'away*'],
  'held, and Escape with the keyboard on its key': [(L) => [hold(L[0]), run(`document.querySelector('${L[0]}').focus()`), key('Escape')], 'away*'],
  'held, and Tab': [(L) => [hold(L[0]), run(`document.querySelector('${L[1]} ${L[2]}[aria-checked="true"]').focus()`), key('Tab')], 'away'],
  'a press, and Escape with the keyboard on nothing': [(L) => [click(L[0]), run('document.activeElement.blur()'), key('Escape')], 'away*'],
  'held, and a tap on the picture': [(L) => [hold(L[0]), onPicture(0)], 'away'],
  'held, and another card opened': [(L) => [hold(L[0]), run('o.centre.open()')], 'away'],
};
/** Whatever is open goes, and the keyboard is on nothing. */
const cleared = [key('Escape'), run('o.centre.close(); document.activeElement.blur()')];

test('the long list of the views does under every hand what the long list of the prints does: a mouse on a wide window, a finger on a phone, the Pencil on the iPad', async () => {
  const stands = (said) => said.replace('*', '');
  // (a hold of 0.6 s: the Pencil's tap is a press still at 0.8, page-pen.js, and one of these is a hold already)
  for (const [device, hand] of [['laptop', 'mouse'], ['pixel-10', 'touch'], ['ipad-chrome', 'pen']]) {
    const [prints, views] = await Promise.all(Object.entries(LISTS).map(async ([name, L]) => (await walk('k=3333&print=quotient&marks=0', Object.values(HANDS).map(([steps]) => [steps(L), STAND, cleared]), device, hand)).map((s) => s[name])));
    Object.entries(HANDS).forEach(([says, [, want]], i) => {
      for (const [name, is] of Object.entries({ prints: prints[i], views: views[i] })) assert.equal(want.endsWith('*') ? is : stands(is), want, `${says}, ${device}: the list of ${name}`);
    });
  }
  // (one at a time: the one puts the other away)
  const both = await walk('k=3333&print=quotient&marks=0', [hold('#print-pick'), STAND, hold('#views-key'), STAND, hold('#print-pick'), STAND]);
  assert.deepEqual(both.map((s) => Object.values(s).map(stands)), [['long', 'away'], ['away', 'long'], ['long', 'away']]);
});

test('a stroke over the picture puts the long list away where it floats, and leaves it where it is a drawer of the page, which would move under the hand; the short one it leaves', async () => {
  // (so it is with the prints', whose styles say in another way that it floats: the browser section has both)
  const stroke = (open) => [open('#views-key'), onPicture(0.05), STAND, cleared];
  for (const [device, long] of [['laptop', 'away'], ['pixel-10', 'long']]) assert.deepEqual((await walk('k=3333&print=quotient&marks=0', [stroke(hold), stroke(click)], device)).map((s) => s.views.replace('*', '')), [long, 'short'], device);
});

test('a finger or a Pencil that stays on a line of either list has pressed it: Android sends no click for one that stays, and tells of it as its own long press, sooner than the page\'s hold', async () => {
  // (Play\'s list and Reload\'s have heard that since Wed 23 Dec 2026, n-1223-105453. A line of the views opened the view\'s card by it until that went, on Mon 28 Dec, and was dead then, as a print\'s had always been)
  const WHAT = ask((o) => [o.state().print, o.state().chart, document.getElementById('print-pick').getAttribute('aria-expanded') === 'true', o.views().open]), on = (L, id) => `${L[1]} ${L[2]}[data-${L === LISTS.prints ? 'print' : 'view'}="${id}"]`;
  const tell = (line, type) => ({ act: 'run', js: `document.querySelector('${line}').dispatchEvent(new PointerEvent('${type}', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 7, isPrimary: true }))` });
  // (nothing is laid out in Node, and a line may have the place of the key there, which is the key's own for 0.6 s after its press: float-place.js, ownPlaces)
  /** It comes down, does `more`, and goes, and no click comes of it. */
  const stays = (line, more) => [{ act: 'pointerdown', on: line }, more, tell(line, 'pointerup'), { act: 'pointercancel' }, ...still];
  const WAYS = [(line) => stays(line, rest(2, 300)), (line) => stays(line, [rest(1, 400), tell(line, 'contextmenu')]), (line) => stays(line, [{ act: 'pointerslip', dy: 14 }, rest(2, 300)])];
  for (const [device, hand] of [['pixel-10', 'touch'], ['ipad-chrome', 'pen'], ['laptop', 'mouse']]) for (const [form, open] of [['short', click], ['long', hold]]) {
    const [prints, views] = await Promise.all([[LISTS.prints, ['clocks', 'weave', 'jets']], [LISTS.views, ['band', 'log', 'disc']]].map(([L, ids]) => walk('k=3333&print=quotient&marks=0', WAYS.map((way, i) => [open(L[0]), rest(2, 400), way(on(L, ids[i])), WHAT, cleared]).slice(0, hand === 'mouse' ? 1 : 3), device, hand)));
    // (a mouse's button that stays down is a press as it comes up, by the browser's click, and here it came up beside the line)
    if (hand === 'mouse') { assert.deepEqual([prints, views], [[['quotient', 'disc', true, false]], [['quotient', 'disc', false, true]]], `a mouse, the ${form} lists`); continue; }
    assert.deepEqual(prints, [['clocks', 'disc', false, false], ['kagome', 'disc', false, false], ['kagome', 'disc', true, false]], `${device}, the ${form} list of prints: one that stays, one that Android tells of, and one that slides`);
    assert.deepEqual(views, [['quotient', 'band', false, form === 'short'], ['quotient', 'log', false, form === 'short'], ['quotient', 'log', false, true]], `${device}, the ${form} list of views`);
  }
});

/** The list of views as it is read: its lines, which is in front, what else a hand could move in it, and how many there are for a reader of the screen. */
const READ = ask((o) => {
  const note = document.getElementById('views-note'), v = o.views();
  return { ids: v.rows.map((r) => r.id), on: v.rows.filter((r) => r.on).map((r) => r.id), names: v.rows.every((r) => r.name && r.pic), whole: v.whole, open: v.open, head: v.head, else: note.querySelectorAll('input, output, select, a, label, svg[role]').length + [...note.querySelectorAll('button')].filter((b) => !b.dataset.view).length, chart: o.state().chart, address: o.state().address };
});

test('on every kind of surface a held key shows all of its views by name and drawing, and nothing else to set; one that is taken comes in front, and the short list has it for as long', async () => {
  const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
  for (const [sig, family, chart, take] of [['3333', 'H', 'disc', 'soft'], ['x', 'S_centro', 'globe', 'lee'], ['532', 'S_noncentro', 'globe', 'lambert'], ['632', 'wallpaper', 'plane', 'riemann'], ['22i', 'frieze', 'plane', 'ring'], ['5.', 'rosette', 'plane', 'riemann']]) {
    const [all, short] = FAMILIES[family], line = click(`#views-rows .views-row[data-view="${take}"]`);
    const [held, taken, pressed, anew] = await walk(`k=${sig}&marks=0`, [hold('#views-key'), READ, line, READ, click('#views-key'), READ, hold('#views-key'), READ]);
    assert.deepEqual([held.open, held.whole, held.ids, held.on, held.names, held.else, held.head], [true, true, all, [chart], true, 0, `${COUNT[all.length]} views of the pattern`], `${sig}, held`);
    assert.deepEqual([taken.open, taken.chart], [false, take], `${sig}: ${take} is taken, and the list goes`);
    assert.match(taken.address, new RegExp(`(^|&)chart=${take}(&|$)`));
    assert.deepEqual([pressed.open, pressed.whole, pressed.ids, pressed.on], [true, false, short(take), [take]], `${sig}: the short list then`);
    assert.deepEqual([anew.whole, anew.ids, anew.on], [true, all, [take]], `${sig}: and the long one, with every view where it stood`);
  }
});

test('in Unfold the key shows them all too: a hyperbolic surface opens in every one of its views', async () => {
  const [held, taken] = await walk('k=3333&print=quotient&tab=surface&unf=0.5', [rest(20), hold('#views-key'), READ, click('#views-rows .views-row[data-view="klein"]'), READ]);
  assert.deepEqual([held.open, held.whole, held.ids, held.on, taken.open, taken.chart], [true, true, FAMILIES.H_unf[0], ['disc'], false, 'klein']);
});

test('a radial view has the number that its surface gives it, or its address; and an address\'s goes with its surface, for no control of the page could put it back', async () => {
  const NUMBER = ask((o) => ({ ...o.state().chartParam, address: o.state().address })), type = (sig) => [{ act: 'write', on: '#custom-in', text: sig, end: 'Enter' }, ...rest(30)];
  const [own, next] = await walk('k=3333&print=quotient&chart=equi&reach=5', [NUMBER, type('*642'), NUMBER]);
  assert.deepEqual([own.v, /(^|&)reach=5(&|$)/.test(own.address)], [5, true], 'the address\'s');
  assert.ok(own.start !== 5 && next.v === next.start && next.start !== own.start && !/reach=/.test(next.address), `the next surface's own: ${JSON.stringify(next)}`);
});
