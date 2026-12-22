import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeModel, shift, cuspDepth, funnelDepth, CUSP_DEPTH_MAX, FUNNEL_DEPTH_MAX } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { dist, ORIGIN } from '../src/hyp.js';
import { specialPointsOf, findSpecialTarget, createCentrePop } from '../src/centre-pop.js';
import { placeIcon } from '../src/gen-names.js';
import { swapGlobals } from './_dom.js';
import { uiSrc } from './support/page-src.js';

const read = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

// Reload's list is the surface's named places and nothing else: until Thu 17 Dec 2026 "Origin" stood first in it (his
// note of that day, 11:53: "it's unclear what they do, maybe they need to be removed"; n-1217-115320). A press on
// Reload itself is the way home.
test('n-1216-102217 / n-1217-115320: specialPointsOf lists the surface\'s named places across H, E, S, and B, with no "Origin"', () => {
  const cases = [
    ['3333', ['P3', 'Q3', 'R3', 'S3']],
    ['*642', ['∗6', '∗4', '∗2']],
    ['23i', ['P2', 'Q3', 'R∞']],
    ['*23i', ['∗2', '∗3', '∗∞']],
    ['o33', ['P3', 'Q3', 'o⁻', 'o⁺']],
    ['2*34', ['P2', '∗3', '∗4']],
    ['o*23', ['o⁻', 'o⁺', '∗2', '∗3']],
    ['23f', ['P2', 'Q3', 'f']],
    ['*|*|*', ['|₁', '|₂', '|₃']],
    ['*2223', ['∗2₁', '∗2₂', '∗2₃', '∗3']],
    ['2222', ['P2', 'Q2', 'R2', 'S2']],
    ['*632', ['∗6', '∗3', '∗2']],
    ['o', ['o⁻', 'o⁺']],
    ['*532', ['∗5', '∗3', '∗2']],
    ['332', ['P3', 'Q3', 'R2']],
    ['x', ['×']],
    // (surfaces with no named place: the list has nothing to offer, and a long press on Reload does what a press does)
    ['23', []],
    ['ii', []],
  ];
  for (const [sig, want] of cases) {
    const pts = specialPointsOf(makeModel(sig));
    assert.ok(pts.every((p) => p.kind !== 'origin' && p.id !== 'origin' && p.label !== 'Origin'), `${sig}: no "Origin" in the list`);
    assert.deepEqual(pts.map((p) => p.label), want, `${sig}: special points match`);
    assert.equal(new Set(pts.map((p) => p.id)).size, pts.length, `${sig}: each place has an id of its own`);
  }
});

// The list as the page builds it: each place its generator's one chip (gen-chip.js), and a mouse or a Pencil held over
// a place, or the keyboard on it, tells the page which, so that it lights the generator over the picture as Play's list
// does (n-1216-160750). A finger has no hover.
function fakeDom() {
  const makeEl = (tag) => {
    const kids = [], on = new Map(), attrs = new Map();
    const el = {
      tagName: String(tag).toUpperCase(), className: '', hidden: false, style: {}, dataset: {}, parentElement: null, textContent: '', title: '', scrollHeight: 100,
      get children() { return kids; },
      get firstChild() { return kids[0] || null; },
      appendChild(c) { c.parentElement = el; kids.push(c); return c; },
      removeChild(c) { const i = kids.indexOf(c); if (i >= 0) kids.splice(i, 1); c.parentElement = null; return c; },
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'class') el.className = String(v); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      addEventListener(type, fn) { if (!on.has(type)) on.set(type, []); on.get(type).push(fn); },
      removeEventListener() {},
      dispatch(type, props = {}) { const ev = { type, target: el, buttons: 0, pointerType: 'mouse', preventDefault() {}, stopPropagation() {}, ...props }; for (const fn of on.get(type) || []) fn(ev); return ev; },
      contains(o) { for (let c = o; c; c = c.parentElement) if (c === el) return true; return false; },
      closest(sel) { const cls = sel.slice(1); for (let c = el; c; c = c.parentElement) if (String(c.className).split(/\s+/).includes(cls)) return c; return null; },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) { const cls = sel.slice(1), out = []; const walk = (n) => { for (const c of n.children || []) { if (String(c.className).split(/\s+/).includes(cls)) out.push(c); walk(c); } }; walk(el); return out; },
      // (the focus a script gives is told to the card too, as focusin bubbles in a browser)
      focus() { doc.activeElement = el; for (let c = el; c; c = c.parentElement) if (c.dispatch) c.dispatch('focusin', { target: el }); },
      getBoundingClientRect: () => ({ left: 100, top: 40, right: 300, bottom: 200, width: 200, height: 160 }),
    };
    return el;
  };
  const doc = {
    activeElement: null, hidden: false,
    defaultView: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 1280, innerHeight: 860 },
    documentElement: { clientWidth: 1280, clientHeight: 860 },
    getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag), createElementNS: (_ns, tag) => makeEl(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text), parentElement: null }),
    addEventListener() {}, removeEventListener() {},
  };
  doc.body = makeEl('body');
  const pop = makeEl('div');
  pop.className = 'centre-pop';
  pop.ownerDocument = doc;
  pop.hidden = true;
  const key = makeEl('button');
  key.ownerDocument = doc;
  return { doc, pop, key };
}

test('n-1216-160750 / n-1216-161057 / n-1217-115134: Reload\'s list is the generators\' chips, and a mouse, a Pencil or the keyboard on a place tells the page which', () => {
  const dom = fakeDom();
  const g = swapGlobals({
    window: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 1280, innerHeight: 860 },
    Element: Object,
  });
  try {
    const m = makeModel('*642');
    const lit = [], chosen = [];
    const ctl = createCentrePop({ pop: dom.pop, key: dom.key, points: () => specialPointsOf(m), onSelect: (pt) => chosen.push(pt.id), onHover: (pt) => lit.push(pt ? pt.id : null) });
    ctl.open();
    assert.equal(ctl.isOpen(), true);
    const opts = dom.pop.querySelectorAll('.centre-opt');
    assert.deepEqual(opts.map((b) => b.dataset.centreId), ['k0', 'k1', 'k2']);
    const textOf = (n) => (n.children && n.children.length ? n.children.map(textOf).join('') : (n.textContent || ''));
    for (const [i, label, order] of [[0, '∗6', 6], [1, '∗4', 4], [2, '∗2', 2]]) {
      const chip = opts[i].querySelector('.gen-chip'), ico = opts[i].querySelector('.gen-ico'), nm = opts[i].querySelector('.gen-name');
      assert.ok(chip && ico && nm, `${label}: the place is drawn as the chip, a mark and a name`);
      assert.equal(textOf(nm), label);
      const want = placeIcon(specialPointsOf(m)[i]);
      assert.equal(want.shape, 'mark');
      assert.equal(want.order, order, `${label}: the mark of its order`);
      assert.equal(ico.style.color, specialPointsOf(m)[i].color, `${label}: in the feature's colour`);
      assert.equal(nm.children[0].style.color, specialPointsOf(m)[i].color, `${label}: the name in it too`);
    }
    assert.deepEqual(lit, [], 'opening the list lights nothing: the keyboard starts at the first place without a hand on it');
    assert.equal(ctl.state().hovered, null);

    // a mouse, then a Pencil: over a place it is lit, off the list it goes out (the same for both pointers)
    for (const pointerType of ['mouse', 'pen']) {
      lit.length = 0;
      dom.pop.dispatch('pointerover', { target: opts[1], pointerType });
      assert.deepEqual(lit, ['k1'], `${pointerType}: over ∗4`);
      assert.equal(ctl.state().hovered, 'k1');
      dom.pop.dispatch('pointermove', { target: opts[1], pointerType });
      assert.deepEqual(lit, ['k1'], `${pointerType}: moving on the same place tells nothing new`);
      dom.pop.dispatch('pointermove', { target: opts[2], pointerType });
      assert.deepEqual(lit, ['k1', 'k2'], `${pointerType}: on to ∗2`);
      dom.pop.dispatch('pointerleave', { target: dom.pop, pointerType });
      assert.deepEqual(lit, ['k1', 'k2', null], `${pointerType}: off the list`);
    }
    // a finger has no hover: nothing is lit, and its press chooses
    lit.length = 0;
    dom.pop.dispatch('pointerover', { target: opts[0], pointerType: 'touch' });
    dom.pop.dispatch('pointermove', { target: opts[0], pointerType: 'touch' });
    assert.deepEqual(lit, [], 'a finger lights nothing');
    // a button held down is a press, not a hover
    dom.pop.dispatch('pointermove', { target: opts[0], pointerType: 'mouse', buttons: 1 });
    assert.deepEqual(lit, []);
    // the keyboard: the place it is on is lit, and leaving the list puts it out
    dom.pop.dispatch('focusin', { target: opts[2] });
    assert.deepEqual(lit, ['k2'], 'the keyboard on ∗2');
    dom.pop.dispatch('pointerleave', { target: dom.pop, pointerType: 'mouse' });
    assert.deepEqual(lit, ['k2'], 'a mouse leaving the list does not put out the keyboard\'s place');
    dom.pop.dispatch('focusout', { target: opts[2], relatedTarget: dom.doc.body });
    assert.deepEqual(lit, ['k2', null]);

    // choosing a place closes the list, puts the light out and hands the place over
    dom.pop.dispatch('pointerover', { target: opts[0], pointerType: 'mouse' });
    assert.equal(lit.at(-1), 'k0');
    dom.pop.dispatch('click', { target: opts[0] });
    assert.deepEqual(chosen, ['k0']);
    assert.equal(ctl.isOpen(), false);
    assert.equal(lit.at(-1), null, 'the light is put out when the list closes');
    assert.equal(ctl.state().hovered, null);

    // n-1218-093718: the place Reload goes to is lit in the list, and no other; with none kept, none is lit
    {
      let kept = null;
      const d2 = fakeDom(), picked = [];
      const c2 = createCentrePop({ pop: d2.pop, key: d2.key, points: () => specialPointsOf(m), kept: () => kept, onSelect: (pt) => { picked.push(pt.id); kept = kept === pt.id ? null : pt.id; } });
      c2.open();
      const o2 = () => d2.pop.querySelectorAll('.centre-opt');
      assert.deepEqual(o2().map((b) => b.getAttribute('aria-checked')), ['false', 'false', 'false']);
      assert.ok(o2().every((b) => b.getAttribute('role') === 'menuitemradio'));
      assert.equal(c2.state().kept, null);
      d2.pop.dispatch('click', { target: o2()[1] });
      c2.open();
      assert.deepEqual(o2().map((b) => b.getAttribute('aria-checked')), ['false', 'true', 'false'], 'the kept place is lit when the list comes up again');
      assert.equal(c2.state().kept, 'k1');
      d2.pop.dispatch('click', { target: o2()[1] });
      assert.deepEqual(picked, ['k1', 'k1'], 'the lit place is handed over again: the page puts it down');
      c2.open();
      assert.deepEqual(o2().map((b) => b.getAttribute('aria-checked')), ['false', 'false', 'false']);
      c2.close();
    }

    // a surface with no named place: the list does not open (the page then does what a press does)
    const none = fakeDom();
    const empty = createCentrePop({ pop: none.pop, key: none.key, points: () => specialPointsOf(makeModel('ii')), onSelect() {}, onHover() {} });
    empty.open();
    assert.equal(empty.isOpen(), false, 'nothing to list: nothing opens');
  } finally {
    g.restore();
  }
});

test('n-1217-110549: Reload\'s list opens right under its key, after the other cards have gone, whatever the page has up', () => {
  const dom = fakeDom();
  const g = swapGlobals({
    window: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 443, innerHeight: 771 },
    Element: Object,
  });
  try {
    // (the Pixel 10 upright: Reload third from the right in the keys' row; the list 156 px wide and 148 tall)
    dom.doc.defaultView.innerWidth = 443; dom.doc.defaultView.innerHeight = 771;
    dom.doc.documentElement.clientWidth = 443; dom.doc.documentElement.clientHeight = 771;
    dom.key.getBoundingClientRect = () => ({ left: 335, top: 51, right: 381, bottom: 97, width: 46, height: 46 });
    dom.pop.offsetWidth = 156; dom.pop.scrollHeight = 146;
    // (keys all over the window, as Play's card has them when it is up: a card would stand clear of them, under the
    //  picture; the list asks for none of them)
    let asked = 0;
    dom.doc.querySelectorAll = () => { asked++; return []; };
    const order = [];
    const ctl = createCentrePop({
      pop: dom.pop, key: dom.key, points: () => specialPointsOf(makeModel('*642')), onSelect() {},
      onOpen: () => order.push(dom.pop.hidden ? 'others closed before the list is up' : 'others closed with the list up'),
    });
    ctl.open();
    assert.deepEqual(order, ['others closed before the list is up'], 'the other cards go before the list is shown and placed');
    assert.equal(dom.pop.hidden, false);
    assert.equal(dom.pop.style.left, '279px', 'under the key, held inside the right edge of the window');
    assert.equal(dom.pop.style.top, '105px', '8 px under the key\'s foot');
    assert.equal(dom.pop.style.maxHeight, '', 'whole: no height is set on it');
    assert.equal(asked, 0, 'where the page\'s other keys are is not asked: a menu stands at its key and over what is there');
    ctl.close();

    // the phone on its side, and a list too tall for the room under the key: it stands at the key still, and scrolls
    dom.doc.defaultView.innerWidth = 771; dom.doc.defaultView.innerHeight = 443;
    dom.doc.documentElement.clientWidth = 771; dom.doc.documentElement.clientHeight = 443;
    dom.key.getBoundingClientRect = () => ({ left: 663, top: 56, right: 709, bottom: 102, width: 46, height: 46 });
    dom.pop.scrollHeight = 400;
    ctl.open();
    assert.equal(dom.pop.style.left, '607px');
    assert.equal(dom.pop.style.top, '110px');
    assert.equal(dom.pop.style.maxHeight, '325px', 'as tall as the room under the key');
    ctl.close();
    assert.equal(dom.pop.style.maxHeight, '', 'and no height is left on it once shut');
  } finally {
    g.restore();
  }
});

test('n-1216-102217: findSpecialTarget resolves concrete H/E/S points within depth limits', () => {
  for (const sig of ['3333', '*642', '23i', '*23i', 'o33', '2*34', '23f', '2222', '*632', 'o', 'xx', '*532', '332', 'x']) {
    const m = makeModel(sig);
    const sc = scene(m, 8, { cache: false });
    const pts = specialPointsOf(m);
    assert.ok(pts.length > 0, `${sig}: has special points`);
    for (const pt of pts) {
      const target = findSpecialTarget(m, pt, sc);
      assert.ok(target, `${sig} -> ${pt.label}: target found`);
      assert.equal(target.kind, m.kind, `${sig} -> ${pt.label}: geometry matches`);
      if (m.kind === 'H') {
        assert.ok(target.S && target.S.length === 9 && target.S.every(Number.isFinite), `${sig} -> ${pt.label}: finite slide`);
        const probe = makeModel(sig);
        shift(probe, target.S);
        assert.ok(cuspDepth(probe) <= CUSP_DEPTH_MAX + 1e-6, `${sig} -> ${pt.label}: within CUSP_DEPTH_MAX`);
        assert.ok(funnelDepth(probe) <= FUNNEL_DEPTH_MAX + 1e-6, `${sig} -> ${pt.label}: within FUNNEL_DEPTH_MAX`);
      } else if (m.kind === 'S') {
        const norm = Math.hypot(target.p[0], target.p[1], target.p[2]);
        assert.ok(Math.abs(norm - 1) < 1e-6, `${sig} -> ${pt.label}: unit sphere point`);
      } else if (m.kind === 'E') {
        assert.ok(Number.isFinite(target.p[0]) && Number.isFinite(target.p[1]), `${sig} -> ${pt.label}: finite Euclidean point`);
      }
    }
  }
  // Check that shifting by target.S on 3333 places the target cone at ORIGIN
  const m3 = makeModel('3333');
  const q3 = specialPointsOf(m3).find((p) => p.label === 'Q3');
  const tgt = findSpecialTarget(m3, q3, scene(m3, 8, { cache: false }));
  shift(m3, tgt.S);
  const scAfter = scene(m3, 4, { cache: false });
  const nearest = scAfter.cones.filter((c) => c.f === q3.f).sort((a, b) => a.p[2] - b.p[2])[0];
  assert.ok(nearest && dist(ORIGIN, nearest.p) < 1e-5, '3333 Q3 sits at ORIGIN after centering');
});

test('n-1216-093511: print-pair unifies Scrolls + Clocks into one segmented card with divider', () => {
  const css = read('src/page.css');
  assert.match(css, /\.print-pair\s*\{\s*display:\s*flex;\s*align-items:\s*stretch;\s*gap:\s*0;/);
  assert.match(css, /\.print-pair\s*>\s*\[data-print="scrolls"\]:not\(\[hidden\]\)\s*\+\s*\[data-print="clocks"\]\s*\{\s*border-left:\s*1px solid var\(--hairline\);/);
  assert.match(css, /\.print-menu\.tuning\s+\.print-pair\s*\{\s*visibility:\s*hidden;/);
});

test('print-menu direct children do not flex-shrink when Turbulence expands past max-height', () => {
  const css = read('src/page.css');
  const ui = uiSrc();
  assert.match(css, /\.print-menu\s*>\s*\*\s*\{\s*flex-shrink:\s*0;/);
  assert.match(css, /\.print-pair\s*\{[^}]*\bflex:\s*none;/);
  assert.match(ui, /pair\.hidden\s*=\s*\[\.\.\.pair\.querySelectorAll\('\.print-opt'\)\]\.every\(\(b\)\s*=>\s*b\.hidden\)/);
});

test('n-1216-101756: pen-ring avoids layout thrash and installPenHover uses pointerrawupdate + getCoalescedEvents + translate3d', () => {
  const css = read('src/page.css');
  const ui = uiSrc();
  assert.match(css, /\.pen-ring\s*\{[^}]*contain:\s*layout style size;/);
  assert.doesNotMatch(css, /\.pen-ring\[data-act="(?:tap|draw)"\][^}]*\b(?:width|height|margin)\s*:/);
  assert.match(ui, /addEventListener\('pointerrawupdate'/);
  assert.match(ui, /getCoalescedEvents/);
  assert.match(ui, /translate3d\(/);
});

test('n-1216-110419: unfoldview exposes toggle() and both guest views + page-ui-input handle Space', () => {
  const unf = read('src/unfoldview.js');
  const zip = read('src/zipview.js');
  const ui = uiSrc();
  assert.match(unf, /toggle\(\)\s*\{\s*if\s*\(open\)\s*toggle\(\);\s*\}/);
  assert.match(unf, /ev\.code === 'Space'/);
  assert.match(zip, /ev\.code === 'Space'/);
  assert.match(ui, /const guest = unfNow\(\) \|\| zipNow\(\);\s*if \(guest\) return \(\) => guest\.toggle\(\);/);
  assert.match(ui, /guestKinds\.press\(\)/);
});
