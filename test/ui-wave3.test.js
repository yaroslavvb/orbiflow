// Wave 3 UI pins:
// - n-1220-114343: 3-tab catalog view (Wallpaper default, Spherical, Hyperbolic) on single press; full 8-category sheet on long press / right-click
// - n-1219-125855: right-click a generator (Time + Color row, Play way chip, Reload place row, canvas feature) centres view on it
// - n-1219-153741: debug bar stickiness across hashchange (keep=true) and tab-return-reload (fullAddress preserves explicit debug=1/0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATALOG_TABS, createFamous, quickTrays } from '../src/famous.js';
import { SIGNS } from '../src/famous-signs.js';
import { bagLayout, trayLayout, TRAY_PLAIN as TRAY } from '../src/famous-trays.js';
import { FAMOUS } from '../src/famous-data.js';
import { fullAddress as buildFullAddress } from '../src/page-address.js';
import { makeModel, parseSignature } from '../src/model.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { swapGlobals } from './_dom.js';
import { pageSrc, uiSrc, tcSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

/** The short book by the stylesheet's own numbers: its head and a tab in it, and the room that its board has in a window. */
const BOOK = (() => {
  const css = read('page.css');
  const px = (re) => { const m = re.exec(css); assert.ok(m, `page.css has ${re}`); return Number(m[1]); };
  const head = px(/\n\.famous\[data-mode="tabs"\] \.famous-head \{ height: ([\d.]+)px; \}/), long = px(/\n\.famous-head \{[^}]* height: ([\d.]+)px;/);
  return {
    head, long,
    tab: px(/\n\.famous-tab \{[^}]* height: ([\d.]+)px;/),
    grown: px(/\n\.famous-tab\[aria-selected="true"\] \{[^}]* transform: scale\(([\d.]+)\);/),
    ring: px(/\n\.famous :focus-visible \{ outline: ([\d.]+)px /) + px(/\n\.famous :focus-visible \{[^}]* outline-offset: ([\d.]+)px;/),
    // (.famous-sheet, and .famous-body's own padding: 12 px over the board, 16 under it, 14 at each side)
    room: ({ width, height }, h = head) => {
      const card = width >= 700 && height >= 560, sheet = card ? Math.min(452, height - 64) : Math.min(760, height - 28);
      return [Math.min(width, width >= 560 ? 700 : 540) - 28, sheet - h - 28];
    },
  };
})();

test('n-1220-114343: CATALOG_TABS exposes Wallpaper (default), Spherical, and Hyperbolic (excluding rosettes, friezes, funnels)', () => {
  assert.deepEqual(
    CATALOG_TABS.map((t) => t.id),
    ['wallpapers', 'spherical', 'hyperbolic'],
  );
  assert.deepEqual(CATALOG_TABS.map((t) => t.label), ['Wallpaper', 'Spherical', 'Hyperbolic']);
  assert.deepEqual([...CATALOG_TABS[0].cats], ['wallpapers']);
  assert.deepEqual([...CATALOG_TABS[1].cats], ['spherical']);
  assert.deepEqual([...CATALOG_TABS[2].cats], ['hyperbolic-triangles', 'modular-cusped', 'surfaces-moduli']);
  const allShown = CATALOG_TABS.flatMap((t) => t.cats);
  for (const hidden of ['rosettes', 'friezes', 'funnels-schottky']) {
    assert.ok(!allShown.includes(hidden), `${hidden} must be hidden from 3-tab view`);
  }
  const tpl = read('page.template.html');
  assert.match(tpl, /id="famous-tabs" role="tablist"/);
  assert.doesNotMatch(tpl, /class="famous-tab"/, 'the tabs are made by famous.js, a sign each and no word');
  const inputJs = uiSrc();
  assert.match(inputJs, /const key = \$\('famous-key'\)[^]*?key\.addEventListener\('click', \(\) => \{ if \(famous\.isOpen\(\)\) famous\.close\(\); else famous\.openTabs\(\); says\(\); \}\)/);
  assert.match(inputJs, /holdOpens\(key, \{ open: \(\) => \{ famous\.open\(\); says\(\); \} \}\)/);
});

test('n-1220-114343, his word of Mon 21 Dec: the short book is wordless sign discs over the famous groups, and fits', () => {
  const ids = new Map(FAMOUS.entries.map((e) => [e.id, e]));
  for (const t of CATALOG_TABS) {
    assert.ok(SIGNS[t.sign], `${t.id}: its sign is drawn`);
    assert.equal(typeof t.hue, 'number');
    const named = t.trays.flatMap((r) => r.lines.flat()).filter(Boolean);
    assert.equal(new Set(named).size, named.length, `${t.id}: no group twice`);
    for (const id of named) {
      assert.ok(ids.has(id), `${t.id}: ${id} is in the list`);
      assert.ok(t.cats.includes(ids.get(id).cat), `${t.id}: ${id} is of the tab's own kinds`);
    }
    // (the room under the head at his screens: the card on a wide window, his phones on Pages and in Spacesheep's frame)
    const trays = quickTrays(t, FAMOUS.entries);
    assert.equal(trays.reduce((a, r) => a + r.n, 0), named.length);
    for (const { id, viewport } of [...DEVICES, { id: 'the iPad upright', viewport: { width: 1032, height: 1376 } }, { id: 'a small phone', viewport: { width: 360, height: 640 } }]) {
      const [w, h] = BOOK.room(viewport), L = trayLayout(w, h, trays, TRAY);
      assert.ok(trays.every((r) => r.plain), 'a group of the short book has no sign of its own');
      assert.ok(L.fits && L.key >= TRAY.min, `${t.id} fits ${id}, ${w}x${h}, without a scroll (key ${L.key})`);
    }
  }
  const of = (i) => new Set(CATALOG_TABS[i].trays.flatMap((r) => r.lines.flat()).filter(Boolean));
  const wall = FAMOUS.entries.filter((e) => e.cat === 'wallpapers');
  assert.equal(wall.length, 17);
  for (const e of wall) assert.ok(of(0).has(e.id), `wallpaper ${e.sig} is on the first tab`);
  for (const e of FAMOUS.entries.filter((x) => x.sub === 'platonic')) assert.ok(of(1).has(e.id), `the polyhedral ${e.sig} is on the sphere's tab`);
  const escher = FAMOUS.entries.filter((e) => /Escher|Circle Limit/.test(e.name));
  assert.ok(escher.length >= 6);
  for (const e of escher) assert.ok(of(2).has(e.id), `Escher's ${e.sig} (${e.name}) is on the hyperbolic tab`);
});

// His note of Wed 23 Dec 2026, 17:30, on the iPad: "in the catalog selection, the icons, the tops are cut off. When I select
// the icon to make it central, the very top is cut off." The sheet cuts what stands past its edge, and the head is at its
// very top: 48 px high until then, for a disc of 44 that grows to 47.96 as it is chosen, and 59.95 with the keyboard's ring.
test('n-1223-173021: the head of the short book holds the chosen disc and the keyboard\'s ring, with ground round them', () => {
  const over = (d) => (BOOK.head - d * BOOK.grown) / 2;
  assert.ok(over(BOOK.tab) >= 4, `over the grown disc: ${over(BOOK.tab).toFixed(2)} px`);
  assert.ok(over(BOOK.tab + 2 * BOOK.ring) >= 2, `over its ring: ${over(BOOK.tab + 2 * BOOK.ring).toFixed(2)} px`);
});

test('n-1223-173021: each of the two books is measured under its own head, whichever was opened before it', () => {
  class El {
    constructor(tag) { Object.assign(this, { tagName: tag, className: '', dataset: {}, attrs: {}, children: [], style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }, hidden: false, open: false, scrollTop: 0 }); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    addEventListener() {}
    querySelectorAll(sel) { const cls = sel.split(',').map((s) => /\.([\w-]+)/.exec(s)[1]), out = []; const walk = (n) => { for (const c of n.children || []) { if (cls.includes(c.className)) out.push(c); walk(c); } }; walk(this); return out; }
    querySelector(sel) { return /aria-current/.test(sel) ? null : this.querySelectorAll(sel)[0] || null; }
    focus() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const made = (tag) => new El(tag);
  for (const { id, viewport } of DEVICES) {
    const g = swapGlobals({
      window: { innerWidth: viewport.width, innerHeight: viewport.height, addEventListener() {}, setTimeout }, document: { createElement: made, createElementNS: (ns, tag) => made(tag), activeElement: null }, Element: El,
      getComputedStyle: () => ({ paddingLeft: '14px', paddingRight: '14px', paddingTop: '12px', paddingBottom: '16px' }),
    });
    try {
      const dialog = made('dialog'), body = made('div'), list = made('div'), tabs = made('div'), back = made('button');
      // (the room under the head that is up: the dialog says which of the two books it is)
      const room = (i) => BOOK.room(viewport, dialog.dataset.mode === 'tabs' ? BOOK.head : BOOK.long)[i] + 28;
      Object.defineProperties(body, { clientWidth: { get: () => room(0) }, clientHeight: { get: () => room(1) } });
      const bags = (book) => { const [w, h] = BOOK.room(viewport, BOOK.long); book.open(); assert.equal(list.style['--bag-h'], bagLayout(w, h, 8).bagH + 'px', `${id}: the bags of the long book`); book.close(); };
      // (each book first on a page, and after the other)
      for (const long of [false, true]) {
        const book = createFamous({ dialog, back, body, list, tabs }, { read: (s) => ({ text: s }), current: () => '*642', onChoose() {} });
        if (long) bags(book);
        for (const { id: tab } of CATALOG_TABS) {
          book.openTabs(tab);
          const [w, h] = BOOK.room(viewport), L = trayLayout(w, h, quickTrays(CATALOG_TABS.find((t) => t.id === tab), book.tree().entries), TRAY);
          assert.equal(book.summary().tab, tab);
          assert.equal(list.style['--tile'], L.key + 'px', `${id}, ${tab}${long ? ', after the long book' : ''}: the keys as large as the room under this book's head takes`);
          book.close();
        }
        bags(book);
      }
    } finally { g.restore(); }
  }
});

test('n-1219-125855: right-click generator centring wired across Time+Color, Play ways, Reload places, and canvas', () => {
  const tc = tcSrc();
  assert.match(tc, /pop\.addEventListener\('contextmenu'/);
  assert.match(tc, /deps\.onCentreGen\(view\.base, view\.set \|\| 0, i\)/);
  assert.match(tc, /right-click to center/);
  const cp = read('centre-pop.js');
  assert.match(cp, /pop\.addEventListener\('contextmenu'/);
  assert.match(cp, /ev\.preventDefault\(\)/);
  // (Play's list hears it itself, as Reload's does: test/path-pop.test.js presses it)
  assert.match(read('path-pop.js'), /box\.addEventListener\('contextmenu'/);
  const pageJs = pageSrc();
  assert.match(pageJs, /onWayRight: centreOnWayId/);
  assert.match(pageJs, /onCentreGen: \(base, setIdx, genIdx\) => centreOnGen\(base, setIdx, genIdx\)/);
  assert.match(pageJs, /function centreOnGen\(base, setIdx, genIdx\)/);
  assert.match(pageJs, /function centreOnWayId\(wayId\)/);
  // (on the pane, and not on the tiles' canvas alone: test/place-under.test.js has what a right click centres on)
  assert.match(pageJs, /stage2\.addEventListener\('contextmenu'/);
});

test('n-1219-153741: hashchange persists topline with keep=true and fullAddress keeps explicit debugParam only', () => {
  const inputJs = uiSrc();
  assert.match(inputJs, /setTopline\(tl, true\)/);
  assert.doesNotMatch(inputJs, /setTopline\(tl, false\)/);

  const m = makeModel(parseSignature('*642'));
  const baseState = {
    m,
    viewOf: () => ({ v: '', g: '' }),
    fresh: { key: '', v: '', g: '' },
    L: null,
    chartKind: 'disc',
    sphereChart: 'globe',
    activeEuclidChart: 'plane',
    opensIn: () => 'plane',
    print: { kind: 'jets', theta: [] },
    marksOn: true,
    marksDefault: true,
    jetsLook: 'glow',
    jetsViscosity: 0.75,
    jetWells: null,
    jetStyle: null,
    tc: '',
    waveInks: 'kind',
    patZoom: 1,
    viewOffset: [0, 0],
    deepZoom: null,
    deepView: null,
    deepPerm: null,
    riemannView: null,
    stageView: null,
    eye0: { az: -0.32, el: 0.2, zoom: 1, roll: 0 },
    sv: '',
    unpainted: false,
    sel: [],
    mainTab: 'pattern',
    defaultTabOf: () => 'pattern',
    decomposing: false,
    aboutToken: '',
    toyAsked: false,
    toy: false,
    guestKind: 'unf',
    zipPos: null,
    unfPos: null,
    playPath: {},
    centreAt: null,
    isPlayingGo: false,
    printPaused: false,
    printTime: null,
  };
  assert.doesNotMatch(buildFullAddress({ ...baseState, debugParam: null }), /debug=/);
  assert.match(buildFullAddress({ ...baseState, debugParam: true }), /(^|&)debug=1(&|$)/);
  assert.match(buildFullAddress({ ...baseState, debugParam: false }), /(^|&)debug=0(&|$)/);
});

test('n-1219-153741: skip-log owner device identifiers remain untouched', () => {
  const fmt = read('skip-log-format.js');
  assert.match(fmt, /export const OWNER_DEVICE_IDS/);
  assert.match(fmt, /export const SKIP_LOG_DEVICE_ID_KEY/);
  assert.match(fmt, /export const SKIP_LOG_DEVICE_NAME_KEY/);
});
