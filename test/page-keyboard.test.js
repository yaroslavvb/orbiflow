// page-keyboard.test.js — which of the two pictures has the keys + − 0 (src/page-keyboard.js): the one in front, whether the other is up beside it or not, or the figure where the last hand was on it; and what Escape puts away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { installKeyboard } from '../src/page-keyboard.js';

/** The keyboard over a page that stands so: tab, the picture in front; both, is the other up beside it (a wide window with the scissors on); on, the element that has the focus; up, the list or the card that is open; unfold, is Unfold open under it. → press(key): what was done, in words */
function keysOver({ tab, both, on = 'body', hand = false, zip = false, framed = false, up = '', unfold = false }) {
  const heard = {}, done = [], none = () => false, c3 = { id: 'c3' }, body = { id: 'body' };
  const g = swapGlobals({ document: { activeElement: on === 'c3' ? c3 : body, addEventListener() {} }, window: { addEventListener: (type, fn) => { (heard[type] ??= []).push(fn); }, open: (to) => done.push(`a tab at ${to}`) }, location: { assign: (to) => done.push(`to ${to}`) } });
  installKeyboard({
    page: { hand: {}, layout: { decomposing: both, mainTab: tab } }, ask: {}, dom: { $: (id) => (id === 'c3' ? c3 : null) },
    parts: {
      stage: { zoomBy: (by) => done.push(`the figure ${by > 1 ? 'nearer' : 'farther'}`) }, openHand: { has: () => hand, zoomBy: (log) => done.push(`the pattern ${log > 0 ? 'nearer' : 'farther'}`) },
      places: { wayHome: () => done.push('the pattern home') }, print: { lent: none }, play: { isOn: none }, cuts: { choose: (what) => done.push(`${what} chosen`) }, catalog: { famous: { isOpen: none } }, timeColor: { tcDialog: { isOpen: () => up === 'time and color', close: (back) => done.push(`time and color away${back ? ', the keyboard on its key' : ''}`) } }, guests: { zipNow: () => (zip ? { zoomBy: (by) => done.push(`the patch ${by > 1 ? 'nearer' : 'farther'}`) } : null), unfNow: () => (unfold ? { close: () => done.push('Unfold away') } : null) },
      layout: { both: () => both, shown2: () => both || tab === 'pattern', shown3: () => both || tab === 'surface', resetFigure: () => done.push('the figure home') },
      printMenu: { isPrintMenuOpen: () => up === 'the prints', closePrintMenu: (back) => done.push(`the prints away${back ? ', the keyboard on its key' : ''}`) }, views: { isNoteOpen: () => up === 'the views', closeViewsNote: (back) => done.push(`the views away${back ? ', the keyboard on its key' : ''}`) },
      chrome: { isFull: none }, about: { infoUp: none }, theme: { FRAMED_ELSEWHERE: framed }, url: { miniAddress: () => 'orbiflow-mini/#k=642' }, paths: { pathPop: { leftOn: none, isOpen: none } },
    },
  }, () => {});
  return {
    press(key) { let kept = false; for (const fn of heard.keydown) fn({ key, code: key, preventDefault() { kept = true; }, stopPropagation() {} }); return [done.splice(0).join(' and ') || 'nothing', kept]; },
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
  for (const up of ['the prints', 'the views', 'time and color', '']) for (const tab of ['pattern', 'surface']) {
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
