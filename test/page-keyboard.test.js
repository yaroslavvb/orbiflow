// page-keyboard.test.js — which of the two pictures has the keys + − 0 (src/page-keyboard.js): the one in front, whether the other is up beside it or not, or the figure where the last hand was on it; what Escape puts away; and that after a
// press of a hand on any control the keys go on doing what they say. (On the whole page, over all of its controls: test/keys-after-a-press.test.js.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { installKeyboard } from '../src/page-keyboard.js';

/** A control as the keyboard finds it: control('button'), control('button', { popup: 'menu' }) (the key of a list), control('input', { type: 'range' }), control('button', { role: 'menuitemradio', in: control('div', { role: 'menu' }) }). */
function control(tag, { type = '', role = '', popup = '', in: parent = null } = {}) {
  const el = { tagName: tag.toUpperCase(), type, closest: (list) => (list.split(', ').some(is) ? el : parent?.closest(list) ?? null) };
  const is = (one) => (one[0] === '[' ? one === `[role="${role}"]` || (!!popup && (one === `[aria-haspopup="${popup}"]` || one === '[aria-haspopup]')) : one === tag || one === `${tag}[type="${type}"]` || (one === `${tag}:not([type="range"])` && type !== 'range'));
  return el;
}

/** The keyboard over a page that stands so: tab, the picture in front; both, is the other up beside it (a wide window with the scissors on); on, the element that has the focus; up, the list or the card that is open; unfold, is Unfold open under it. → press(key): what was done, in words; click(el): a hand's press, that leaves the keyboard there; focus(el): it goes there by itself */
function keysOver({ tab, both, dec = both, on = 'body', hand = false, zip = false, framed = false, up = '', unfold = false }) {
  const heard = {}, done = [], none = () => false, c3 = { id: 'c3' }, body = { id: 'body' }, root = new Set(), doc = { activeElement: on === 'c3' ? c3 : body, addEventListener() {}, documentElement: { toggleAttribute: (name, is) => { if (is) root.add(name); else root.delete(name); } } };
  const g = swapGlobals({ document: doc, window: { addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); }, open: (to) => done.push(`a tab at ${to}`) }, location: { assign: (to) => done.push(`to ${to}`) } });
  installKeyboard({
    page: { hand: {}, layout: { decomposing: dec, mainTab: tab } }, ask: { marksOn: none }, dom: { $: (id) => (id === 'c3' ? c3 : id === 'cut' ? { disabled: false } : null) },
    parts: {
      stage: { zoomBy: (by) => done.push(`the figure ${by > 1 ? 'nearer' : 'farther'}`) }, openHand: { has: () => hand, zoomBy: (log) => done.push(`the pattern ${log > 0 ? 'nearer' : 'farther'}`) },
      places: { wayHome: () => done.push('the pattern home') }, print: { lent: none, setMarks: () => done.push('the marks') }, play: { isOn: none, pausePattern: () => done.push('the print held') }, cuts: { choose: (what) => done.push(`${what} chosen`), cutNow: () => done.push('a cut') }, catalog: { famous: { isOpen: none }, bookGo: (d) => done.push(d > 0 ? 'the next surface' : 'the surface before') }, timeColor: { tcDialog: { isOpen: () => up === 'time and color', close: (back) => done.push(`time and color away${back ? ', the keyboard on its key' : ''}`) } }, guests: { zipNow: () => (zip ? { zoomBy: (by) => done.push(`the patch ${by > 1 ? 'nearer' : 'farther'}`) } : null), unfNow: () => (unfold ? { close: () => done.push('Unfold away'), toggle: () => done.push('Unfold plays or stops') } : null), guestKinds: { press: () => { done.push('the figure unfolds'); return { ok: true }; } } },
      surfaceViews: { isUp: () => up === 'the drawings', close: (back) => done.push(`the drawings away${back ? ', the keyboard on its key' : ''}`) },
      layout: { both: () => both, shown2: () => both || tab === 'pattern', shown3: () => both || tab === 'surface', resetFigure: () => done.push('the figure home') },
      printMenu: { isPrintMenuOpen: () => up === 'the prints', closePrintMenu: (back) => done.push(`the prints away${back ? ', the keyboard on its key' : ''}`) }, views: { isNoteOpen: () => up === 'the views', closeViewsNote: (back) => done.push(`the views away${back ? ', the keyboard on its key' : ''}`) },
      chrome: { isFull: none }, about: { infoUp: none }, theme: { FRAMED_ELSEWHERE: framed }, url: { miniAddress: () => 'orbiflow-mini/#k=642' }, paths: { pathPop: { leftOn: none, isOpen: none } },
    },
  }, () => {});
  return {
    press(key, more = {}) { let kept = false; for (const fn of heard.keydown) fn({ key, code: key, ...more, preventDefault() { kept = true; }, stopPropagation() {} }); return [done.splice(0).join(' and ') || 'nothing', kept]; },
    /** The key comes up: has the page kept that from the browser? */
    lift(key) { let kept = false; for (const fn of heard.keyup) fn({ key, code: key, preventDefault() { kept = true; } }); return kept; },
    click(el) { for (const fn of heard.pointerdown) fn({ target: el }); doc.activeElement = el; },
    focus(el) { doc.activeElement = el; },
    tabbed: () => root.has('data-tabbed'), body, c3,
    end: () => g.restore(),
  };
}

test('+ − 0 are the keys of the picture in front, with the other one up beside it as without, and the figure\'s while the focus is on it', () => {
  for (const tab of ['surface', 'pattern']) for (const both of [true, false]) for (const on of ['body', 'c3']) {
    const says = `the ${tab} in front, ${both ? 'both up' : 'alone'}, the focus on ${on}`;
    if (on === 'c3' && tab === 'pattern' && !both) continue;                                                              // (it is not there)
    const K = keysOver({ tab, both, on }), who = tab === 'surface' || on === 'c3' ? 'the figure' : 'the pattern';
    try {
      for (const [key, does] of [['+', 'nearer'], ['=', 'nearer'], ['-', 'farther'], ['0', 'home'], ['Home', 'home']]) assert.deepEqual(K.press(key), [`${who} ${does}`, true], `${says}: ${key}`);
      assert.deepEqual(K.press('q'), ['nothing', false], says);
    } finally { K.end(); }
  }
  // (Zip it up lies over the figure, which would go nearer unseen)
  const Z = keysOver({ tab: 'surface', both: false, zip: true });
  try { assert.deepEqual(['+', '=', '-', '_'].map((k) => Z.press(k)[0]), ['the patch nearer', 'the patch nearer', 'the patch farther', 'the patch farther']); } finally { Z.end(); }
  // (what Unfold has laid open is the pattern's, whichever tab is in front)
  const K = keysOver({ tab: 'surface', both: false, hand: true });
  try { assert.deepEqual([K.press('+'), K.press('0')], [['the pattern nearer', true], ['the figure home', true]]); } finally { K.end(); }
});

test('Escape puts away the list or the card that is up, wherever the keyboard is, and lets go of what is chosen where none is', () => {
  // (a list hears the keys that are pressed in it; this is for the keyboard elsewhere. A finger's hold leaves it on the key, since Chrome's own long press gives it to what was held, and until Mon 28 Dec 2026 the list of the views stayed there)
  // (and a drag on the model takes it from the board of the drawings to the canvas: until Wed 30 Dec 2026 the board stayed over the figure)
  for (const up of ['the prints', 'the views', 'the drawings', 'time and color', '']) for (const tab of ['pattern', 'surface']) {
    const K = keysOver({ tab, both: false, up });
    try { assert.deepEqual(K.press('Escape'), up ? [`${up} away, the keyboard on its key`, true] : ['null chosen', false], `${up || 'nothing'} is up`); } finally { K.end(); }
  }
  // (and over an open Unfold, which has the keys of both lists, the list alone)
  for (const [up, says] of [['the prints', 'the prints away, the keyboard on its key'], ['the views', 'the views away, the keyboard on its key'], ['', 'Unfold away']]) {
    const K = keysOver({ tab: 'surface', both: false, up, unfold: true });
    try { assert.deepEqual(K.press('Escape'), [says, true], `${up || 'nothing'} is up over Unfold`); } finally { K.end(); }
  }
});

test('M goes to the same view in Orbiflow Mini, and out of a frame of another site in a tab of its own', () => {
  for (const [framed, says] of [[false, 'to orbiflow-mini/#k=642'], [true, 'a tab at orbiflow-mini/#k=642']]) {
    const K = keysOver({ tab: 'pattern', both: false, framed });
    try { for (const key of ['m', 'M']) assert.deepEqual(K.press(key), [says, true]); } finally { K.end(); }
  }
});

const menu = control('div', { role: 'menu' }), CONTROLS = {
  'a key': control('button'), 'the key of a list': control('button', { popup: 'menu' }), 'the key of a card': control('button', { popup: 'dialog' }), 'a tab': control('button', { role: 'tab' }), 'a line of a list that stays up': control('button', { role: 'radio', in: control('div', { role: 'radiogroup' }) }), 'a chip in a card': control('button', { in: control('div', { role: 'dialog' }) }),
  'a line of an open menu': control('button', { role: 'menuitemradio', in: menu }), 'a box to tick': control('input', { type: 'checkbox' }), 'a colour': control('input', { type: 'color' }), 'a link': control('a'),
};
test('his note of Sat 12 Dec 2026, 17:24: "basically, space is there to pause things", also after a press of a hand on a key, which leaves the keyboard there; and it presses the key that the Tab key has gone to', () => {
  for (const [what, el] of Object.entries(CONTROLS)) {
    const K = keysOver({ tab: 'pattern', both: false });
    try {
      // (to whoever has pressed nothing yet a key is one that the keyboard was taken to)
      K.focus(el); assert.deepEqual([K.press(' '), K.lift(' ')], [['nothing', false], false], `${what}, no hand yet`);
      // (as it comes up too, once: a key that a finger has just lit is pressed by Chrome then)
      K.click(el); assert.deepEqual([K.press(' '), K.lift('g'), K.lift(' '), K.lift(' ')], [['the print held', true], false, true, false], `${what}, clicked, and Space let go`);
      K.click(el); assert.deepEqual([K.press(' '), K.press(' ')], [['the print held', true], ['the print held', true]], `${what}, clicked`);
      // (another key in between: in Chrome it makes the ring come, and changes nothing here)
      assert.equal(K.press('g')[0], 'the marks'); assert.deepEqual(K.press(' '), ['the print held', true], `${what}, clicked, and G`);
      // (held down it says it once; and with Shift it is the browser's)
      assert.deepEqual([K.press(' ', { repeat: true }), K.press(' ', { shiftKey: true })], [['nothing', true], ['nothing', false]], `${what}, clicked, and Space held down, or with Shift`);
      // (Tab with Control or Command goes to another tab or window of the browser's: he comes back, and nothing of the page has been gone to)
      for (const more of [{ ctrlKey: true }, { metaKey: true }]) { K.press('Tab', more); assert.deepEqual([K.press(' '), K.tabbed()], [['the print held', true], false], `${what}, clicked, and another tab in between`); }
      K.focus(K.body); K.press('Tab'); K.focus(el); assert.deepEqual([K.press(' '), K.press('Enter'), K.tabbed()], [['nothing', false], ['nothing', false], true], `${what}, reached with the Tab key`);
      K.click(K.body); K.press('Tab', { altKey: true }); K.focus(el); assert.deepEqual([K.press(' '), K.tabbed()], [['nothing', false], true], `${what}, reached with Option and Tab, as in Safari`);
      K.click(el); assert.deepEqual([K.press(' '), K.tabbed()], [['the print held', true], false], `${what}, clicked again`);
    } finally { K.end(); }
  }
  // what the click opened or shut has the keyboard then: the key of a list, once a line of it was chosen; or the list's own line, until an arrow goes along it
  const K = keysOver({ tab: 'pattern', both: false }), key = CONTROLS['a key'], line = CONTROLS['a line of an open menu'];
  try {
    K.click(key); K.focus(line); assert.deepEqual(K.press(' '), ['the print held', true], 'the list just opened by a click');
    K.press('ArrowDown'); assert.deepEqual(K.press(' '), ['nothing', false], 'a line that an arrow has gone to is chosen');
    K.focus(key); assert.deepEqual(K.press(' '), ['the print held', true], 'and the list is shut, the keyboard on its key');
    for (const how of ['Escape', 'Enter']) { K.click(key); K.focus(line); K.press(how); K.focus(key); assert.deepEqual(K.press(' '), ['the print held', true], `opened by a click, and shut with ${how}`); }
  } finally { K.end(); }
});
test('Space after a click is what it is after a press on the picture: Unfold plays or stops, the figure unfolds, and where there is nothing to stop the key is not pressed again either', () => {
  for (const [stands, does] of [[{ tab: 'surface', both: false, unfold: true }, 'Unfold plays or stops'], [{ tab: 'surface', both: false }, 'the figure unfolds'], [{ tab: 'pattern', both: true }, 'the print held']]) {
    const K = keysOver(stands);
    try { K.click(K.body); const picture = K.press(' '); K.click(CONTROLS['a key']); assert.deepEqual([picture, K.press(' ')], [[does, true], [does, true]], does); } finally { K.end(); }
  }
  // (a phone's page, with the scissors on and the figure alone in sight)
  const K = keysOver({ tab: 'surface', both: false, dec: true });
  try { assert.deepEqual(K.press(' '), ['nothing', false]); K.click(CONTROLS['a key']); assert.deepEqual(K.press(' '), ['nothing', true]); } finally { K.end(); }
});
test('a slider that was drawn leaves the page every key but its own: the arrows, Home, End and the page keys; a field that is typed in keeps them all', () => {
  const slider = control('input', { type: 'range' }), dial = control('svg', { role: 'slider' }), field = control('input', { type: 'text' }), DOES = { g: 'the marks', ' ': 'the print held', '+': 'the pattern nearer', '-': 'the pattern farther', 0: 'the pattern home', c: 'a cut', m: 'to orbiflow-mini/#k=642' };
  for (const [what, el] of [['a slider', slider], ['Play\'s dial', dial], ['a box to tick', CONTROLS['a box to tick']]]) for (const how of ['by a hand', 'by the Tab key']) {
    const K = keysOver({ tab: 'pattern', both: false });
    try {
      if (how === 'by a hand') K.click(el); else { K.press('Tab'); K.focus(el); }
      for (const [key, does] of Object.entries(DOES)) if (!(what === 'a box to tick' && key === ' ')) assert.deepEqual(K.press(key), [does, key !== 'c'], `${what}, ${how}: ${key}`);
      // (the dial has no use for Home, and there it takes the picture home as anywhere)
      const own = what === 'a box to tick' ? [] : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ...(what === 'a slider' ? ['Home', 'End', 'PageUp', 'PageDown'] : [])];
      for (const key of own) assert.deepEqual(K.press(key), ['nothing', false], `${what}, ${how}: ${key} is its own`);
      if (what !== 'a slider') assert.deepEqual(K.press('Home'), ['the pattern home', true], `${what}, ${how}: Home`);
    } finally { K.end(); }
  }
  const K = keysOver({ tab: 'pattern', both: false });
  try { K.click(field); for (const key of [...Object.keys(DOES), 'ArrowRight', 'Home']) assert.deepEqual(K.press(key), ['nothing', false], `typed: ${key}`); } finally { K.end(); }
  // (over an open Unfold too, whose arrows go a step)
  const U = keysOver({ tab: 'surface', both: false, unfold: true });
  try { U.click(slider); assert.deepEqual([U.press('ArrowRight'), U.press('+')], [['nothing', false], ['the figure nearer', true]]); } finally { U.end(); }
});
test('and the arrows go through the book after a click on a key that opens a list, where they were dead; on a tab, and in a list that is up, they are its own', () => {
  const K = keysOver({ tab: 'pattern', both: false });
  try {
    for (const what of ['a key', 'the key of a list', 'the key of a card']) { K.click(CONTROLS[what]); assert.deepEqual([K.press('ArrowRight'), K.press('ArrowLeft')], [['the next surface', true], ['the surface before', true]], what); }
    for (const what of ['a tab', 'a line of an open menu', 'a line of a list that stays up']) { K.click(CONTROLS[what]); assert.deepEqual(K.press('ArrowRight'), ['nothing', false], what); }
  } finally { K.end(); }
});
