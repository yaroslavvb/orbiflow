import test from 'node:test';
import assert from 'node:assert/strict';
import { nameOfPrint, createPrintMenuUI } from '../src/page-print-menu.js';
import { makeModel } from '../src/model.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { printedShape } from '../src/printed-shapes.js';

function makeEl(tag = 'div', id = '') {
  const attrs = new Map();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    id,
    className: '',
    type: '',
    hidden: false,
    disabled: false,
    title: '',
    textContent: '',
    dataset: {},
    style: {},
    children,
    parentElement: null,
    classList: { toggle() {} },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    append(...nodes) {
      for (const n of nodes) {
        n.parentElement = el;
        children.push(n);
      }
    },
    insertBefore(node, ref) {
      node.parentElement = el;
      const i = children.indexOf(ref);
      if (i >= 0) children.splice(i, 0, node);
      else children.push(node);
    },
    remove() {
      if (!el.parentElement) return;
      const siblings = el.parentElement.children;
      const i = siblings.indexOf(el);
      if (i >= 0) siblings.splice(i, 1);
      el.parentElement = null;
    },
    addEventListener() {},
    querySelector(sel) {
      if (sel === '.print-name') return children.find((c) => c.className === 'print-name') || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.print-opt') return children.filter((c) => c.className === 'print-opt');
      return [];
    },
    getBoundingClientRect() { return { top: 0, bottom: 100, left: 0, right: 100, width: 100, height: 100 }; },
    contains() { return false; },
  };
  return el;
}

test('n-1215-175109: nameOfPrint maps plane and plain to Plain while preserving other print labels', () => {
  assert.equal(nameOfPrint('plane'), 'Plain');
  assert.equal(nameOfPrint('plain'), 'Plain');
  assert.equal(nameOfPrint('drops'), 'Commas');
  assert.equal(nameOfPrint('waves'), 'Ripples');
  assert.equal(nameOfPrint('fields'), 'Waves', 'whose id is another word, for that one is the Ripples\'');
  assert.equal(nameOfPrint('ripples'), 'Still ripples');
  for (const [k, want] of [['jets', 'Jets'], ['chain', 'Chain'], ['scrolls', 'Scrolls'], ['clocks', 'Swirls'], ['weave', 'Weave'], ['pebbles', 'Pebbles'], ['draw', 'Draw']]) {
    assert.equal(nameOfPrint(k), want, k);
  }
});

test('n-1215-175109: createPrintMenuUI labels the unpainted Shape layer Plain and keeps it across prints until leaving Shape', () => {
  const origDoc = globalThis.document;
  const printPickBtn = makeEl('button', 'print-pick');
  const printMenuEl = makeEl('div', 'print-menu');
  const printRowsEl = makeEl('div', 'print-rows'), printViscEl = makeEl('div', 'print-visc');
  const viscRangeEl = makeEl('input', 'visc-range');
  const viscOutEl = makeEl('output', 'visc-out');
  const printTcEl = makeEl('button', 'print-tc');
  const slotMain = makeEl('div', 'slot-main');
  for (const k of ['jets', 'chain', 'scrolls', 'clocks', 'weave', 'pebbles', 'draw']) {
    const b = makeEl('button');
    b.className = 'print-opt';
    b.dataset.print = k;
    const nm = makeEl('span');
    nm.className = 'print-name';
    nm.textContent = nameOfPrint(k);
    b.append(nm);
    printMenuEl.append(b);
  }
  printRowsEl.append(printViscEl);
  printMenuEl.append(printRowsEl);
  const els = { 'print-pick': printPickBtn, 'print-menu': printMenuEl, 'print-rows': printRowsEl, 'print-visc': printViscEl, 'visc-range': viscRangeEl, 'visc-out': viscOutEl, 'print-tc': printTcEl, 'slot-main': slotMain };
  globalThis.document = {
    createElement: (tag) => makeEl(tag),
    addEventListener() {},
    documentElement: makeEl('html'),
  };
  try {
    const m = makeModel('o');
    const print = { kind: 'jets', surfacePrint: 'jets' };
    const ui = createPrintMenuUI({
      $: (id) => els[id] || null,
      PRINTS: ['jets', 'chain', 'scrolls', 'clocks', 'weave', 'pebbles', 'draw'],
      entryOf: (k) => k,
      noPrintOn: () => false,
      defaultPrintOf: () => 'jets',
      isWoven: (k) => k === 'weave' || k === 'kagome',
      figured: () => false,
      fluidy: () => false,
      marksDefault: () => true,
      marksOn: () => true,
      getFluid: () => ({ getViscosity: () => 0.75, setViscosity() {}, applyOnPrintChange: () => false }),
      getGovernor: () => ({ resetWindow() {}, suppressMotionAdaptation() {} }),
      getFidelity: () => ({ suppress() {} }),
      getPageFidelity: () => ({ endStreak() {} }),
      getSkipLog: () => null,
      getPlayCtrl: () => ({ refreshSpeed() {} }),
      closeViewsNote() {},
      hostFoot() {},
      sizeFigures() {},
      evalKagomeStatus: () => ({ ok: false }),
      wovenKind: () => 'weave',
      paneBuild() {},
      say() {},
      address() {},
      touch() {},
      request() {},
      onSetPrint() {},
      page: { view: { m }, print, choice: { printWant: 'jets' }, pane: {} },
    });

    ui.syncPrintUI();
    const plainOpt = () => printMenuEl.querySelectorAll('.print-opt').find((b) => b.dataset.print === 'plane');
    assert.ok(plainOpt(), 'Plain option added when surfacePrint is active');
    assert.equal(plainOpt().querySelector('.print-name').textContent, 'Plain');
    assert.equal(plainOpt().getAttribute('aria-checked'), 'false');

    // Selecting Plain marks it checked while preserving data-print="plane"
    print.surfacePrint = 'plane';
    ui.syncPrintUI();
    assert.equal(plainOpt().getAttribute('aria-checked'), 'true');
    assert.equal(plainOpt().querySelector('.print-name').textContent, 'Plain');

    // Switching to another print keeps Plain in the menu (not treated as a legacy linkLabel)
    print.kind = 'weave';
    print.surfacePrint = 'weave';
    ui.syncPrintUI();
    assert.ok(plainOpt(), 'Plain option remains available after switching to another Shape print');
    assert.equal(plainOpt().getAttribute('aria-checked'), 'false');
    assert.equal(plainOpt().querySelector('.print-name').textContent, 'Plain');

    // Leaving the printed Shape removes Plain from the menu
    print.surfacePrint = '';
    ui.syncPrintUI();
    assert.equal(plainOpt(), undefined);
  } finally {
    globalThis.document = origDoc;
  }
});

test('n-1215-175109: coat=plane/plain and print=plane/plain work across all printedShape surfaces and emit coat=plane', () => {
  const opts = { prints: ['jets', 'chain', 'weave'], flatChartOf: () => 'plane', eye0: { az: -0.32, el: 0.2, zoom: 1, roll: 0 }, defaultTabOf: () => 'pattern' };
  // (what wears no print has none to take off: the bare sphere, and what is no surface at all. Until Tue 22 Dec 2026 o, oo and ∗∗ alone wore one, and the strips, the rosettes and what is all funnel until Thu 24 Dec)
  const printed = ['o', 'oo', '**', '*642', '3333', 'ooo', 'o2', 'oo2', '*x', 'x', '33x', 'ii', '2*i', '5.', 'ff', '22f'];
  const unprinted = ['5', '1'];
  for (const sig of [...printed, ...unprinted]) {
    const m = makeModel(sig);
    const hasShape = Boolean(printedShape(m));
    assert.equal(hasShape, printed.includes(sig), sig);
    for (const q of ['coat=plane', 'coat=plain', 'print=plane', 'print=plain']) {
      const hash = q.startsWith('print=') ? `k=${sig}&tab=surface&${q}` : `k=${sig}&tab=surface&print=jets&${q}`;
      const look = lookOf(hash, m, opts);
      assert.equal(look.unpainted, hasShape, `${sig} ${q}`);
      assert.equal(look.print, q.startsWith('print=') ? null : 'jets', `${sig} ${q}`);
    }
  }
  const o = makeModel('o');
  const addr = fullAddress({
    m: o,
    viewOf: () => ({ orders: o.st.orders, pieces: [], cuts: [] }),
    fresh: { key: '', v: '', g: '' },
    L: null,
    chartKind: 'disc',
    sphereChart: 'globe',
    activeEuclidChart: 'plane',
    opensIn: () => 'plane',
    print: { kind: 'jets', scrollFrame: null, theta: [0, 0] },
    marksOn: false,
    marksDefault: false,
    jetsLook: 'glow',
    jetsViscosity: 0.75,
    tc: '',
    waveInks: 'kind',
    patZoom: 1,
    riemannView: null,
    stageView: null,
    eye0: opts.eye0,
    sv: 'torus',
    unpainted: true,
    sel: [],
    mainTab: 'surface',
    defaultTabOf: () => 'pattern',
    decomposing: false,
    aboutToken: '',
    toyAsked: false,
    toy: false,
    guestKind: 'unfold',
    zipPos: null,
    unfPos: null,
    playPath: null,
    isPlayingGo: false,
    printPaused: false,
    printTime: null,
  });
  assert.match(addr, /(?:^|&)coat=plane(?:&|$)/);
});
