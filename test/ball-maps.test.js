// ball-maps.test.js — the three maps of a ball that open larger since Wed 30 Dec 2026: the stereographic one, Peirce's square and Mercator's strip (src/sphere-chart.js, openingZ).
//
// Asked whether Orbiflow Mini should open them as large as this page did, his words that morning: "yes they should match, but maybe match full to the mini instead. Mini is meant to be a cleaner slate". That the two apps open them alike is held in mini-same-size.test.js. Here is
// what was not to change with it: a link that says how near a view stands opens it to the px as it did, wherever it was made; the page goes on telling a zoom so; and a hand comes as far out and as near in as it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEIRCE_K, openingZ, sphereChartGeom, sphereZoomEnds } from '../src/sphere-chart.js';
import { createPageReport } from '../src/page-report.js';
import { createPageAsk } from '../src/page-ask.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { opens, patternUnder, urlOf } from './_pattern-hand.js';

const TAU = 2 * Math.PI, MAPS = ['stereo', 'peirce', 'mercator'], least = ([w, h]) => Math.min(w, h);
/** px to a unit of each map at a zoom of 1, as the page had it until then. */
const BEFORE = { stereo: (pane) => 0.65 * 0.47 * least(pane), peirce: (pane) => (0.39 * least(pane)) / PEIRCE_K, mercator: ([w, h]) => Math.min((0.94 * w) / TAU, h / 5) };
/** His windows: the picture has all of a wide one, and in an upright one a square over the cards. And one that is hardly wider than high, and a phone on its side. */
const PANES = [...new Map([...DEVICES.map(({ viewport: { width: w, height: h } }) => (w < 1.2 * h ? [w, w] : [w, h])), [1717, 908], [1032, 1032], [1100, 900], [923, 412]].map((pane) => [pane.join(), pane])).values()];

/** The page opened at an address: how it stands, and the words that it keeps in the bar. */
function opened(words, size, sig = '*532') {
  const S = patternUnder(sig, { chart: new URLSearchParams(words).get('chart'), size });
  opens(S, `k=${sig}&${words}`);
  return { ...S, said: () => new URLSearchParams(urlOf(S).fullAddress()) };
}
const close = (a, b, what, much = 1e-9) => assert.ok(Math.abs(a - b) <= much * Math.max(1, Math.abs(b)), `${what}: ${a}, and not ${b}`);

test('a link that says a zoom opens the map to the px as it did, in every window, and the page tells it by the same number', () => {
  let asked = 0;
  for (const pane of PANES) for (const chart of MAPS) for (const z of ['0.35', '0.5', '1', '1.2', '1.522', '2', '4.625', '8']) {
    // (his own view of Mon 28 Dec 2026 was the stereographic 2∗2 at 1.522, and that of Sun 20 Dec Peirce's 432 at 4.625)
    for (const pan of chart === 'stereo' ? ['', '0.4_-1.2', '-2.6_2.9'] : ['']) {
      const what = `${chart} at ${z}${pan && ' put ' + pan} in ${pane}`, { disc, said } = opened(`chart=${chart}&z=${z}${pan && '&pan=' + pan}`, pane), G = disc.sphereGeom();
      close(G.S, z * BEFORE[chart](pane), what);
      // (nothing is farther beside its pane than it could be before: 48 px of a disc of that size were to stay in sight)
      const [x, y] = pan ? pan.split('_').map((v) => v * 0.47 * least(pane)) : [0, 0], out = Math.hypot(Math.max(0, Math.abs(x) - pane[0] / 2), Math.max(0, Math.abs(y) - pane[1] / 2)), much = z * 0.47 * least(pane) - 48;
      if (out <= much) { close(G.cx, pane[0] / 2 + x, what, 1e-6); close(G.cy, pane[1] / 2 + y, what, 1e-6); asked++; }
      const now = said();
      assert.deepEqual([now.get('chart'), now.get('z'), now.get('pan') ?? ''], [chart, Math.abs(z / openingZ(chart, disc.rect) - 1) < 1e-9 ? null : z, pan], what);
    }
  }
  assert.ok(asked > 200, `${asked} asked`);
});

test('and with no word for it the map stands as it opens, which the page does not say either', () => {
  for (const pane of PANES) for (const chart of MAPS) {
    const { page, disc, said } = opened('chart=' + chart, pane), { S } = disc.sphereGeom(), what = `${chart} in ${pane}`;
    // The half of the ball in front is as large as the globe, Peirce's square as wide, and of the strip the lesser side has five units.
    close(S, { stereo: 0.47 * least(pane), peirce: (0.47 * least(pane)) / PEIRCE_K, mercator: least(pane) / 5 }[chart], what);
    assert.deepEqual([page.view.patZoom, said().get('z')], [1, null], what);
    // Until then a link said that size so: no page that opened one has to know how old it is.
    close(S, openingZ(chart, disc.rect) * BEFORE[chart](pane), what);
  }
  // The other charts of a ball stay as they were.
  for (const [chart, S] of [['globe', 0.47 * 908], ['projdisc', 0.47 * 908], ['lambert', 0.47 * 908], ['lee', 145.3055236892785]]) { close(sphereChartGeom(chart, 1717, 908).S, S, chart); assert.deepEqual([openingZ(chart), ...sphereZoomEnds(chart)], [1, 0.35, 8], chart); }
});

/** The page's camera and the disc are as near as each other, and the picture is so large. */
const stands = ({ page, disc }) => { assert.ok(Math.abs(page.view.patZoom - disc.zoom) < 1e-12 && Math.abs(Math.exp(page.view.patLogZoom) - disc.zoom) < 1e-9, `${page.view.patZoom} ${disc.zoom}`); return disc.sphereGeom().S; };

test('a hand comes as far out and as near in as before, step by step and with no leap, and so does a link', () => {
  for (const chart of MAPS) for (const pane of [[1717, 908], [443, 443]]) {
    const at = opened('chart=' + chart, pane), { camera } = at.parts, unit = BEFORE[chart](pane), what = `${chart} in ${pane}`;
    const goes = (factor) => { let was = stands(at); for (let i = 0; i < 80; i++) { const went = camera.zoomPattern(factor); const now = stands(at), step = Math.abs(Math.log(now / was)); assert.ok(step < Math.abs(Math.log(factor)) + 1e-9, `${what}: a step of ${step}`); if (!went) return now / unit; was = now; } return NaN; };
    // (one pair of ends for the strip, whatever window: it goes on by a third as much where it is as large as ever)
    const [far, near] = [goes(1 / 1.1), goes(1.1)], wide = pane[0] > pane[1];
    if (chart !== 'mercator') { close(far, 0.35, what); close(near, 8, what); } else { assert.ok(far <= 0.35 + 1e-9 && far > 0.26, `${what}: out to ${far}`); assert.ok(near >= 8 - 1e-9 && near < 10.7, `${what}: in to ${near}`); close(wide ? near : far, wide ? 8 : 0.35, what); }
    for (const [z, end] of [['0.01', far], ['200', near]]) close(stands(opened(`chart=${chart}&z=${z}`, pane)) / unit, end, `${what}, a link at ${z}`);
  }
});

test('from one chart of a ball to another the picture keeps its zoom, and one that stands at an end is brought between the ends of the next', () => {
  const S = opened('chart=globe', [1717, 908]), { page, parts: { charts, camera } } = S, all = ['globe', 'stereo', 'peirce', 'mercator', 'projdisc'];
  for (const z of [1, 2, 0.5]) { camera.setZoom(z, true); for (const chart of [...all, ...all.toReversed()]) { charts.setChart(chart); stands(S); assert.equal(page.view.patZoom, z, `${chart} at ${z}`); } }
  for (const z of [8, 0.3]) for (const from of all) for (const to of all.filter((chart) => chart !== from)) {
    charts.setChart(from); camera.setZoom(z, true); charts.setChart(to); stands(S);
    const [out, near] = sphereZoomEnds(to), now = page.view.patZoom;
    assert.ok(now >= out && now <= near, `${from} to ${to}: ${now}`);
    // What a hand does next goes on from there.
    const was = now; camera.zoomPattern(z > 1 ? 1 / 1.01 : 1.01); close(page.view.patZoom, was * (z > 1 ? 1 / 1.01 : 1.01), `${from} to ${to}`);
  }
});

test('a window that is turned round leaves the strip where it stands, at an end of its zoom too', () => {
  const S = patternUnder('*532', { chart: 'mercator', size: [443, 443] });
  let size = [443, 443];
  S.disc.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] });
  opens(S, 'k=*532&chart=mercator&z=0.35');
  size = [923, 412]; S.disc.resize();
  const was = stands(S);
  S.parts.camera.zoomPattern(1.01);
  close(stands(S) / was, 1.01, 'the first step after it');
});

test('the telemetry tells a zoom as the address beside it does', () => {
  for (const pane of [[1717, 908], [443, 443]]) for (const chart of ['globe', ...MAPS]) for (const factor of [1, 1.7]) {
    const { page, parts, said } = opened('chart=' + chart, pane), ask = createPageAsk(page, { fluidHasPiece: () => false, paneSize: parts.disc.rect });
    parts.camera.zoomPattern(factor);
    const { zoom } = createPageReport({ page, getFluid: () => ({ getJetsLook: () => '' }), getPlayCtrl: () => ({ getPlay: () => null }), fluidy: () => false, activeChart: ask.activeChart, zoomTold: ask.zoomTold }, { governor: {} }, { getUiFlags: () => ({}) }).getView();
    // (a map that stands as it opens has no word for that in the address, and here the number by which older builds told that size: 1.54, 1.21, and 1.34 on an upright phone)
    close(zoom, factor === 1 ? openingZ(chart, parts.disc.rect) : Number(said().get('z')), `${chart} ${factor} in ${pane}`, 5e-4);
  }
});
