// ball-maps.test.js — the three maps of a ball that open larger since Wed 30 Dec 2026: the stereographic one, Peirce's square and Mercator's strip (src/sphere-chart.js, openingZ).
//
// Asked whether Orbiflow Mini should open them as large as this page did, his words that morning: "yes they should match, but maybe match full to the mini instead. Mini is meant to be a cleaner slate". That the two apps open them alike is held in mini-same-size.test.js. Here is
// what was not to change with it: a link that says how near a view stands opens it to the px as it did, wherever it was made; the page goes on telling a zoom so; and a hand comes as far out and as near in as it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEIRCE_K, openingZ, sphereChartGeom, sphereChartsFor, sphereSubtype, sphereZoomEnds, unprojectSphere } from '../src/sphere-chart.js';
import { createSphereDrawer } from '../src/sphere-draw.js';
import { commasSphere } from '../src/commas.js';
import { makeModel, parseSignature } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { skinInk, skinPrint } from '../src/skin-print.js';
import { createPageReport } from '../src/page-report.js';
import { createPageAsk } from '../src/page-ask.js';
import { DEVICES } from '../tools/lib/devices.mjs';
import { notches, openSheet } from './_open-hand-helpers.js';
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
    // (his own view of Mon 28 Dec 2026 was the stereographic 2∗2 at 1.522, and that of Sun 27 Dec Peirce's 432 at 4.625)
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

/** Unfold is shut, and the Pattern comes to the front. */
const inFront = (S) => { S.page.layout.mainTab = 'pattern'; S.parts.openHand.unroll(null); S.parts.print.syncTorus(true, true, true); S.frames(4); };
// (what lies open of a ball is a globe, whichever map he has the Pattern on. For some hours of Wed 30 Dec 2026 it had the ends of the map: beside the stereographic one a hand brought it 5.2 times as near as it opens, and not 8, and out to a radius of 88 px for 135)
test('what Unfold has laid open of a ball comes as near and as far under a hand as ever, on whichever map the Pattern is; and that one stands within its own two ends once it is seen again, and goes on from there', () => {
  const at = [640, 460], asked = {};
  // (and under Plain, where the disc paints nothing for the Surface, and the Pattern itself is not at the end of Unfold)
  for (const chart of ['globe', ...MAPS]) for (const way of [14, -14]) for (const mode of ['paint', 'plane']) {
    const S = openSheet('532', { tile: 0.6, chart, mode }), { page, disc, parts: { camera } } = S;
    notches(S, way, at); (asked[way + mode] ??= []).push([chart, S.picture().r]);
    S.toEnd(); S.frames(4); if (mode === 'plane') inFront(S);
    const [out, near] = sphereZoomEnds(chart), now = stands({ page, disc }) && page.view.patZoom;
    assert.ok(now >= out && now <= near, `${chart}: ${now}`);
    camera.zoomPattern(way > 0 ? 1 / 1.01 : 1.01); close(page.view.patZoom, now * (way > 0 ? 1 / 1.01 : 1.01), `${chart}, the next step`);
  }
  for (const [[, r], ...maps] of Object.values(asked)) for (const [chart, its] of maps) close(its, r, chart);
});
test('and another chart taken meanwhile leaves it as near as it is', () => {
  for (const [from, to] of [['globe', 'stereo'], ['mercator', 'peirce'], ['stereo', 'globe']]) for (const [zoom, way] of [[1, 14], [1, -14], [sphereZoomEnds(from)[1], -2]]) for (const mode of ['paint', 'plane']) {
    const S = openSheet('532', { tile: 0.6, chart: from, zoom, mode }); notches(S, way, [640, 460]); S.frames(20);
    const { r } = S.picture(); S.parts.charts.setChart(to); S.frames(4); close(S.picture().r, r, `${from} to ${to}, from ${zoom} by ${way}, ${mode}`, 1e-6);
    // (and once it is home and shut, and the Pattern is in front, that stands between the ends of its own chart)
    inFront(S);
    const [out, near] = sphereZoomEnds(to), now = S.page.view.patZoom; assert.ok(now >= out && now <= near && S.disc.zoom === now, `${from} to ${to}, from ${zoom} by ${way}, ${mode}: ${now} and ${S.disc.zoom}`);
  }
});

// (such a link says how near the Pattern stood, `z=`, and how near a hand had brought what lay open, in `hand=`: what one sees is how many times as near)
test('a link that says how near a hand has brought what Unfold has laid open has it as many times as near as it says of the two, whichever day it was made', () => {
  for (const chart of ['globe', ...MAPS]) for (const pane of [[1717, 908], [443, 443]]) for (const [z, near, times] of [['&z=2', 3, 1.5], ['&z=0.8', 2, 2.5], ['', 2, 2]]) {
    const S = patternUnder('532', { chart, size: pane }); let told = null; S.parts.openHand.put = (part) => { told = part; };
    opens(S, `k=532&chart=${chart}${z}&tab=surface&unf=0.5&hand=0.1_0.2_0.3_0.9_${near}_0_0`, { unfoldUp: () => true });
    close(told.zoom / S.page.view.patZoom, times, `${chart}${z} in ${pane}`);
  }
  // (and up to the globe's own end, where the map beside it comes 5.2 times near)
  for (const chart of ['globe', ...MAPS]) {
    const S = openSheet('532', { tile: 0.6, chart }), { r } = S.picture(); S.parts.openHand.put({ by: [1, 0, 0, 0, 1, 0, 0, 0, 1], zoom: 7.5, off: [0, 0] }); S.frames(4);
    close(S.picture().r / r, 7.5, `${chart}, 7.5 times as near`, 1e-6);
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

test('a frame that is out of sight as the page loads has no size, and once it is seen the map stands as near as its link says', () => {
  for (const chart of MAPS) {
    const S = patternUnder('*532', { chart }), wide = [1717, 908];
    let size = [0, 0];
    S.disc.canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: size[0], height: size[1] }); S.disc.resize();
    opens(S, `k=*532&chart=${chart}&z=3`);
    assert.doesNotMatch(urlOf(S).fullAddress(), /NaN/, chart);
    size = wide; S.disc.resize();
    close(stands(S), 3 * BEFORE[chart](wide), chart);
    assert.equal(new URLSearchParams(urlOf(S).fullAddress()).get('z'), '3', chart);
  }
});

// (its size goes by the pane's shape, which is there once the cards stand: src/page-load.js, openAsTold. For some hours of Wed 30 Dec 2026 every ball whose link says a zoom had its pane measured once more there, and its painter begun in another turn than before: found by walking the two pages beside one another, tools/page-twin.mjs)
test('a link to Mercator\'s strip alone has the pane measured once more as it opens', () => {
  for (const chart of ['globe', ...MAPS, 'projdisc', 'lee']) for (const z of ['', '&z=2']) {
    const S = patternUnder('*532', { chart }), { invalidateSize } = S.disc; let asked = 0;
    S.disc.invalidateSize = () => { asked++; invalidateSize(); }; opens(S, `k=*532&chart=${chart}${z}`);
    assert.equal(asked, chart === 'mercator' && z ? 1 : 0, chart + z);
  }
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

// ---- the first picture, which the canvas lays until the card's painter is there

const BALLS = '1 * x 22 33 55 *22 *33 *55 2* 3* 4* 2x 3x 4x 2*2 2*3 2*4 222 223 225 *222 *223 *225 332 432 532 *332 *432 *532 3*2'.split(' '), HELP = { ground: '#0b0c10', edge: '#1d1d24', ink: '#d6deeb', dark: true, marksOff: true, roundOutline: null };
class Path { constructor() { this.lines = []; } moveTo(x, y) { this.lines.push([[x, y]]); } lineTo(x, y) { this.lines.at(-1).push([x, y]); } closePath() {} }
const holds = ({ lines }, x, y) => { let n = 0; for (const l of lines) for (let i = 0, [ax, ay] = l.at(-1); i < l.length; i++) { const [bx, by] = l[i]; if (ay <= y !== by <= y && ax + ((y - ay) / (by - ay)) * (bx - ax) > x) n += by > ay ? 1 : -1; [ax, ay] = l[i]; } return n !== 0; };
/** What it fills, [ink, path] in turn, on the picture G of the ball m. */
const filled = (draw, m, G, more) => { const fills = [], ctx = new Proxy({}, { get: (t, k) => t[k] ?? (k === 'fill' ? (path) => path && fills.push([t.fillStyle, path]) : () => {}) }); draw(ctx, G, { kind: 'S', colors: ['#111111', '#222222', '#333333'], names: null, orders: [], scene: scene(m, 1), model: m, zoom: 1, ...more }, { ...HELP, commaStats: { round: 0, plain: 0 }, markStats: { dots: 0 } }); return fills; };
const SOME = Array.from({ length: 90 }, (_, i) => [0.02 + 0.96 * ((i * 0.7548776662) % 1), 0.02 + 0.96 * ((i * 0.5698402909) % 1)]);

test('of the figures that a link can name, commas, drops and pinwheels, the first picture of a map of a ball has each where the ball has it, and no more ink than that', () => {
  // (the planks of a pinwheel go round the other way than a comma does. So on the stereographic map, on the projective disc and on Lambert's one of them lay over all of the picture, at any size: src/sphere.js, commasSphere)
  const { Path2D } = globalThis, draw = createSphereDrawer(null), wrong = [], [W, H] = [1705, 1082], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  /** Does the outline go round the place q of the ball? */
  const holdsOnBall = ({ pts, center }, q) => { if (dot(center, q) < 0) return false; let sum = 0; for (let i = 0; i < pts.length; i++) { const [a, b] = [pts[i], pts[(i + 1) % pts.length]].map((v) => v.map((x, k) => x - dot(v, q) * q[k])); sum += Math.atan2(dot(q, cross(a, b)), dot(a, b)); } return Math.abs(sum) > 3; };
  let laid = 0; globalThis.Path2D = Path;
  try {
    for (const style of ['commas', 'drops', 'pinwheels']) for (const sig of BALLS) {
      // (each has a dark edge under it, a little larger, in an ink of its own: that is left out)
      const m = makeModel(parseSignature(sig)), sphereCommas = commasSphere(m.st, style), V = m.st.view, bodies = sphereCommas.polys.filter((fig) => !fig.edge);
      for (const chart of sphereChartsFor(sphereSubtype(m)).filter((c) => !['globe', 'lee'].includes(c))) {
        const G = sphereChartGeom(chart, W, H, [0, 0], 1), fills = filled(draw, m, G, { collar: null, sphereCommas, sphereView: V }).filter(([ink]) => /^#/.test(ink)); let off = 0;
        for (const [x, y] of SOME) { const p = unprojectSphere(G, x * W, y * H)?.p; if (!p) continue; const q = [0, 1, 2].map((k) => V[k] * p[0] + V[3 + k] * p[1] + V[6 + k] * p[2]), has = fills.some(([, path]) => holds(path, x * W, y * H)); if (has !== bodies.some((fig) => holdsOnBall(fig, q))) off++; else if (has) laid++; }
        if (off > 1) wrong.push(`${style} of ${sig}, ${chart}: ${off} of ${SOME.length}`);
      }
    }
  } finally { if (Path2D) globalThis.Path2D = Path2D; else delete globalThis.Path2D; }
  assert.deepEqual(wrong, []); assert.ok(laid > 200, `${laid} of the places had one`);
});

test('the first picture of such a map, which the canvas lays until the card\'s painter is there, has every place of the Quotient in the shade that the surface\'s own law gives it, and in no other', () => {
  // (a tile that the edge of the stereographic picture cuts twice lay over all of it: at this size on 24 of the 31 balls in the laptop's window, at that of before on 13 there and on 24 of a phone's: sphere-draw.js, traceStereoFill)
  const { Path2D } = globalThis, draw = createSphereDrawer(null), wrong = [], [LIGHT, DEEP] = ['#4A89B8', '#1F5580'], turned = [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6];
  globalThis.Path2D = Path;
  try {
    for (const sig of BALLS) for (const view of [null, turned]) {
      const m = makeModel(parseSignature(sig)); if (view) m.st.view = view;
      const V = m.st.view, collar = printOf(m, {}, 'quotient'), law = skinPrint(m, 'quotient');
      for (const chart of sphereChartsFor(sphereSubtype(m)).filter((c) => !['globe', 'lee'].includes(c))) for (const [W, H] of [[1705, 1082], [443, 443]]) for (const z of chart === 'stereo' ? [1, 0.65, 0.3, 3, 5.2] : [1]) {
        const G = sphereChartGeom(chart, W, H, [0, 0], z), fills = filled(draw, m, G, { collar });
        let off = 0;
        for (const [u, v] of SOME) {
          const [x, y] = [u * W, v * H], p = unprojectSphere(G, x, y)?.p, has = (shade) => fills.some(([ink, path]) => ink === shade && holds(path, x, y));
          if (!p || (chart === 'lambert' && p[2] < -0.95)) continue;                    // (beside the disc, or on its rim)
          const light = skinInk(law, [0, 1, 2].map((k) => V[k] * p[0] + V[3 + k] * p[1] + V[6 + k] * p[2]))[0] > 0.2;
          if (has(LIGHT) !== light || has(DEEP) === light) off++;
        }
        if (off > 2) wrong.push(`${sig} ${chart} at ${z} in ${W}${view ? ', turned' : ''}: ${off}`);     // (one or two of the ninety may stand on a line)
      }
    }
  } finally { if (Path2D) globalThis.Path2D = Path2D; else delete globalThis.Path2D; }
  assert.deepEqual(wrong, []);
});
