// The list of prints in its two forms (src/page-print-menu.js). His notes: Sun 20 Dec 2026, 11:41, "hide the less-used
// patterns behind the long press"; Tue 22 Dec, 11:56 (n-1222-115648), at the M5 with the Jets and the Clocks: "the extra
// JETS controls should only appear on long press. On the regular press, I just have the jets, scrolls. Actually, maybe
// just jets, clocks, weave, and fan"; and 12:14 (n-1222-121435): "rename the fan to Quotient." And of the Waves, typed Thu
// 31 Dec, 11:16: "Yes, add it to the short list of layers as well."
//
// A press on the key is the short list, a hold, the right button or an arrow key the long one. The list is made here of
// the template's own lines, in their order, and asked on a surface of each kind.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPrintMenuUI, installPrintKey } from '../src/page-print-menu.js';
import { PRINTS } from '../src/print-kinds.js';
import { noPrintOn } from '../src/print-on.js';
import { makeModel, parseSignature } from '../src/model.js';
import { EQUATIONS } from '../src/fields.js';

const template = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
/** The template's lines: [the print, is it the long list's alone, does it stand in the pair]. */
const PAIR = /<div class="print-pair"[^>]*>([\s\S]*?)<\/div>/.exec(template)[1];
const LINES = [...template.matchAll(/<button class="print-opt"[^>]*data-print="([a-z]+)"([^>]*)>/g)].map(([, id, rest]) => [id, /data-more="1"/.test(rest), PAIR.includes(`data-print="${id}"`)]);
const SHORT = ['jets', 'fields', 'clocks', 'weave', 'quotient', 'triskele'];

// ---- a page as large as the list needs one
function el(id = '', className = '') {
  const attrs = new Map(), heard = new Map(), kids = [];
  const matches = (x, sel) => (sel[0] === '.' ? x.className.split(' ').includes(sel.slice(1)) : x.id === sel.slice(1));
  const under = (x) => x.children.flatMap((c) => [c, ...under(c)]);
  const self = {
    id, className, hidden: false, disabled: false, title: '', textContent: '', value: '', dataset: {}, style: {}, children: kids, parentElement: null, offsetTop: 0, scrollHeight: 0, clientHeight: 0,
    classList: { add() {}, remove() {}, toggle() {} }, ownerDocument: null,
    setAttribute: (k, v) => { attrs.set(k, String(v)); }, getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    append(...ns) { for (const n of ns) { n.parentElement = self; kids.push(n); } },
    insertBefore(n, ref) { n.parentElement = self; kids.splice(kids.indexOf(ref), 0, n); },
    replaceChildren(...ns) { kids.length = 0; self.append(...ns); },
    remove() { const all = self.parentElement.children; all.splice(all.indexOf(self), 1); self.parentElement = null; },
    querySelectorAll: (sel) => under(self).filter((x) => matches(x, sel)), querySelector: (sel) => under(self).find((x) => matches(x, sel)) || null,
    closest(sel) { for (let x = self; x; x = x.parentElement) if (matches(x, sel)) return x; return null; },
    addEventListener(type, fn, capture) { if (!heard.has(type)) heard.set(type, []); heard.get(type)[capture ? 'unshift' : 'push'](fn); },
    // (the window hears a press ahead of the element, as in a browser: page-pops.js, holdOpens)
    tell(type, more = {}) { let on = true; const ev = { type, target: self, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() { on = false; }, ...more }; for (const fn of [...(self.ownerDocument ? win.heard.get(type) || [] : []), ...(heard.get(type) || [])]) if (on) fn(ev); },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    focus() { doc.activeElement = self; },
  };
  return self;
}
const getComputedStyle = () => ({ position: 'absolute', bottom: 'auto', top: '0px', getPropertyValue: () => '' });
const win = { innerHeight: 1000, heard: new Map(), addEventListener(type, fn) { win.heard.set(type, [...(win.heard.get(type) || []), fn]); }, getComputedStyle };
const doc = { activeElement: null, documentElement: el('html'), defaultView: win, createElement: () => el(), addEventListener() {} };
const ROWS = [['print-nozzle', 'nozzle-range'], ['print-visc', 'visc-range'], ['print-wells', 'wells-range'], ['print-cut', 'cut-range'], ['print-equation', 'equation-range'], ['print-fsize', 'fsize-range'], ['print-fshape', 'fshape-range']];
/** What is set of the Waves there, and those of the rows that are theirs. */
const LAST = EQUATIONS.at(-1), FIELD = { equation: LAST.id, size: 1.5, shape: LAST.shape.max }, WAVES = ['print-equation', 'print-fsize', 'print-fshape'];
/** The settings that the open list has in sight. */
const rowsOf = (p) => (p.rows.hidden ? [] : p.rows.children.filter((r) => !r.hidden).map((r) => r.id));
const names = { document: doc, window: win, Element: Object, getComputedStyle }, was = Object.keys(names).map((k) => [k, globalThis[k]]);
before(() => Object.assign(globalThis, names));
after(() => { for (const [k, v] of was) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; } });

/** The list with the surface `sig` up and `print` in front. coat: the print that the Shape of the Surface wears. */
function page(sig, print = 'jets', coat = '') {
  const els = {}, put = (id, cls) => (els[id] = el(id, cls)), menu = put('print-menu'), pair = el('', 'print-pair');
  win.heard.clear(); put('print-pick').ownerDocument = doc; put('slot-main'); menu.hidden = true;
  for (const [id, more, paired] of LINES) {
    const b = el('', 'print-opt'); b.dataset.print = id; if (more) b.dataset.more = '1';
    if (paired) { if (!pair.children.length) menu.append(pair); pair.append(b); } else menu.append(b);
  }
  const rows = put('print-rows'); rows.hidden = true; menu.append(rows);
  for (const [row, range] of ROWS) { rows.append(put(row)); for (const id of [range, range.replace('range', 'out'), range.replace('range', 'stops'), range.replace('range', 'lab')]) els[row].append(put(id)); }
  const state = { view: { m: makeModel(parseSignature(sig)) }, print: { kind: print, surfacePrint: coat, cut: 'own' }, choice: {}, pane: {} }, events = [];
  const fluid = { getNozzle: () => 0.2, getViscosity: () => 0.75, getJetWells: () => ({ counts: [1, 2, 4], count: 2, natural: 2 }), getJetStyle: () => null, getFieldLook: () => FIELD };
  const ui = createPrintMenuUI({ $: (id) => els[id] || null, page: state, getFluid: () => fluid, getSkipLog: () => ({ recordEvent: (op, d) => events.push(`${op} ${d.to}`) }), closeViewsNote() {}, hostFoot() {}, onSetPrint() {}, address() {}, touch() {} });
  installPrintKey({ parts: { popups: { closePopups: (keep) => events.push(`others away but ${keep}`) }, printMenu: ui }, dom: { $: (id) => els[id] || null } });
  ui.syncPrintUI();
  const key = els['print-pick'], up = () => menu.querySelectorAll('.print-opt').filter((b) => !b.hidden && b.dataset.away !== '1');
  return {
    ui, menu, rows, key, state, events, up: () => up().map((b) => b.dataset.print), ticked: () => up().filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.print).join(),
    press: () => { key.tell('click'); return !menu.hidden; }, right: () => key.tell('contextmenu'), arrow: () => key.tell('keydown', { key: 'ArrowDown' }),
    hold: async () => { key.tell('pointerdown', { pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, clientX: 0, clientY: 0 }); await new Promise((r) => setTimeout(r, 620)); key.tell('pointerup', { pointerId: 1 }); },
    walk: (n) => { const at = []; for (let i = 0; i < n; i++) { menu.tell('keydown', { key: 'ArrowDown', target: doc.activeElement }); at.push(doc.activeElement.dataset.print || doc.activeElement.id); } return at; },
    tab: () => menu.tell('keydown', { key: 'Tab', target: doc.activeElement }),
  };
}

test('which lines are the short list\'s is written on them: Jets, Waves, Clocks, Weave, Quotient and Triskele', () => {
  assert.deepEqual(LINES.filter(([, more]) => !more).map(([id]) => id), SHORT);
  assert.deepEqual(LINES.map(([id]) => id), ['jets', 'fields', 'chain', 'scrolls', 'clocks', 'weave', 'pebbles', 'quotient', 'wheels', 'checker', 'triskele', 'pants', 'draw'], 'the long list, in its order');
  assert.match(template, /<div class="print-rows" id="print-rows" hidden>\s*<div class="print-visc" id="print-nozzle"/, 'the settings stand in one block of the list, not there until the long one opens');
});

test('a press is the short list, with no settings under it: the six, and the print in front where that is another', () => {
  for (const sig of ['3333', '*642', '237', '532', '*532', '2222', '*632', '22i', 'oo']) for (const print of SHORT) {
    const p = page(sig, print);
    assert.ok(p.press());
    assert.deepEqual(p.up(), SHORT, `${sig} in ${print}`);
    assert.equal(p.ticked(), print, sig);
    assert.equal(p.rows.hidden, true, `${sig} in ${print}: no viscosity, no wells, no look of the jets`);
    assert.equal(p.menu.dataset.all, undefined);
  }
  // (the print in front keeps its place in the list's order; the Kagome weave is under the Weave)
  const more = { chain: 'jets fields chain clocks weave quotient triskele', scrolls: 'jets fields scrolls clocks weave quotient triskele', pebbles: 'jets fields clocks weave pebbles quotient triskele', pants: 'jets fields clocks weave quotient triskele pants', draw: 'jets fields clocks weave quotient triskele draw', kagome: 'jets fields clocks weave quotient triskele', pinwheels: 'jets fields clocks weave quotient triskele pinwheels', wheels: 'jets fields clocks weave quotient wheels triskele' };
  for (const [print, want] of Object.entries(more)) { const p = page('3333', print); p.press(); assert.equal(p.up().join(' '), want, print); }
  // (the Shape of the Surface: Plain is a line of the long list, and of the short one while it is on)
  const o = page('oo', 'quotient', 'quotient'); o.press();
  assert.deepEqual(o.up(), SHORT, 'a painted Shape');
  const bare = page('oo', 'quotient', 'plane'); bare.press();
  assert.deepEqual([bare.up().join(' '), bare.ticked()], ['jets fields clocks weave quotient triskele plane', 'plane']);
});

test('where the short list stands two to a row an odd one has its first line over both, and an even one and the long list have none so', () => {
  const wide = (p) => p.menu.querySelectorAll('.print-opt').filter((b) => b.dataset.wide === '1').map((b) => b.dataset.print).join();
  for (const [sig, print, want] of [['3333', 'jets', ''], ['3333', 'weave', ''], ['3333', 'pebbles', 'jets'], ['7.', 'clocks', ''], ['7.', 'wheels', 'jets'], ['oo', 'draw', 'jets']]) {
    const p = page(sig, print); p.press();
    assert.deepEqual([p.up().length % 2, wide(p)], [want ? 1 : 0, want], `${sig} in ${print}`);
    p.press(); p.arrow(); assert.equal(wide(p), '', `${sig} in ${print}, the long one`);
  }
  assert.match(fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), /^#print-menu:not\(\[data-all="1"\]\) \.print-opt\[data-wide="1"\] \{ grid-column: 1 \/ -1; \}$/m, 'by the list\'s own name: a rule of less weight lost to those of a phone on its side and of a rosette (a reader\'s find, Thu 31 Dec 2026)');
});

test('a hold, the right button and an arrow key are the long list: every print the surface has, and the settings under them', async () => {
  for (const sig of ['3333', '*642', '532', '*632', '22i']) for (const way of ['hold', 'right', 'arrow']) {
    const p = page(sig, 'jets');
    await p[way]();
    assert.deepEqual(p.up(), LINES.map(([id]) => id).filter((id) => !noPrintOn(p.state.view.m, id)), `${sig}, ${way}`);
    assert.equal(p.rows.hidden, false, `${sig}, ${way}`);
    assert.equal(p.menu.dataset.all, '1');
    assert.equal(p.menu.hidden, false);
    // (n-1220-201730 and his typed ask of 22 Dec: "I want the long press to give me the expanded view": and it stays)
    if (way === 'hold') { p.key.tell('click'); assert.equal(p.menu.hidden, false, 'the click of the release is no press'); assert.equal(p.menu.dataset.all, '1'); }
  }
});

test('the short list grows into the long one under a hold, once told and once counted, and the next press after it is the short one again', async () => {
  const p = page('3333', 'jets');
  p.press(); assert.deepEqual(p.up(), SHORT);
  await p.hold();
  assert.equal(p.up().length, LINES.length - 1, '(all but the Checkerboard, which 3333 has not)');
  assert.deepEqual(p.events.filter((e) => e === 'print-menu open').length, 1, 'one list was opened, not two');
  await new Promise((r) => setTimeout(r, 420));             // (the hold's own click was not sent here: it is let go by itself)
  p.press(); assert.equal(p.menu.hidden, true, 'a press on the key of an open list puts it away');
  p.press(); assert.deepEqual([p.up(), p.rows.hidden], [SHORT, true]);
  assert.ok(p.events.every((e) => /^print-menu|^others away but print$/.test(e)) && p.events.indexOf('others away but print') === 0, 'what else is up goes before the list comes');
});

test('a line the short list leaves out is away and not hidden: hidden says that the surface has no picture for the print', () => {
  const p = page('*642', 'jets'), said = () => p.menu.querySelectorAll('.print-opt').filter((b) => b.hidden).map((b) => b.dataset.print).join();
  p.press(); assert.equal(said(), 'pants'); p.press();
  p.arrow(); assert.equal(said(), 'pants');
  assert.match(fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), /^\.print-opt\[data-away="1"\] \{ display: none; \}$/m, 'and out of sight');
});

// (as a card over the picture the list keeps a finger to itself, and so it did as a drawer of a phone's page, in which it has nothing to scroll: Chrome hears `contain` there too, and the page stood still under a finger on the list. The views' drawer had it right)
test('what is a card over the picture on a large screen and a drawer of the page on a phone lets a finger scroll that page', () => {
  const rules = [...fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, on, says]) => [on.trim(), says]);
  const drawers = rules.filter(([, says]) => /position: static/.test(says)).filter(([on]) => rules.some(([base, says]) => on.endsWith(' ' + base) && /overscroll-behavior: contain/.test(says)));
  assert.deepEqual(drawers.map(([on]) => on.split(' ').at(-1)).sort(), ['.print-menu', '.views-note']);
  for (const [on, says] of drawers) assert.match(says, /overscroll-behavior: auto/, on);
});

test('a list with nothing to choose is none: where the short one would be the print in front alone, a press is the long one', () => {
  for (const sig of ['(13).', '*7.']) {
    const p = page(sig, 'triskele');
    p.press();
    assert.deepEqual([p.up(), p.ticked(), p.menu.dataset.all], [['scrolls', 'wheels', 'triskele', 'draw'], 'triskele', '1'], sig);
    const q = page(sig, 'scrolls');
    q.press();
    assert.deepEqual([q.up(), q.ticked(), q.menu.dataset.all], [['scrolls', 'triskele'], 'scrolls', undefined], `${sig}: with another in front there are two to choose from`);
  }
  const p = page('7.', 'jets'); p.press();
  assert.deepEqual([p.up(), p.menu.dataset.all], [['jets', 'fields', 'clocks', 'triskele'], undefined], 'a rosette the fluid runs on has four of the six');
});

test('the arrow keys walk what is in sight: the six of the short list; the lines and the settings of the long one', () => {
  const p = page('3333', 'jets');
  p.press();
  assert.equal(doc.activeElement.dataset.print, 'jets');
  assert.deepEqual(p.walk(7), ['fields', 'clocks', 'weave', 'quotient', 'triskele', 'jets', 'fields'], 'no stop at a line that is not there');
  p.tab(); assert.equal(p.menu.hidden, true, 'Tab leaves the short list: it has nothing under its lines');
  p.arrow();
  const ids = LINES.map(([id]) => id).filter((id) => id !== 'checker');   // (which 3333 has not)
  assert.deepEqual(p.walk(ids.length + 3), [...ids.slice(1), 'nozzle-range', 'visc-range', 'wells-range', 'jets']);
  assert.deepEqual([1, 2, 3].map(() => { p.tab(); return doc.activeElement.id; }), ['nozzle-range', 'visc-range', 'wells-range'], 'and Tab goes from the lines to the settings, and through them');
  const waves = page('3333', 'fields');
  waves.arrow(); assert.equal(doc.activeElement.dataset.print, 'fields');
  assert.deepEqual(waves.walk(ids.length + 3), [...ids.slice(2), 'equation-range', 'fsize-range', 'fshape-range', 'jets', 'fields'], 'and so through those of the Waves');
});

// His ask, typed Mon 28 Dec 2026, about 16:54: "Can you make this a parameter to Jets, which appears on long press? I want to experiment with it." (What the row does: nozzle-row.test.js.)
test('the size of the Jets\' nozzles is on the long list alone, the first of what is set there, and under no other print', async () => {
  for (const [sig, way] of [['3333', 'hold'], ['*642', 'right'], ['532', 'arrow'], ['*632', 'right'], ['22i', 'arrow'], ['oo', 'right'], ['7.', 'arrow']]) {
    const p = page(sig, 'jets');
    p.press(); assert.deepEqual(rowsOf(p), [], `${sig}, a press`);
    if (way === 'arrow') p.press();                          // (an arrow key on the key of an open list goes through that)
    await p[way](); assert.deepEqual(rowsOf(p), ['print-nozzle', 'print-visc', 'print-wells'], `${sig}, ${way}`);
    assert.equal(p.rows.children[0].children.find((c) => c.id === 'nozzle-out').textContent, '0.20', 'and it says what the fluid has');
  }
  for (const print of PRINTS.filter((k) => k !== 'jets')) { const p = page('3333', print); p.arrow(); assert.ok(!rowsOf(p).includes('print-nozzle'), print); }
  const shape = page('oo', 'jets', 'plane'); shape.arrow(); assert.deepEqual(rowsOf(shape), [], 'a Shape in Plain shows no Jets');
});

// His ask, typed Wed 30 Dec 2026, about 21:30: "implement another layer … with some extra choices of layers using other differential equations". (What the rows do: fields-rows.test.js.)
test('the Waves have three settings on the long list, their equation, their size and what is the equation\'s own, under the Waves alone; and none of another print\'s is there with them', async () => {
  for (const [sig, way] of [['3333', 'hold'], ['*642', 'right'], ['532', 'arrow'], ['*632', 'right'], ['22i', 'arrow'], ['oo', 'right'], ['7.', 'arrow']]) {
    const p = page(sig, 'fields');
    p.press(); assert.deepEqual(rowsOf(p), [], `${sig}, a press`);
    if (way === 'arrow') p.press();
    await p[way](); assert.deepEqual(rowsOf(p), WAVES, `${sig}, ${way}`);
    const [equation, , shape] = WAVES.map((id) => p.rows.children.find((r) => r.id === id).children);
    assert.deepEqual([equation.find((c) => c.id === 'equation-out').textContent, shape.find((c) => c.id === 'fshape-lab').textContent, Number(shape.find((c) => c.id === 'fshape-out').textContent)], [LAST.name, LAST.shape.name, LAST.shape.max], 'and they say what the fluid has');
  }
  for (const print of PRINTS.filter((k) => k !== 'fields')) { const p = page('3333', print); p.arrow(); assert.ok(!rowsOf(p).some((id) => WAVES.includes(id)), print); }
  const shape = page('oo', 'fields', 'plane'); shape.arrow(); assert.deepEqual(rowsOf(shape), [], 'a Shape in Plain shows no Waves');
});

test('right and left go between the Scrolls and the Clocks where both are in sight, and from the Clocks of the short list to no line that is not there', () => {
  const p = page('3333', 'clocks'), right = () => { p.menu.tell('keydown', { key: 'ArrowRight', target: doc.activeElement }); return doc.activeElement.dataset.print; };
  p.press(); assert.equal(doc.activeElement.dataset.print, 'clocks');
  assert.equal(right(), 'clocks', 'the Scrolls are away in the short list');
  p.press(); p.arrow();
  assert.deepEqual([right(), right()], ['scrolls', 'clocks'], 'the long one has the two side by side');
});

test('every print can be reached: what the page can draw and the list has no line for comes by its address, and is a line while it is in front', () => {
  const inList = new Set(LINES.map(([id]) => id));
  for (const kind of PRINTS.filter((k) => !inList.has(k) && k !== 'kagome' && k !== 'commas')) {
    const p = page('3333', kind); p.press();
    assert.equal(p.ticked(), kind);
    assert.equal(p.up().length, SHORT.length + 1, `${kind}: ${p.up()}`);
  }
});
