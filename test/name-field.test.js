// name-field.test.js — the field of the name: every way back into it, and what a key does there next. The whole built page in Node (tools/lib/page-twin/), and beside it what a browser does by itself with a field, in the
// order that Chrome and WebKit do it. His note of Sun 13 Dec 2026, 09:00: "when I type an OrbiFault spec there, click away, and then click back at it to append, it actually replaces the whole thing. Instead, I should be
// able to, append to it and press backspace." (In browsers: tools/check/ui/back-in-the-signature-field-backspace-edits-what-he-typed.mjs.)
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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'name-field-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** What a browser does with the field, of itself: a caret or a selection of its own at each press, before the page hears of the focus or after it, and the text of a key where the selection is. */
const BROWSER = `window.hand ||= (() => {
  const f = document.getElementById('custom-in'), tell = (el, Kind, type, o = {}) => el.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, ...o }));
  const caret = (a, b = a) => { f.setSelectionRange(a, b); tell(document, Event, 'selectionchange'); }, point = (type, pointerType) => tell(f, PointerEvent, type, { pointerType, isPrimary: true, pointerId: 3 });
  const edit = (inputType, data, a, b) => {
    if (!tell(f, InputEvent, 'beforeinput', { inputType, data })) return;
    f.value = f.value.slice(0, a) + (data || '') + f.value.slice(b); caret(a + (data || '').length);
    tell(f, InputEvent, 'input', { inputType, data, cancelable: false });
  };
  const key = (name, does) => { if (tell(document.activeElement, KeyboardEvent, 'keydown', { key: name })) does?.(); tell(document.activeElement, KeyboardEvent, 'keyup', { key: name }); };
  const ends = () => [f.selectionStart, f.selectionEnd];
  return {
    f, caret, edit, key,
    /** A press of 'mouse', 'touch' or 'pen' on the field: the browser's own caret goes to a, or it selects from a to b. (A finger has gone before the focus comes) */
    press(kind, a, b) { point('pointerdown', kind); if (kind !== 'mouse') point('pointerup', kind); f.focus(); caret(a, b); if (kind === 'mouse') point('pointerup', kind); tell(f, PointerEvent, 'click', { pointerType: kind }); },
    /** The Tab key, which selects all of a field that it comes to: Chrome before the page hears of it, WebKit after, and at times with no word of it (seen in the Mac's own, Sun 27 Dec 2026). */
    tab(chrome) { tell(document.body, KeyboardEvent, 'keydown', { key: 'Tab' }); if (chrome) caret(0, f.value.length); f.focus(); if (!chrome) f.setSelectionRange(0, f.value.length); tell(f, KeyboardEvent, 'keyup', { key: 'Tab' }); },
    /** A helper that writes the field anew selects all of it. Chrome's select() brings the focus first, with the caret of the last time; and where the page moves that caret, there is no selection after it. */
    helper() { caret(2); f.focus(); if (f.selectionStart === 2) f.select(); },
    sign(c) { key(c, () => edit('insertText', c, ...ends())); },
    paste(text) { edit('insertFromPaste', text, ...ends()); },
    back() { const [a, b] = ends(); key('Backspace', () => { if (b) edit('deleteContentBackward', null, a === b ? a - 1 : a, b); }); },
    says() { const s = o_().state(), pop = document.getElementById('custom-pop'); return { value: f.value, sel: ends(), in: document.activeElement === f, sig: s.sig, chosen: s.sel, address: s.address, says: pop.hidden ? '' : pop.textContent, dimmed: f.dataset.armed === '1', pad: !document.getElementById('sig-pad').hidden }; },
  };
  function o_() { return window.orbiflow; }
})();`;
const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js, n = 2) => [{ act: 'run', js: `${BROWSER} ${js}; return '';` }, ...rest(n)];
const SAYS = { act: 'run', js: `${BROWSER} return JSON.stringify(hand.says());` };
/** 3333 again, and nobody in the field. */
const anew = [run('hand.f.blur()'), { act: 'address', hash: '#k=3333&print=quotient' }, rest(6)];
/** A walk from an address: what the field and the page said at each SAYS. */
async function walk(steps, device = 'laptop', address = '#k=3333&print=quotient') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the field of the name', device, address, theme: 'dark', brief: true, steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], 'the page runs without an error');
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

test('back in the field, by whatever way, the caret stands at the end of the name, nothing is selected or dimmed, and the next key goes on from there', async () => {
  // (a finger's and a pencil's own caret goes where they came down, on the name's first sign; on an iPad it comes from outside of the page, a while later; the cost stands beside the name)
  const WAYS = [
    ['a finger', "hand.press('touch', 1)"], ['a finger on an iPad', "hand.press('touch', 4); setTimeout(() => hand.caret(1), 20)"], ['the Pencil', "hand.press('pen', 0)"], ['the Tab key in Chrome', 'hand.tab(true)'], ['the Tab key in WebKit', 'hand.tab(false)'],
    ['a press on the cost', "document.getElementById('sig-cost').click()"], ['a mouse, beside the name', "hand.press('mouse', 4)"],
  ];
  const said = await walk([
    WAYS.map(([, enter]) => [run(enter), SAYS, run("hand.sign('2')"), SAYS, run('hand.back()'), SAYS, run('hand.f.blur()')]),
    // (and on from there: Backspace again, a paste, an arrow to another place of the name and a sign there; left, and back in what he has typed)
    run(WAYS[0][1]), run('hand.back()'), SAYS, run("hand.paste('32')"), SAYS, run("hand.key('ArrowLeft', () => hand.caret(4))"), run("hand.sign('3')"), SAYS, run('hand.f.blur()'), run(WAYS[0][1]), SAYS,
  ]);
  WAYS.forEach(([way], i) => {
    const [came, sign, back] = said.slice(3 * i, 3 * i + 3);
    assert.deepEqual([came.value, came.sel, came.in, came.dimmed], ['3333', [4, 4], true, false], `${way}: as he comes`);
    assert.deepEqual([sign.value, sign.sel, sign.sig], ['33332', [5, 5], '33332'], `${way}: a 2`);
    assert.deepEqual([back.value, back.sig], ['3333', '3333'], `${way}: Backspace`);
  });
  const [again, paste, arrow, left] = said.slice(3 * WAYS.length);
  assert.deepEqual([again.value, again.sig], ['333', '333']);
  assert.deepEqual([paste.value, paste.sig, paste.sel], ['33332', '33332', [5, 5]]);
  assert.deepEqual([arrow.value, arrow.sel], ['333332', [5, 5]]);
  assert.deepEqual([left.value, left.sel, left.in], ['333332', [6, 6], true]);
});

test('a mouse has its caret where it was pressed, a selection is whoever made it, and what one does in the field is left alone', async () => {
  const TRIES = [
    ['a click on the name', "hand.press('mouse', 1)", [1, 1], '32333'], ['three clicks', "hand.press('mouse', 0, 4)", [0, 4], '2'],
    ['a long press', "hand.press('touch', 0, 4)", [0, 4], '2'],
    ['a helper', 'hand.helper()', [0, 4], '2'], ['a helper that selects before it goes in', 'hand.f.select(); hand.f.focus()', [0, 4], '2'],
    // (left while it was selected: the browser has the selection there again when a press on the cost brings the focus)
    ['the cost, with the name selected before', "hand.press('mouse', 0, 4); hand.f.blur(); document.getElementById('sig-cost').click()", [4, 4], '33332'],
    ['a second tap', "hand.press('touch', 3); hand.press('touch', 1)", [1, 1], '32333'],
    ['a finger whose caret comes late, and with no word of it', [run("hand.press('touch', 4); setTimeout(() => hand.f.setSelectionRange(1, 1), 20)", 25)], [4, 4], '33332'],
    ['the caret drawn along by its handle, a while after the tap', [run("hand.press('touch', 3)", 40), run('hand.caret(2)')], [2, 2], '33233'],
    ['an arrow right after the Tab key', "hand.tab(false); hand.key('ArrowLeft', () => hand.caret(3))", [3, 3], '33323'],
    // (another window in front, and this one again: the browser tells of the focus anew)
    ['the window gone and back', "hand.press('touch', 4); hand.press('touch', 3); for (const type of ['blur', 'focus']) hand.f.dispatchEvent(new FocusEvent(type))", [3, 3], '33323'],
  ];
  const said = await walk(TRIES.map(([, does]) => [anew, typeof does === 'string' ? run(does) : does, SAYS, run("hand.sign('2')"), SAYS]));
  TRIES.forEach(([what, , sel, value], i) => {
    assert.deepEqual([said[2 * i].value, said[2 * i].sel], ['3333', sel], what);
    assert.equal(said[2 * i + 1].value, value, `${what}, and a 2`);
  });
});

test('one who goes into the field and leaves it changes nothing: by Enter, by Escape, by a press elsewhere; and a name that cannot be read is there to be put right', async () => {
  const LEAVE = ["hand.key('Enter')", "hand.key('Escape')", 'hand.f.blur()'], same = (s) => [s.value, s.sig, s.address, s.chosen, s.says];
  const [was, ...said] = await walk([
    run('o.setDecompose(true)', 20), { act: 'click', on: '#feats .feat', n: 0 }, rest(6), { act: 'click', on: '#feats .feat', n: 1 }, rest(20), SAYS,
    LEAVE.map((leave) => [run("hand.press('touch', 1)", 4), SAYS, run(leave, 4), SAYS]),
    // (a letter that no name has, and the way back to it. What is wrong with it is said to whoever is at the field: until Wed 30 Dec 2026 that stayed, over the Surface's keys on a phone, as he went on with the rest of the page)
    run("hand.tab(true); hand.sign('q')"), SAYS, run('hand.f.blur()'), SAYS, run("hand.press('touch', 0)"), SAYS, run('hand.back()'), SAYS,
    // (what the book puts there is a name like any other)
    run('hand.f.blur(); o.setDecompose(false); o.famous.walk(1)', 8), SAYS, run("hand.press('touch', 0); hand.sign('2')"), SAYS,
  ]);
  assert.equal(was.chosen.length, 2);
  LEAVE.forEach((leave, i) => {
    const [there, gone] = said.slice(2 * i, 2 * i + 2);
    assert.deepEqual([there.in, gone.in], [true, false], leave);
    assert.deepEqual(same(gone), same(was), `${leave}: the page is as it was`);
  });
  const [wrong, left, again, right, book, on] = said.slice(2 * LEAVE.length);
  for (const at of [wrong, left, again]) assert.deepEqual([at.value, at.sig], ['3333q', '3333']);
  assert.match(wrong.says, /unexpected character/); assert.deepEqual([left.says, again.says], ['', wrong.says], 'it goes as he leaves the field, and is there again with him');
  assert.deepEqual([right.value, right.sig, right.says], ['3333', '3333', '']);
  assert.ok(book.sig !== '3333' && book.value === book.sig.replace(/\*/g, '∗'), book.value); assert.equal(on.value, `${book.value}2`);
});

test('on a touch screen the pad\'s signs are added where the caret stands, Delete takes the last, and held it takes sign after sign, so that another name is begun with one hold', async () => {
  const key = (id) => [{ act: 'tap', on: `#sig-pad .sig-key[data-pad="${id}"]` }, rest(2)], hold = (id, n) => [{ act: 'pointerdown', on: `#sig-pad .sig-key[data-pad="${id}"]`, type: 'touch' }, rest(n)], up = [{ act: 'pointerup', type: 'touch' }, rest(2)];
  await Promise.all(['pixel-10', 'ipad-chrome'].map(async (device) => {
    const said = await walk([
      { act: 'tap', on: '#custom-in' }, rest(4), SAYS, key('2'), SAYS, key('back'), SAYS, key('back'), SAYS, key('done'), SAYS,
      // (222 again: held for as long as a hold is on this page, and a while more)
      { act: 'tap', on: '#custom-in' }, rest(4), key('3'), SAYS, hold('back', 60), SAYS, up, SAYS, ['∗', '6', '3', '2'].map(key), SAYS,
      // (let go on the way: what is left is the name, and the page has it)
      key('2'), key('2'), key('2'), key('2'), hold('back', 33), SAYS, up, SAYS,
      // (a selection of his own goes whole, and a sign takes its place)
      run('hand.caret(0, hand.f.value.length)'), key('5'), SAYS, key('done'), SAYS,
    ], device);
    const [came, sign, back, again, done, more, held, let_, name, part, left, over, gone] = said;
    assert.deepEqual([came.value, came.sel, came.dimmed, came.pad], ['3333', [4, 4], false, true], device);
    assert.deepEqual([sign, back, again].map((s) => [s.value, s.sig]), [['33332', '33332'], ['3333', '3333'], ['333', '333']], device);
    assert.deepEqual([done.pad, done.in, done.value], [false, false, '333'], device);
    assert.equal(more.value, '3333', `${device}: back on the pad, a 3 is added`);
    assert.deepEqual([held.value, held.sig, held.pad], ['', '3333', true], `${device}: held, Delete takes all of it, and the picture stands meanwhile`);
    assert.deepEqual([let_.value, let_.sig, let_.in, let_.pad], ['', '3333', true, true], `${device}: let go, the field is empty and in hand`);
    assert.deepEqual([name.value, name.sig], ['∗632', '*632'], device);
    assert.ok(part.value.length > 0 && part.value.length < 8 && part.sig === '*6322222', `${device}: on the way ${part.value}, the page ${part.sig}`);
    assert.deepEqual([left.value, left.sig.replace(/\*/g, '∗')], [part.value, part.value], `${device}: let go there, that is the name`);
    assert.deepEqual([over.value, gone.value, gone.pad], ['5', '5', false], device);
  }));
});
