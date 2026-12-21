// Wave 3 UI pins:
// - n-1220-114343: 3-tab catalog view (Wallpaper default, Spherical, Hyperbolic) on single press; full 8-category sheet on long press / right-click
// - n-1219-125855: right-click a generator (Time + Color row, Play way chip, Reload place row, canvas feature) centres view on it
// - n-1219-153741: debug bar stickiness across hashchange (keep=true) and tab-return-reload (fullAddress preserves explicit debug=1/0)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CATALOG_TABS } from '../src/famous.js';
import { fullAddress as buildFullAddress } from '../src/page-address.js';
import { makeModel, parseSignature } from '../src/model.js';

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
  assert.match(tpl, /data-tab="wallpapers" aria-selected="true"/);
  assert.match(tpl, /data-tab="spherical"/);
  assert.match(tpl, /data-tab="hyperbolic"/);
  const inputJs = read('page-ui-input.js');
  assert.match(inputJs, /\$\('famous-key'\)\.addEventListener\('click', \(\) => famous\.openTabs\(\)\)/);
  assert.match(inputJs, /holdOpens\(\$\('famous-key'\), \{ open: \(\) => famous\.open\(\) \}\)/);
});

test('n-1219-125855: right-click generator centring wired across Time+Color, Play ways, Reload places, and canvas', () => {
  const tc = read('tc-ui.js');
  assert.match(tc, /pop\.addEventListener\('contextmenu'/);
  assert.match(tc, /deps\.onCentreGen\(view\.base, view\.set \|\| 0, i\)/);
  assert.match(tc, /right-click to centre/);
  const cp = read('centre-pop.js');
  assert.match(cp, /pop\.addEventListener\('contextmenu'/);
  assert.match(cp, /ev\.preventDefault\(\)/);
  const inputJs = read('page-ui-input.js');
  assert.match(inputJs, /\$\('path-pop'\)\.addEventListener\('contextmenu'/);
  assert.match(inputJs, /centreOnWayId\(b\.dataset\.way\)/);
  const pageJs = read('page.js');
  assert.match(pageJs, /onCentreGen: \(base, setIdx, genIdx\) => centreOnGen\(base, setIdx, genIdx\)/);
  assert.match(pageJs, /function centreOnGen\(base, setIdx, genIdx\)/);
  assert.match(pageJs, /function centreOnWayId\(wayId\)/);
  assert.match(pageJs, /p2El\.addEventListener\('contextmenu'/);
});

test('n-1219-153741: hashchange persists topline with keep=true and fullAddress keeps explicit debugParam only', () => {
  const inputJs = read('page-ui-input.js');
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
