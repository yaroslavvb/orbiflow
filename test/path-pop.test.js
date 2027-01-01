import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { createPathPop, paceText } from '../src/path-pop.js';
import { installPathPop } from '../src/page-pops.js';
import { installKeyboard } from '../src/page-keyboard.js';
import { computePlayDirDeg } from '../src/play-meters.js';
import { stepSphere } from '../src/sphere.js';
import { bring, createPlayRig, kindsOf } from './support/play-rig.js';

function makeFakeDom() {
  const listeners = new Map();
  const makeEl = (tag, id = '', cls = '') => {
    const elListeners = new Map();
    const attrs = new Map();
    const children = [];
    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: cls,
      hidden: false,
      disabled: false,
      value: '0',
      textContent: '',
      style: {},
      dataset: {},
      parentElement: null,
      get children() { return children; },
      get firstChild() { return children[0] || null; },
      appendChild(c) { c.parentElement = el; children.push(c); return c; },
      append(...list) { for (const c of list) el.appendChild(c); },
      removeChild(c) { const i = children.indexOf(c); if (i >= 0) { children.splice(i, 1); c.parentElement = null; } return c; },
      addEventListener(type, fn) { if (!elListeners.has(type)) elListeners.set(type, []); elListeners.get(type).push(fn); },
      removeEventListener(type, fn) { const arr = elListeners.get(type); if (arr) { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); } },
      dispatch(type, props = {}) {
        let defPrev = false, stopped = false;
        const ev = {
          type,
          target: el,
          button: 0,
          detail: 1,
          pointerType: 'mouse',
          buttons: 0,
          preventDefault() { defPrev = true; },
          stopPropagation() { stopped = true; },
          get defaultPrevented() { return defPrev; },
          get propagationStopped() { return stopped; },
          ...props,
        };
        for (const fn of elListeners.get(type) || []) fn(ev);
        return ev;
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'class') el.className = String(v);
        if (k.startsWith('data-')) {
          const dk = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          el.dataset[dk] = String(v);
        }
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      contains(other) {
        if (!other) return false;
        let cur = other;
        while (cur) { if (cur === el) return true; cur = cur.parentElement; }
        return false;
      },
      closest(sel) {
        const clsName = sel.startsWith('.') ? sel.slice(1) : null, tags = sel.includes(',') ? sel.split(',').map((x) => x.trim().toUpperCase()) : [];
        let cur = el;
        while (cur) {
          if (tags.includes(cur.tagName)) return cur;
          if (clsName && String(cur.className).split(/\s+/).includes(clsName)) return cur;
          if (!clsName && cur.id && sel === '#' + cur.id) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        const idName = sel.startsWith('#') ? sel.slice(1) : null;
        const walk = (node) => {
          for (const c of node.children) {
            if (idName && c.id === idName) return c;
            const hit = walk(c);
            if (hit) return hit;
          }
          return null;
        };
        return walk(el);
      },
      querySelectorAll(sel) {
        const clsName = sel.startsWith('.') ? sel.slice(1) : null;
        const out = [];
        const walk = (node) => {
          for (const c of node.children) {
            if (clsName && String(c.className).split(/\s+/).includes(clsName)) out.push(c);
            walk(c);
          }
        };
        walk(el);
        return out;
      },
      classList: {
        toggle(name, on) {
          const set = new Set(String(el.className).split(/\s+/).filter(Boolean));
          if (on === undefined ? !set.has(name) : on) set.add(name);
          else set.delete(name);
          el.className = [...set].join(' ');
        },
      },
      focus() {},
      getBoundingClientRect() { return { left: 100, top: 40, right: 400, bottom: 260, width: 300, height: 220 }; },
    };
    return el;
  };

  const doc = {
    hidden: false,
    defaultView: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 1280, innerHeight: 860 },
    documentElement: { clientWidth: 1280, clientHeight: 860 },
    body: makeEl('body'),
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: (tag) => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text), parentElement: null }),
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) { const arr = listeners.get(type); if (arr) { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); } },
    dispatch(type, props = {}) {
      const ev = { type, target: doc.body, preventDefault() {}, stopPropagation() {}, ...props };
      for (const fn of listeners.get(type) || []) fn(ev);
      return ev;
    },
  };

  const pop = makeEl('div', 'path-pop', 'path-pop');
  pop.ownerDocument = doc;
  pop.hidden = true;
  const bar = makeEl('div', '', 'path-bar');
  const helpBtn = makeEl('button', 'path-help', 'btn-icon path-help');
  const closeBtn = makeEl('button', 'path-close', 'btn-icon path-shut');
  bar.append(helpBtn, closeBtn);
  const tipEl = makeEl('p', 'path-tip', 'path-tip');
  tipEl.hidden = true;
  const row = makeEl('label', '', 'path-row');
  const rate = Object.assign(makeEl('input', 'path-rate'), { type: 'range' });
  const rateOut = makeEl('output', 'path-rate-out', 'path-out');
  row.append(rate, rateOut);
  const ticks = makeEl('div', 'path-ticks', 'path-ticks');
  for (const r of ['0.33', '0.5', '1', '4', '8']) {
    const b = makeEl('button', '', 'path-detent');
    b.dataset.rate = r;
    ticks.appendChild(b);
  }
  const dirRow = makeEl('div', 'path-dir-row', 'path-row path-dir');
  const dial = makeEl('svg', 'path-dial', 'path-dial');
  const waysBox = makeEl('div', 'path-ways', 'path-ways');
  dirRow.append(dial, waysBox);
  pop.append(bar, tipEl, row, ticks, dirRow);

  const key = makeEl('button', 'go2');
  key.ownerDocument = doc;

  return { doc, pop, key, rate, rateOut, ticks, dirRow, dial, waysBox, helpBtn, closeBtn, tipEl, makeEl };
}

test('n-1216-095037 / n-1216-095216 / n-1216-095237 / n-1216-102112 / n-1216-103428 / n-1216-110550: createPathPop smooth rAF reuse, persistent open, dismiss button, tooltip, 0.5x detent, and way hover/focus', () => {
  const dom = makeFakeDom();
  const rafQueue = new Map();
  let nextRaf = 1, cancelled = [];
  const g = swapGlobals({
    document: dom.doc,
    window: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 1280, innerHeight: 860 },
    Element: Object,
    requestAnimationFrame: (fn) => { const id = nextRaf++; rafQueue.set(id, fn); return id; },
    cancelAnimationFrame: (id) => { cancelled.push(id); rafQueue.delete(id); },
  });

  try {
    let path = { rate: 1, dir: 'orbit.2' };
    let angle = 12.5, orbitDeg = -10;
    const hoverLog = [], chosenWays = [];
    const popCtrl = createPathPop({
      pop: dom.pop,
      key: dom.key,
      onWayChosen: (dir) => chosenWays.push(dir),
      getPath: () => path,
      setPath: (p) => { path = { ...path, ...p }; },
      can: () => ({ rate: true, reverse: true, dir: true }),
      ticks: () => [Math.round(angle), (Math.round(angle) + 180) % 360],
      // (the list as play-controller.js gives it since Thu 17 Dec 2026: no key "Auto", and each way with the name of
      //  its generator, gen-names.js: a side of ∗642 between two corners, and the turn about the third)
      ways: () => [
        {
          id: 'mirror.0', label: '∗6–∗4', title: 'Slide along the mirror ∗6–∗4', kind: 'line',
          name: { kind: 'mirror', label: '∗6–∗4', parts: [{ text: '∗6', color: '#e6194b' }, { text: '–', color: null }, { text: '∗4', color: '#3cb44b' }], icon: { shape: 'mirror', colors: ['#e6194b', '#3cb44b'] }, ends: ['k0', 'k1'] },
        },
        {
          id: 'orbit.2', label: '∗2', title: 'Rotation about the 2-fold point ∗2', kind: 'orbit',
          name: { kind: 'turn', label: '∗2', parts: [{ text: '∗2', color: '#4363d8' }], icon: { shape: 'mark', order: 2, colors: ['#4363d8'] }, ends: ['k2'] },
        },
      ],
      dialState: () => ({
        ticks: [Math.round(angle), (Math.round(angle) + 180) % 360],
        lineTicks: [Math.round(angle), (Math.round(angle) + 180) % 360],
        tickPoints: [
          { deg: Math.round(angle), angle, line: true },
          { deg: (Math.round(angle) + 180) % 360, angle: (angle + 180) % 360, line: true },
        ],
        ownDir: 0,
        activeDir: null,
        orbitDeg,
      }),
      ownDir: () => 0,
      onWayHover: (id) => hoverLog.push(id),
    });

    popCtrl.open();
    assert.equal(popCtrl.isOpen(), true);
    const ticksGroup = dom.dial.children.find((c) => c.className === 'path-ticks-group');
    const orbitEl = dom.dial.children.find((c) => String(c.className).includes('path-orbit'));
    assert.ok(ticksGroup && orbitEl, 'dial created pooled ticksGroup and orbitArrow');
    const firstCircleRef = ticksGroup.children[0];
    const cx0 = firstCircleRef.getAttribute('cx');

    // Advance two rAF frames smoothly: SVG elements are reused (same object ref), attributes update continuously
    angle = 13.1; orbitDeg = -22.5;
    const [id1, fn1] = [...rafQueue.entries()][0];
    rafQueue.delete(id1);
    fn1(16.67);
    assert.equal(ticksGroup.children[0], firstCircleRef, 'SVG tick circle reused without rebuilding DOM');
    assert.notEqual(firstCircleRef.getAttribute('cx'), cx0, 'tick position updated smoothly in rAF');
    assert.equal(orbitEl.getAttribute('transform'), 'rotate(-22.50)', 'orbit arrow rotates smoothly in real time');

    // Outside pointerdown does NOT close #path-pop
    dom.doc.dispatch('pointerdown', { target: dom.doc.body });
    assert.equal(popCtrl.isOpen(), true, 'outside pointerdown leaves #path-pop open');

    // Clicking ×⅓ and ×½ detents sets rate to 0.33 / 0.5 and snaps slider cleanly (n-1216-135102)
    const thirdBtn = dom.ticks.children[0];
    const halfBtn = dom.ticks.children[1];
    dom.ticks.dispatch('click', { target: thirdBtn });
    assert.equal(path.rate, 0.33);
    assert.ok(Math.abs(Number(dom.rate.value) - Math.log2(1 / 3) / 2) < 1e-9);
    assert.equal(dom.rateOut.textContent, '⅓');
    dom.ticks.dispatch('click', { target: halfBtn });
    assert.equal(path.rate, 0.5);
    assert.equal(dom.rate.value, '-0.5');
    assert.equal(dom.rateOut.textContent, '½');

    // Hovering and keyboard focusing a way button emits onWayHover and clears on leave/blur
    const mirrorBtn = dom.waysBox.children[0], orbitBtn = dom.waysBox.children[1];
    dom.waysBox.dispatch('pointerover', { target: mirrorBtn, pointerType: 'mouse', buttons: 0 });
    assert.equal(hoverLog.at(-1), 'mirror.0');
    dom.waysBox.dispatch('pointerleave', { target: dom.waysBox, pointerType: 'mouse' });
    assert.equal(hoverLog.at(-1), null);
    // The Pencil's hover lights a way as the mouse's does (n-1216-161057), and a finger's touch lights none
    dom.waysBox.dispatch('pointermove', { target: orbitBtn, pointerType: 'pen', buttons: 0 });
    assert.equal(hoverLog.at(-1), 'orbit.2', 'a pen over a way lights it');
    dom.waysBox.dispatch('pointerleave', { target: dom.waysBox, pointerType: 'pen' });
    assert.equal(hoverLog.at(-1), null);
    const before = hoverLog.length;
    dom.waysBox.dispatch('pointerover', { target: orbitBtn, pointerType: 'touch', buttons: 0 });
    assert.equal(hoverLog.length, before, 'a finger has no hover: nothing is lit and nothing is put out');
    dom.waysBox.dispatch('focusin', { target: mirrorBtn });
    assert.equal(hoverLog.at(-1), 'mirror.0');
    dom.waysBox.dispatch('focusout', { target: mirrorBtn, relatedTarget: dom.doc.body });
    assert.equal(hoverLog.at(-1), null);

    // n-1217-115320: no key "Auto" (a way with no id); n-p-1921d119-1217-1148: each way is its generator's chip,
    // the mark and the Fenchel–Nielsen name with each part in its feature's colour, and is read aloud by its title
    assert.equal(dom.waysBox.children.length, 2, 'two ways, two keys: none for "Auto"');
    assert.ok(dom.waysBox.children.every((b) => b.dataset.way !== ''), 'no key puts the path down by a name of its own');
    const textOf = (n) => (n.children && n.children.length ? n.children.map(textOf).join('') : (n.textContent || ''));
    const chipOf = (b) => b.children.find((c) => String(c.className).split(/\s+/).includes('gen-chip'));
    for (const [b, label, title, colours] of [[mirrorBtn, '∗6–∗4', 'Slide along the mirror ∗6–∗4', ['#e6194b', null, '#3cb44b']], [orbitBtn, '∗2', 'Rotation about the 2-fold point ∗2', ['#4363d8']]]) {
      const chip = chipOf(b);
      assert.ok(chip, `${label}: the key holds the chip`);
      const ico = chip.children.find((c) => c.className === 'gen-ico'), nm = chip.children.find((c) => c.className === 'gen-name');
      assert.ok(ico && nm, `${label}: a mark and a name`);
      assert.equal(textOf(nm), label, `${label}: the name is the generator's`);
      assert.deepEqual(nm.children.map((c) => (c.style && c.style.color) || null), colours, `${label}: each part in its feature's colour`);
      assert.equal(b.getAttribute('aria-label'), title);
      assert.equal(b.title, title);
    }
    // The key of the way that is on puts it down (the page's own path again); another way's key takes that way
    assert.equal(path.dir, 'orbit.2');
    assert.equal(orbitBtn.getAttribute('aria-pressed'), 'true');
    dom.waysBox.dispatch('click', { target: orbitBtn });
    assert.equal(path.dir, null, 'pressing the way that is on puts it down');
    assert.deepEqual(chosenWays, [], 'n-1218-092432: a path put down is not a path chosen: the page is not asked to centre');
    assert.ok(dom.waysBox.children.every((b) => b.getAttribute('aria-pressed') === 'false'), 'with the page\'s own path no key is pressed');
    dom.waysBox.dispatch('click', { target: mirrorBtn });
    assert.equal(path.dir, 'mirror.0');
    assert.equal(mirrorBtn.getAttribute('aria-pressed'), 'true');
    dom.waysBox.dispatch('click', { target: orbitBtn });
    assert.equal(path.dir, 'orbit.2', 'a press on another way takes that way, and does not put the path down');
    assert.equal(orbitBtn.getAttribute('aria-pressed'), 'true');
    assert.equal(mirrorBtn.getAttribute('aria-pressed'), 'false');
    // n-1218-092432: each path chosen by its key is told to the page, after it is set, so that the page centres on it
    assert.deepEqual(chosenWays, ['mirror.0', 'orbit.2']);
    // n-1218-092309: the pace is written with no × mark, on the keys' side of the card as in its number
    assert.equal(paceText(1), '1'); assert.equal(paceText(4), '4'); assert.equal(paceText(8), '8'); assert.equal(paceText(16), '16');
    assert.equal(paceText(0.33), '⅓'); assert.equal(paceText(0.5), '½'); assert.equal(paceText(0.25), '¼'); assert.equal(paceText(2.83), '2.83');

    // Tooltip toggles on help hover/click
    assert.equal(dom.tipEl.hidden, true);
    dom.helpBtn.dispatch('pointerenter', { pointerType: 'mouse' });
    assert.equal(dom.tipEl.hidden, false);
    dom.helpBtn.dispatch('pointerleave', { pointerType: 'mouse' });
    assert.equal(dom.tipEl.hidden, true);

    // Close via dismiss button cancels active rAF and clears hover
    dom.waysBox.dispatch('pointerover', { target: mirrorBtn, pointerType: 'mouse', buttons: 0 });
    assert.equal(hoverLog.at(-1), 'mirror.0');
    dom.closeBtn.dispatch('click', { detail: 1 });
    assert.equal(popCtrl.isOpen(), false);
    assert.ok(cancelled.length >= 1, 'rAF cancelled on close');
    assert.equal(hoverLog.at(-1), null, 'hover cleared on close');

    // Pressing #go2 while #path-pop is open closes #path-pop via installPathPop
    let toggled = 0, playing = false;
    const { pathPop } = installPathPop({
      $: (id) => (id === 'go2' ? dom.key : id === 'path-pop' ? dom.pop : null),
      still: false,
      playCtrl: {
        getPath: () => path,
        setPath: (p) => { path = { ...path, ...p }; },
        pathCan: () => ({ rate: true, reverse: true, dir: true }),
        pathTicks: () => [0, 90, 180, 270],
        ways: () => [],
        ownDir: () => 0,
        isOn: () => playing,
        getPlay: () => (playing ? { kind: 'go' } : null),
        toggleByHand: () => { toggled++; playing = !playing; },
      },
      fullAddress: () => 'k=442',
      framed: false,
      FULL: '',
    });
    pathPop.open();
    assert.equal(pathPop.isOpen(), true);
    dom.key.dispatch('click');
    assert.equal(toggled, 1);
    assert.equal(pathPop.isOpen(), false, 'clicking #go2 while open closes #path-pop');
  } finally {
    g.restore();
  }
});

// His note of Wed 23 Dec 2026, 10:54 (n-1223-105453, and n-1219-121612 before it): "when I select a trajectory … it should
// start playing right away". His phone's record of that minute: ∗6 was chosen, Play went on, and half a second later
// Play's key, pressed out of the old habit of choosing and then pressing Play, stopped it. The class is every way to choose
// a path in the card, with Play off and on, and what is pressed next.
/** The card and Play's key as the page has them (page-pops.js), over a Play that knows only whether it is on and by which path. `log`: what the page was asked to do. */
function cardOverPlay({ dir = null, on = false } = {}) {
  const dom = makeFakeDom(), heard = new Map(), log = [];
  const win = { addEventListener(type, fn) { if (!heard.has(type)) heard.set(type, []); heard.get(type).push(fn); }, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 443, innerHeight: 771 };
  const g = swapGlobals({ document: dom.doc, window: win, Element: Object, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  let path = { rate: 1, dir };
  const way = (id, label) => ({ id, label, title: label, kind: 'orbit', name: { label, parts: [{ text: label, color: null }], icon: { shape: 'mark', order: 6, colors: [] }, ends: [] } });
  const playCtrl = {
    getPath: () => path, setPath: (p) => { path = { ...path, ...p }; },
    pathCan: () => ({ rate: true, reverse: true, dir: true }), pathTicks: () => [0, 90, 180, 270], pathWays: () => [way('orbit.6', '∗6'), way('orbit.4', '∗4')], ownDir: () => 0,
    isOn: () => on, getPlay: () => (on ? { kind: 'go' } : null),
    toggleByHand: () => { on = !on; log.push(on ? 'on' : 'off'); },
    pausePattern: () => { if (on) playCtrl.toggleByHand(); else log.push('the print held'); },
  };
  const $ = (id) => (id === 'go2' ? dom.key : id === 'path-pop' ? dom.pop : null);
  const paths = installPathPop({
    $, still: false, playCtrl, fullAddress: () => 'k=*642', framed: false, FULL: '',
    // (page-places.js, wayChosen)
    onWayChosen: (d) => { log.push('centre ' + d); if (!on) playCtrl.toggleByHand(); },
    onWayRight: (id) => log.push('centre ' + id),
  });
  const none = () => false;
  installKeyboard({
    page: { hand: {}, layout: { decomposing: false, mainTab: 'pattern' } }, ask: {}, dom: { $ },
    parts: { paths, play: playCtrl, catalog: { famous: { isOpen: none } }, timeColor: { tcDialog: { isOpen: none } }, guests: { zipNow: () => null, unfNow: () => null }, layout: { both: () => true, shown2: () => true, shown3: none }, printMenu: { isPrintMenuOpen: none }, views: { isNoteOpen: none }, chrome: { isFull: none }, about: { infoUp: none } },
  }, () => {});
  const chip = (id) => dom.waysBox.children.find((b) => b.dataset.way === id);
  /** A press on a thing of the card or off it, as the document hears it first, and the keyboard goes with it: to the chip, as in Chrome on a Mac, or to none, as in Safari. */
  const press = (el, { type = 'click', focus = true, ...props } = {}) => {
    dom.doc.dispatch('pointerdown', { target: el });
    dom.waysBox.dispatch('pointerdown', { target: el });
    dom.doc.activeElement = focus ? el : dom.doc.body;
    return (dom.waysBox.contains(el) ? dom.waysBox : el).dispatch(type, { target: el, ...props });
  };
  const key = (k, code = k) => {
    let kept = false;
    const ev = { key: k, code, repeat: false, defaultPrevented: false, preventDefault() { kept = true; }, stopPropagation() {} };
    dom.doc.dispatch('keydown', ev);
    for (const fn of heard.get('keydown') || []) fn(ev);
    return kept;
  };
  const now = () => [path.dir ?? 'none', on ? 'on' : 'off', paths.pathPop.isOpen() ? 'up' : 'away'].join(' ');
  return { dom, log, chip, press, key, now, pathPop: paths.pathPop, set: (p) => { path = { ...path, ...p }; }, end: () => g.restore() };
}

test('n-1223-105453: a path chosen in Play\'s card goes at once, and the press on Play\'s key after it puts the card away and lets it go on', () => {
  const c = cardOverPlay();
  try {
    c.pathPop.open();
    c.press(c.chip('orbit.6'));
    assert.equal(c.now(), 'orbit.6 on up', 'the first path chosen: Play goes, and the card stays (his note of Wed 16 Dec 2026, 09:52)');
    c.press(c.dom.key);
    assert.equal(c.now(), 'orbit.6 on away', 'Play\'s key, pressed out of habit: the card goes, and Play goes on');
    c.press(c.dom.key);
    assert.equal(c.now(), 'orbit.6 off away', 'and the next press stops it');
    assert.deepEqual(c.log, ['centre orbit.6', 'on', 'off']);
  } finally { c.end(); }
});

test('n-1223-105453: the path that is lit is chosen by its key while Play is off, and put down while it goes', () => {
  const c = cardOverPlay({ dir: 'orbit.6' });
  try {
    c.pathPop.open();
    c.press(c.chip('orbit.6'));
    assert.equal(c.now(), 'orbit.6 on up', 'with Play off the lit path starts');
    assert.deepEqual(c.log, ['centre orbit.6', 'on'], 'and is brought to the middle');
    c.press(c.chip('orbit.4'));
    assert.equal(c.now(), 'orbit.4 on up', 'another one is taken while Play goes');
    c.press(c.chip('orbit.4'));
    assert.equal(c.now(), 'none on up', 'and its own key then puts it down: Play goes its own way');
    assert.deepEqual(c.log, ['centre orbit.6', 'on', 'centre orbit.4'], 'a path put down is not a path chosen: nothing is centred, and Play is not touched');
  } finally { c.end(); }
});

test('n-1223-105453: with nothing chosen in the card Play\'s key starts Play and stops it, as before, and a new card knows nothing of the last one\'s choice', () => {
  const c = cardOverPlay();
  try {
    c.pathPop.open(); c.press(c.dom.key);
    assert.equal(c.now(), 'none on away');
    c.pathPop.open(); c.press(c.dom.key);
    assert.equal(c.now(), 'none off away');
    c.pathPop.open(); c.press(c.chip('orbit.6')); c.press(c.dom.closeBtn);
    assert.equal(c.now(), 'orbit.6 on away');
    c.pathPop.open(); c.press(c.dom.key);
    assert.equal(c.now(), 'orbit.6 off away', 'the card opened again, and nothing chosen in it');
  } finally { c.end(); }
});

test('n-1223-105453: the dial aims Play and starts it, by a press and by an arrow key', () => {
  const c = cardOverPlay();
  try {
    c.pathPop.open();
    // (the stand-in's dial is 300 by 220 at 100, 40: its middle is at 250, 150)
    c.press(c.dom.dial, { type: 'pointerdown', clientX: 250, clientY: 60 });
    assert.equal(c.now(), '90 on up');
    c.dom.dial.dispatch('pointermove', { clientX: 150, clientY: 150 });
    assert.equal(c.now(), '180 on up', 'a hand that goes round it turns Play, and does not stop it');
    c.dom.dial.dispatch('pointerup');
    c.press(c.dom.key);
    assert.equal(c.now(), '180 on away', 'a way aimed at is a path chosen');
    c.press(c.dom.key);
    c.pathPop.open();
    c.dom.dial.dispatch('keydown', { key: 'ArrowRight' });
    assert.equal(c.now(), '270 on up');
    assert.deepEqual(c.log, ['on', 'off', 'on']);
  } finally { c.end(); }
});

test('n-1219-125855 and n-1223-105453: a mouse\'s right press on a path centres it and starts nothing; a finger\'s slow tap, which Android makes one of, is a tap, once', () => {
  for (const pointerType of ['touch', 'pen']) {
    const c = cardOverPlay();
    try {
      c.pathPop.open();
      const menu = c.press(c.chip('orbit.6'), { type: 'contextmenu', pointerType: 'mouse', button: 2 });
      assert.ok(menu.defaultPrevented, 'no menu of the browser\'s');
      assert.equal(c.now(), 'none off up');
      assert.deepEqual(c.log, ['centre orbit.6']);
      c.press(c.chip('orbit.4'), { type: 'contextmenu', pointerType });
      assert.equal(c.now(), 'orbit.4 on up', `${pointerType}: held, it is chosen and goes`);
      c.dom.waysBox.dispatch('click', { target: c.chip('orbit.4') });
      assert.equal(c.now(), 'orbit.4 on up', `${pointerType}: the click that may follow the same press is not a second tap`);
      c.press(c.chip('orbit.4'));
      assert.equal(c.now(), 'none on up', `${pointerType}: the next tap is`);
      // (where no click followed, the keyboard's Enter, which comes as a click, is heard)
      c.press(c.chip('orbit.6'), { type: 'contextmenu', pointerType });
      c.dom.waysBox.dispatch('keydown', { target: c.chip('orbit.4'), key: 'Enter' });
      c.dom.waysBox.dispatch('click', { target: c.chip('orbit.4'), detail: 0 });
      assert.equal(c.now(), 'orbit.4 on up');
    } finally { c.end(); }
  }
});

test('n-1223-105453: Space after a click on a path is Play\'s key, as it is with the card just opened, and is the path\'s own where the Tab key went to it', () => {
  for (const focus of [true, false]) {
    const c = cardOverPlay(), where = focus ? 'Chrome, the keyboard on the chip' : 'Safari, the keyboard on none';
    try {
      c.pathPop.open();
      c.press(c.chip('orbit.6'), { focus });
      assert.ok(c.key(' ', 'Space'), `${where}: Space does not press the chip again`);
      assert.equal(c.now(), 'orbit.6 on away', `${where}: the card goes, the path stays and Play goes on`);
      c.dom.doc.activeElement = c.dom.doc.body;
      c.key(' ', 'Space');
      assert.equal(c.now(), 'orbit.6 off away', `${where}: the next Space stops Play`);
      // (the Tab key takes the keyboard to a chip: Space and Enter are the browser's there, a click; with the card just
      //  opened, and after a press on it)
      for (const pressed of [false, true]) {
        c.pathPop.open();
        if (pressed) c.press(c.dom.rate, { focus });
        c.key('Tab');
        c.dom.doc.activeElement = c.chip('orbit.4');
        assert.ok(!c.key(' ', 'Space') && !c.key('Enter'), `${where}: a chip that the Tab key went to keeps both`);
        assert.equal(c.now(), 'orbit.6 off up');
      }
      // (the card up, the hand on the picture: Space is as it is with the card away. It pauses, and starts nothing)
      c.press(c.dom.doc.body);
      c.key(' ', 'Space');
      assert.equal(c.now(), 'orbit.6 off up');
      assert.equal(c.log.at(-1), 'the print held');
      // (after a press on the pace, whose slider is a field that is typed in to the page: the same, and with Play on its key)
      c.press(c.dom.rate, { focus });
      assert.ok(c.key(' ', 'Space'));
      assert.equal(c.now(), 'orbit.6 off up', `${where}: Space starts nothing`);
      c.press(c.dom.key); c.pathPop.open(); c.press(c.dom.rate, { focus });
      assert.ok(c.key(' ', 'Space'));
      assert.equal(c.now(), 'orbit.6 off away', `${where}: with nothing chosen in the card, Space stops Play and the card goes`);
      // (the card just opened puts the keyboard on the pace by itself: Play's key too, and with Play off nothing starts)
      c.press(c.dom.key); c.pathPop.open(); c.dom.doc.activeElement = c.dom.rate;
      assert.ok(c.key(' ', 'Space'));
      assert.equal(c.now(), 'orbit.6 off away', `${where}: Space stops Play right after the card has opened`);
      c.pathPop.open(); c.dom.doc.activeElement = c.dom.rate;
      assert.ok(c.key(' ', 'Space'));
      assert.equal(c.now(), 'orbit.6 off up', `${where}: and starts nothing there`);
    } finally { c.end(); }
  }
});

// QUEUE.md, item 72, after his note of Sun 27 Dec 2026, 20:27: "I select the dot to go to the next six center". Which dots a ball has, and where Play goes by them: test/play-ball.test.js. Here the hand on them, and what the card shows of it, over the page's own Play.
test('the dial of a ball under a mouse, a finger and a pencil, a drag round it and the arrow keys: each takes the dot that is nearest, that one is lit at its own angle, the arrow points at it, and Play goes; pressed again it leads back a ball that a hand has moved', () => {
  const TURN = 360, off = (a, b) => Math.abs(((((a - b) % TURN) + 540) % TURN) - 180), angleOf = (x, y) => (Math.atan2(-y, x) * 180) / Math.PI;
  for (const pointerType of ['mouse', 'touch', 'pen']) for (const sig of ['*532', '432', '223', '*']) {
    const dom = makeFakeDom(), g = swapGlobals({ document: dom.doc, window: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 443, innerHeight: 771 }, Element: Object, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
    try {
      const rig = createPlayRig(sig), { m, ctrl } = rig, kinds = kindsOf(m); if (kinds.length) bring(m, kinds.at(-1).p);
      const { pathPop } = installPathPop({ $: (id) => (id === 'go2' ? dom.key : id === 'path-pop' ? dom.pop : null), still: false, playCtrl: ctrl, fullAddress: () => `k=${sig}`, framed: false, FULL: '' });
      pathPop.open();
      const shown = () => { pathPop.sync(); return dom.dial.children.find((c) => c.className === 'path-ticks-group').children.filter((c) => c.style.display !== 'none').map((c) => ({ at: angleOf(+c.getAttribute('cx'), +c.getAttribute('cy')), deg: +c.getAttribute('data-deg'), is: c.className.split(' ').slice(1) })); };
      const arrow = () => { const [x, y] = dom.dial.children.find((c) => c.className === 'path-arrow').getAttribute('d').match(/L (\S+) (\S+)/).slice(1).map(Number); return angleOf(x, y); };
      // (the dial's middle is at 250, 150 of this page)
      const hand = (type, deg) => dom.dial.dispatch(type, { pointerId: 1, pointerType, clientX: 250 + 30 * Math.cos((deg * Math.PI) / 180), clientY: 150 - 30 * Math.sin((deg * Math.PI) / 180) });
      const isOn = (dot, what) => {
        const { dir } = ctrl.getPath(), lit = shown().filter(({ is }) => is.includes('on'));
        // (by a point of the compass the middle may stand on a way of another kind of center, a degree beside it: 432 with a two in the middle, at 45)
        assert.ok(lit.length === 1 && off(lit[0].at, dot.at) < (dot.is.includes('line') ? 0.2 : 1.5) && off(arrow(), lit[0].at) < 0.2, `${sig}, ${what}: ${JSON.stringify(lit)} is lit and the arrow at ${arrow()}, for ${JSON.stringify(dot)}`);
        assert.equal(dir, dot.deg, `${sig}, ${what}`);
        assert.ok(ctrl.isOn(), `${sig}, ${what}: Play goes`);
      };
      const large = shown().filter(({ is }) => is.includes('line'));
      assert.equal(large.length, { '*532': 4, 432: 6, 223: 2, '*': 0 }[sig], `${sig}: ${JSON.stringify(shown())}`);
      const first = shown();
      for (const dot of first) { hand('pointerdown', dot.at + 3); hand('pointerup', dot.at + 3); isOn(dot, `a press beside the dot at ${dot.deg}`); }
      hand('pointerdown', first[0].at); for (const dot of first) { hand('pointermove', dot.at - 2); isOn(dot, `a drag over the dot at ${dot.deg}`); }
      hand('pointerup', 0);
      hand('pointerdown', first[0].at); hand('pointerup', first[0].at);
      for (const [key, way] of [['ArrowRight', 1], ['ArrowUp', 1], ['ArrowLeft', -1], ['ArrowDown', -1], ['ArrowLeft', -1]]) {
        const dots = shown(), at = dots.findIndex(({ is }) => is.includes('on'));
        dom.dial.dispatch('keydown', { key }); isOn(dots[(at + way + dots.length) % dots.length], key);
      }
      // (as Play goes and a hand turns the ball, the dot that is lit stands where the ball goes, and is no dead press)
      hand('pointerdown', first.at(-1).at); hand('pointerup', 0); rig.run(100);
      for (let i = 0; i < 20; i++) { stepSphere(m.st, 0.02, 0.013, 0); rig.run(1); }
      const beside = ctrl.getPlay().axis[2], lit = shown().find(({ is }) => is.includes('on')); assert.ok(Math.abs(beside) > 0.01, `${sig}: ${beside}`);
      hand('pointerdown', lit.at); hand('pointerup', lit.at); rig.run(200);
      assert.ok(Math.abs(ctrl.getPlay().axis[2]) < 1e-9 && !ctrl.getPlay().over, `${sig}: ${ctrl.getPlay().axis}`);
    } finally { g.restore(); }
  }
});

// QUEUE.md, item 72: what the list lights is where Play goes. Which way of the surface that is, under every hand: test/play-hand-way.test.js. Here what the card shows of it, over the page's own Play.
/** The card over a surface: the lines of its list and the dots of its dial that are lit, and a press on a line. */
function cardOver(sig, opts) {
  const dom = makeFakeDom(), g = swapGlobals({ document: dom.doc, window: { addEventListener() {}, removeEventListener() {}, getComputedStyle: () => ({ getPropertyValue: () => '0' }), innerWidth: 443, innerHeight: 771 }, Element: Object, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
  const rig = createPlayRig(sig, opts), { ctrl } = rig, { pathPop } = installPathPop({ $: (id) => (id === 'go2' ? dom.key : id === 'path-pop' ? dom.pop : null), still: false, playCtrl: ctrl, fullAddress: () => `k=${sig}`, framed: false, FULL: '', onWayChosen: () => { if (!ctrl.isOn()) ctrl.toggleByHand(); } });
  const line = (id) => dom.waysBox.children.find((b) => b.dataset.way === id), put = (el) => { const all = (e) => [e, ...(e.children ?? []).flatMap(all)]; return all(el).find((e) => e.getAttribute?.('d'))?.getAttribute('transform') ?? ''; };
  pathPop.open();
  return {
    rig, ctrl, key: (key) => { dom.dial.dispatch('keydown', { key }); pathPop.sync(); }, press: (id) => { dom.waysBox.dispatch('click', { target: line(id) }); pathPop.sync(); }, arrow: (id) => put(line(id)), title: (id) => line(id).title, end: () => g.restore(),
    lit: () => { pathPop.sync(); return dom.waysBox.children.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.way); },
    /** Where the straight arrow points, in degrees; null: there is none. */
    pointsAt: () => { pathPop.sync(); const el = dom.dial.children.find((x) => x.className.startsWith('path-arrow') && !x.className.includes('orbit')); if (!el || el.style.display === 'none') return null; const [x, y] = el.getAttribute('d').match(/L (\S+) (\S+)/).slice(1).map(Number); return (Math.atan2(-y, x) * 180) / Math.PI; },
    /** The bent arrow: does it go as a clock does, and how far is it turned, in degrees as a clock goes; null: there is none. */
    bent: () => { pathPop.sync(); const el = dom.dial.children.find((x) => x.className.includes('path-orbit')); return !el || el.style.display === 'none' ? null : { isClock: !/A 22 22 0 1 0/.test(el.getAttribute('d')), turned: +(el.getAttribute('transform')?.match(/-?[\d.]+/)?.[0] ?? 0) }; },
    dots: () => { pathPop.sync(); return dom.dial.children.find((c) => c.className === 'path-ticks-group').children.filter((c) => c.style.display !== 'none' && c.className.split(' ').includes('on')).map((c) => (Math.atan2(-c.getAttribute('cy'), +c.getAttribute('cx')) * 180) / Math.PI); },
  };
}

test('a way of the list is lit as long as Play goes along it: a swipe off it puts its line out and lights the dot where Play goes since, and a press on the line takes Play back', () => {
  for (const [sig, id, back] of [['*642', 'orbit.6', (q) => q.orbit], ['3333', 'orbit.3.0', (q) => q.orbit], ['oo', 'handle.0', (q) => q.F && !q.orbit], ['532', 'orbit.5', (q) => q.axis], ['*532', 'mirror.0', (q) => q.axis]]) {
    const c = cardOver(sig);
    try {
      c.press(id); c.rig.run(70); assert.deepEqual([c.lit(), c.dots()], [[id], []], `${sig}, ${id}, as it is chosen`);
      c.rig.drag({ far: 0.1, way: 1 }); c.rig.run(120); assert.deepEqual([c.lit(), c.dots()], [[id], []], `${sig}, ${id}, after a slow drag`);
      c.rig.flick([-0.6, 0.8]); c.rig.run(120); const at = computePlayDirDeg({ ...c.ctrl.getPlay(), kind: 'go' }, c.rig.m.kind), dots = c.dots();
      assert.ok(!c.lit().length && dots.length === 1 && Math.abs(((dots[0] - at + 540) % 360) - 180) < 0.8, `${sig}, ${id}, after a swipe: ${c.lit()} is lit and the dot at ${dots}, and Play goes at ${at}`);
      c.press(id); c.rig.run(200); assert.deepEqual([c.lit(), c.dots()], [[id], []], `${sig}, ${id}, pressed again`); assert.ok(back(c.ctrl.getPlay()) && c.ctrl.isOn(), `${sig}, ${id}: and Play goes along it`);
    } finally { c.end(); }
  }
});

test('with no way chosen the dial\'s arrow points where Play goes: on the page\'s own way, after a swipe off it and after a turn of the picture, and at rest where it will go', () => {
  // (until Thu 31 Dec 2026 it showed the page's own way whatever a hand had done)
  for (const [sig, chart] of [['*642'], ['3333', 'klein'], ['oo'], ['532'], ['*532'], ['442', 'plane'], ['o', 'plane'], ['ii', 'plane'], ['*642', 'uhp']]) for (const rate of [1, -1]) {
    const c = cardOver(sig, { chart }), what = (then) => `${sig} ${chart ?? ''} at ${rate}, ${then}`;
    const is = (then) => { const { m, ctrl } = c.rig, at = computePlayDirDeg({ ...ctrl.getPlay() ?? went, kind: 'go' }, m.kind), arrow = c.pointsAt(); assert.ok(arrow !== null && Math.abs(((arrow - at + 540) % 360) - 180) < 0.8, `${what(then)}: Play goes at ${at}, and the arrow points at ${arrow}`); assert.deepEqual([c.lit(), c.dots()], [[], []], what(then)); };
    let went = null;
    try {
      if (rate !== 1) c.ctrl.setPath({ rate, dir: null }); c.ctrl.goOn(true); c.rig.run(60); is('as it sets out'); c.rig.flick([-0.6, 0.8]); c.rig.run(150); is('after a swipe');
      went = c.ctrl.getPlay(); c.ctrl.stopPlay(); is('stopped'); c.ctrl.goOn(true); c.rig.run(20); if (sig !== 'ii') c.rig.drag({ turn: 0.8 }); c.rig.run(120); is('after a turn');
      // (and an arrow key takes the next dot from there: against the clock, and no farther than two dots lie apart)
      const from = c.pointsAt(), dots = c.ctrl.pathTicks(), most = Math.max(...dots.map((deg, i) => (dots[(i + 1) % dots.length] - deg + 360) % 360)); c.key('ArrowRight'); const to = c.ctrl.getPath().dir + (rate < 0 ? 180 : 0), by = (to - from + 720) % 360;
      assert.ok(by > 0 && by < 1.6 * most, `${what('an arrow key')}: from ${from} to ${to}, of ${dots}`);
    } finally { c.end(); }
  }
});

test('by a link with a pace below nought Play goes the other way, and the list lights that one: Left where the strip goes to the left, and a press on Right takes it to the right', () => {
  const goesRight = ({ m, ctrl }) => { const q = ctrl.getPlay(); return m.st.frieze ? q.t[0] > 0 : q.sense < 0; };
  for (const [sig, chart] of [['ii', 'plane'], ['2*i', 'plane'], ['*ii', 'ring'], ['6.', 'plane'], ['*7.', 'plane']]) for (const rate of [-1, 1]) {
    const c = cardOver(sig, { chart }), what = `${sig} ${chart} at ${rate}`;
    try {
      c.ctrl.setPath({ rate, dir: 'cw' }, true); assert.equal(c.ctrl.goOn(true), true); c.rig.run(30);
      assert.deepEqual(c.lit(), [rate < 0 ? 'ccw' : 'cw'], what); assert.equal(goesRight(c.rig), rate > 0, what);
      for (const id of ['ccw', 'cw', 'ccw']) { if (c.lit()[0] !== id) c.press(id); c.rig.run(30); assert.deepEqual(c.lit(), [id], `${what}, pressed`); assert.equal(goesRight(c.rig), id === 'cw', `${what}, ${id} pressed`); assert.equal(c.ctrl.getPath().rate, rate); }
      assert.deepEqual(['cw', 'ccw'].map(c.arrow), ['', 'scale(-1 1)'], `${what}: and their arrows go so`);
      // (what is on is put down by its own line)
      c.press('ccw'); assert.equal(c.ctrl.getPath().dir, null, what);
    } finally { c.end(); }
  }
});

test('another chart under the card has other arrows, and so has a ball that a hand turns over: Spin goes against the clock on Riemann\'s sphere as it opens, and with it as one sees it from infinity\'s side; the key that is there already is drawn anew, with its words', () => {
  // (its id and its word are the same in all, and until the afternoon of Thu 31 Dec 2026 the list kept the key of the chart in which it was opened first. The rig leaves the ball as it is as it goes over to the other chart, and the page does not: so it is turned here)
  const over = ({ movePattern }) => { for (let i = 0; i < 10; i++) movePattern([0, 0, 1], [0, Math.sin(Math.PI / 10), Math.cos(Math.PI / 10)]); }, words = { riemann: ['scale(-1 1)', 'Spin around pole axis'], inverted: ['', 'Spin around infinity'] };
  for (const [first, then] of [['riemann', 'inverted'], ['inverted', 'riemann']]) {
    const c = cardOver('442', { chart: first }), says = () => { c.lit(); return [c.arrow('spin'), c.title('spin')]; };
    try {
      assert.deepEqual(says(), words[first], first); for (const chart of [then, first]) { c.rig.take(chart); over(c.rig); assert.deepEqual(says(), words[chart], `${chart}, and the card was opened in ${first}`); }
      over(c.rig); assert.deepEqual(says(), [words[then][0], words[first][1]], `${first}, turned over`);
    } finally { c.end(); }
  }
  // (and a round surface that is opened after that has a Spin of its own, though the page's disc has the ball of before yet: disc.js, euclidGeom)
  const flat = createPlayRig('442', { chart: 'riemann' }), its = createPlayRig('532'), disc = { stop() {}, hasHand: () => false, moving: () => false, swipeInfo: () => null, euclidGeom: () => flat.paintView().euclidGeom, paintView: () => its.paintView() }; over(flat); assert.ok(flat.paintView().euclidGeom.riemannView[8] < 0);
  const c = cardOver('532', { deps: { getDisc: () => disc } }); try { c.lit(); assert.deepEqual([c.arrow('spin'), c.title('spin')], ['scale(-1 1)', 'Spin around view center']); } finally { c.end(); }
});

test('round a named point of a ball, or of the sphere under a plane, the bent arrow goes the way that one sees the picture go, also where a hand has turned it so far that the point is behind', () => {
  // (from behind a turn against the clock goes with it. Until Fri 1 Jan 2027 the arrow went against the clock on both sides)
  let front = 0, behind = 0;
  for (const [sig, chart, id] of [['532', 'globe', 'orbit.5'], ['33', 'stereo', 'orbit.3.0'], ['442', 'riemann', 'orbit.4.0'], ['*632', 'riemann', 'orbit.6']]) for (const rate of [1, -1]) for (const far of [0, 0.7, 1.9, 2.8]) {
    const c = cardOver(sig, { chart }), { rig, ctrl } = c, what = `${sig} ${chart}, ${id} at ${rate}, turned by ${far}`;
    try {
      ctrl.setPath({ rate, dir: id }, true); assert.equal(ctrl.goOn(true), true); rig.run(30); for (let i = 0; i < 4 && far; i++) rig.drag({ far: far / 4, way: 1.1 }); rig.run(20);
      const { axis } = ctrl.getPlay(), isClock = axis[2] < 0, a = c.bent(); rig.run(8); const b = c.bent(); if (Math.abs(axis[2]) < 0.1) continue; if (isClock === rate < 0) front++; else behind++;
      assert.equal(ctrl.getPath().dir, id, what); assert.deepEqual([a?.isClock, b?.isClock], [isClock, isClock], `${what}: the axis is ${axis}`); assert.ok(Math.abs(b.turned - a.turned) > 0.5 && b.turned > a.turned === isClock, `${what}: turned by ${a.turned}, and then by ${b.turned}`);
    } finally { c.end(); }
  }
  assert.ok(front >= 12 && behind >= 8, `${front} in front, ${behind} behind`);
});

test('the bent arrow of the dial goes the way that the arrow of the key goes, and is turned that way as Play goes on: Spin with the clock round infinity on the inverted plane, and against it on every ball', () => {
  // (until the afternoon of Thu 31 Dec 2026 it went against the clock on the inverted plane too, beside a key and over a picture that go with it)
  for (const [sig, chart, id, isClock, isOver] of [['442', 'inverted', 'spin', true], ['*632', 'inverted', 'spin', true], ['442', 'riemann', 'spin', false], ['442', 'riemann', 'spin', true, true], ['532', 'globe', 'spin', false], ['*7.', 'riemann', 'cw', true], ['*7.', 'riemann', 'ccw', false], ['ii', 'ring', 'cw', true], ['ii', 'ring', 'ccw', false]]) for (const rate of [1, -1]) {
    const c = cardOver(sig, { chart }), what = `${sig} ${chart}${isOver ? ' turned over' : ''}, ${id} at ${rate}`, isNow = isClock === rate > 0;
    try {
      if (isOver) for (let i = 0; i < 10; i++) c.rig.movePattern([0, 0, 1], [0, Math.sin(0.28), Math.cos(0.28)]);
      c.ctrl.setPath({ rate, dir: id }, true); assert.equal(c.ctrl.goOn(true), true); c.rig.run(10); const a = c.bent(); c.rig.run(8); const b = c.bent(); assert.deepEqual([a?.isClock, b?.isClock], [isNow, isNow], what);
      // (that of a strip's ring stands still)
      if (chart !== 'ring') assert.ok(Math.abs(b.turned - a.turned) > 0.5 && b.turned > a.turned === isNow, `${what}: turned by ${a.turned}, and then by ${b.turned}`);
      if (rate > 0) assert.equal(c.arrow(id) === '', isClock, `${what}: the arrow of the key`);
    } finally { c.end(); }
  }
});
