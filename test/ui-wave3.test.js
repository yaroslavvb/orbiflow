// Wave 3 UI pins:
// - n-1220-114343: 3-tab catalog view (Wallpaper default, Spherical, Hyperbolic) on single press; full 8-category sheet on long press / right-click
// - n-1219-125855: right-click a generator (Time + Color row, Play way chip, Reload place row, canvas feature) centres view on it
// - n-1219-153741: debug bar stickiness across hashchange (keep=true) and tab-return-reload (fullAddress preserves explicit debug=1/0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATALOG_TABS, quickTrays } from '../src/famous.js';
import { SIGNS } from '../src/famous-signs.js';
import { trayLayout, TRAY_PLAIN as TRAY } from '../src/famous-trays.js';
import { FAMOUS } from '../src/famous-data.js';
import { fullAddress as buildFullAddress } from '../src/page-address.js';
import { makeModel, parseSignature } from '../src/model.js';
import { pageSrc, uiSrc, tcSrc } from './support/page-src.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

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
  assert.match(inputJs, /\$\('famous-key'\)\.addEventListener\('click', \(\) => famous\.openTabs\(\)\)/);
  assert.match(inputJs, /holdOpens\(\$\('famous-key'\), \{ open: \(\) => famous\.open\(\) \}\)/);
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
    // (the room under the head at his screens: the card on a wide window, the Pixel 10 on Pages and in Spacesheep's frame)
    const trays = quickTrays(t, FAMOUS.entries);
    assert.equal(trays.reduce((a, r) => a + r.n, 0), named.length);
    for (const [w, h] of [[672, 376], [415, 667], [415, 617], [420, 771]]) {
      const L = trayLayout(w, h, trays, TRAY);
      assert.ok(trays.every((r) => r.plain), 'a group of the short book has no sign of its own');
      assert.ok(L.fits && L.key >= TRAY.min, `${t.id} fits ${w}x${h} without a scroll (key ${L.key})`);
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

test('n-1219-125855: right-click generator centring wired across Time+Color, Play ways, Reload places, and canvas', () => {
  const tc = tcSrc();
  assert.match(tc, /pop\.addEventListener\('contextmenu'/);
  assert.match(tc, /deps\.onCentreGen\(view\.base, view\.set \|\| 0, i\)/);
  assert.match(tc, /right-click to centre/);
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
    deepBaseUnit: 400,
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
