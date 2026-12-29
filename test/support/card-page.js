// card-page.js — "Time + Color"'s card without a browser: its element and its key on a page of stand-ins, for the tests
// that open the card (src/tc-ui.js) and press in it.

/**
 * The stand-ins, which are put back after the test `t`: `pop`, the card's element; `key`, the key that opens it, which is shown; `writes()`,
 * how often the card was written since it was last asked; `press(data, lit, said)`, a click on a control of the card that has that
 * data, one that is on already where `lit`, and the attributes `said`; `come(type)`, a pointer that comes to the key ('pointerenter') or goes down on it ('pointerdown'); `tick(checked)`, the box of "Any permutation"; and `over(i)`, a mouse that
 * comes over the row of the generator i.
 */
export function cardPage(t) {
  const el = () => ({
    style: {}, dataset: {}, innerHTML: '', hidden: true, scrollTop: 0, children: [], classList: { contains: () => false }, setAttribute() {}, getAttribute: () => null, addEventListener() {}, removeEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200, right: 300, bottom: 200 }), focus() {},
  });
  const styles = () => ({ maxHeight: 'none', paddingBottom: '0', getPropertyValue: () => '' });
  const win = { addEventListener() {}, removeEventListener() {}, innerWidth: 1400, innerHeight: 900, getComputedStyle: styles };
  const doc = { addEventListener() {}, removeEventListener() {}, activeElement: null, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: el(), body: el(), defaultView: win };
  class Element {}
  for (const [k, v] of Object.entries({ window: win, document: doc, getComputedStyle: styles, Element })) { const was = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = v; t.after(() => { if (was) Object.defineProperty(globalThis, k, was); else delete globalThis[k]; }); }
  /** An element that keeps who listens to it, and how it is told. */
  const heardBy = (e) => { const heard = {}; e.addEventListener = (type, f) => { (heard[type] ||= []).push(f); }; return (type, ev) => { for (const f of heard[type] || []) f(ev); }; };
  const pop = el(), key = el(), tellPop = heardBy(pop), tellKey = heardBy(key), tellWin = heardBy(win);
  let html = '', n = 0;
  Object.defineProperty(pop, 'innerHTML', { get: () => html, set: (v) => { html = v; n++; } });
  pop.ownerDocument = doc; key.hidden = false;
  return {
    pop, key, writes: () => { const w = n; n = 0; return w; },
    press: (dataset, lit = false, said = {}) => { const chip = Object.assign(new Element(), { dataset, closest: () => chip, getAttribute: (k) => (k === 'aria-checked' ? String(lit) : said[k] ?? null) }); tellPop('click', { target: chip }); },
    tick: (checked) => tellPop('change', { target: Object.assign(new Element(), { dataset: { act: 'generic' }, checked }) }),
    come: (type) => tellKey(type, { type }),
    over: (i) => { const row = Object.assign(new Element(), { dataset: { gen: String(i) }, closest: (sel) => (sel === '.tc-gen' ? row : null) }); pop.contains = (x) => x === row; tellWin('pointermove', { target: row, pointerType: 'mouse', buttons: 0 }); },
  };
}
