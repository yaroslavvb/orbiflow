import test from 'node:test';
import assert from 'node:assert/strict';
import { swapGlobals } from './_dom.js';
import { createPathPop } from '../src/path-pop.js';
import { installPathPop } from '../src/page-ui-input.js';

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
        const clsName = sel.startsWith('.') ? sel.slice(1) : null;
        let cur = el;
        while (cur) {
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
  const rate = makeEl('input', 'path-rate');
  const rateOut = makeEl('output', 'path-rate-out', 'path-out');
  row.append(rate, rateOut);
  const ticks = makeEl('div', 'path-ticks', 'path-ticks');
  for (const r of ['0.5', '1', '4', '8']) {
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
    const hoverLog = [];
    const popCtrl = createPathPop({
      pop: dom.pop,
      key: dom.key,
      getPath: () => path,
      setPath: (p) => { path = { ...path, ...p }; },
      can: () => ({ rate: true, reverse: true, dir: true }),
      ticks: () => [Math.round(angle), (Math.round(angle) + 180) % 360],
      ways: () => [
        { id: null, label: 'Auto', title: 'Auto', kind: 'auto' },
        { id: 'mirror.0', label: 'Mirror A', title: 'Mirror A', kind: 'line' },
        { id: 'orbit.2', label: 'Orbit 2', title: 'Orbit 2', kind: 'orbit' },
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

    // Clicking ×½ detent sets rate to 0.5 and snaps slider to -0.5
    const halfBtn = dom.ticks.children[0];
    dom.ticks.dispatch('click', { target: halfBtn });
    assert.equal(path.rate, 0.5);
    assert.equal(dom.rate.value, '-0.5');

    // Hovering and keyboard focusing a way button emits onWayHover and clears on leave/blur
    const mirrorBtn = dom.waysBox.children[1];
    dom.waysBox.dispatch('pointerover', { target: mirrorBtn, pointerType: 'mouse', buttons: 0 });
    assert.equal(hoverLog.at(-1), 'mirror.0');
    dom.waysBox.dispatch('pointerleave', { target: dom.waysBox, pointerType: 'mouse' });
    assert.equal(hoverLog.at(-1), null);
    dom.waysBox.dispatch('focusin', { target: mirrorBtn });
    assert.equal(hoverLog.at(-1), 'mirror.0');
    dom.waysBox.dispatch('focusout', { target: mirrorBtn, relatedTarget: dom.doc.body });
    assert.equal(hoverLog.at(-1), null);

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
