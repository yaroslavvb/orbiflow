// mini-same-size.test.js — M and "Full" from views by lot: what stands at a px in the one app stands at the same px in the other, as large and in the same ink at the same moment, and Play goes on along the same copy of its line.
//
// His words, typed Mon 28 Dec 2026: "When I press M, it should take me to Orbiflow Mini with the same screen." Until Tue 29 Dec 2026 a flat plane opened there 2.4 to 5.8 times as large and "Full" made it as much smaller, a stereographic ball, Peirce's
// squares, Mercator's map and a band were off as well, a view past 16 times opened at 1, a drag over a wall that shifts the inks gave other inks, and every third named way of Play went on along another copy of its line. After a flick, which
// turns Play off that line, four of five went on another way altogether.
//
// The full app opens an address by its own load (test/_pattern-hand.js) and writes Mini's by its own page-url.js; Mini is the viewer that its page has (mini/test/kit.js). In both the picture has the whole window: how much of it the two toolbars take is a matter of the
// pages, which a browser is asked (REQUESTS.md has that).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog } from '../mini/catalog.js';
import { fold, homeOf } from '../mini/fold.js';
import { cardIn } from '../mini/full.js';
import { onScreen, through } from '../mini/lens.js';
import { I3, angleBetween, apply, bearingOf, clamp, inv, mul, placeOf, range, rotation, spaces, unit } from '../mini/math.js';
import { prints } from '../mini/prints.js';
import { surface } from '../mini/surface.js';
import { assign } from '../mini/time-color.js';
import { dice, stand } from '../mini/test/kit.js';
import { WALLPAPERS } from '../src/signature.js';
import { EUCLID_FRIEZE_CHARTS, EUCLID_ROSETTE_CHARTS, EUCLID_WALLPAPER_CHARTS } from '../src/euclid-chart.js';
import { ROSETTE_CELL } from '../src/euclid-rosette.js';
import { baseFluidDomain, picToDomMatrix, picToPieceRaw, tcPlanOn, tcSetRetryMs } from '../src/fluid-domain.js';
import { decode as readModel, encode as surfaceWords, refreshView, settle, shift, viewToken } from '../src/model.js';
import { looseWeave } from '../src/page-weave.js';
import { pathOf } from '../src/play-path.js';
import { valDir, valTime } from '../src/tc-group.js';
import { tcLocate, tcViewInto } from '../src/tc-kernel.js';
import { tcClear, tcGet } from '../src/tc-store.js';
import { along, line, opens, patternUnder, urlOf } from './_pattern-hand.js';
import { createPlayRig } from './support/play-rig.js';
import { DEVICES } from '../tools/lib/devices.mjs';

tcSetRetryMs(0);
const SIZE = [1717, 908], [W, H] = SIZE;
const SPOTS = range(20).map((i) => [(W * ((i % 5) + 0.5)) / 5, (H * (Math.floor(i / 5) + 0.5)) / 4]);

// ---- the full app

/** It opens an address (its words without #), and stands there. plays: with its own Play (page-play.js), S.parts.play. */
function full(words, { plays = false, size = SIZE } = {}) {
  tcClear();
  const m = readModel('#' + words), S = patternUnder(m.sig ?? '', { model: m, size, chart: new URLSearchParams(words).get('chart'), plays });
  opens(S, words);
  // (the ring closes where the colours and the times meet)
  S.parts.timeColor = { tcFluidDomain: () => (tcGet().sig ? tcPlanOn(m, baseFluidDomain(m)) : null), tcBase: () => null, planNow: () => null }; S.parts.charts.syncRingCopies();
  Object.assign(S.parts.scene, { looseWeave: () => looseWeave(m), wv: null });
  return S;
}
const planOf = (m) => (tcGet().sig ? tcPlanOn(m, baseFluidDomain(m))?.tc ?? null : null);
/** What M opens from there, and the page's own address. play: Play's controller, where it goes. */
const press = (S, play = null) => urlOf(S, play, () => planOf(S.m));
const mini = (link, [width, height] = SIZE) => stand(link.slice(link.indexOf('#')), { width, height });
const fromMini = (app, size) => full(new URL(app.fullAddress()).hash.slice(1), { size });

// ---- the two beside one another

/** From the full app's picture into Mini's cell. (A rosette's plane is flat there and lies on its ball here, 1.65 units to a radius.) */
function standing(m) { if (m.kind === 'E') return spaces.E.inverse(m.st.view); const { M, Vi, view } = picToDomMatrix(m, baseFluidDomain(m)); return M ?? Vi ?? inv(view); }
function theirs({ disc, m }) {
  const T = standing(m);
  return ([x, y]) => {
    const p = disc.toPoint(x, y)?.p;
    if (!p) return null;
    const q = apply(T, p.length === 2 ? [...p, 1] : p), [u, v] = [0, 1].map((i) => (q[i] - ROSETTE_CELL / 2) / 1.65), k = 2 / (1 + u * u + v * v);
    return m.st.rosette ? [k * u, k * v, k - 1] : q;
  };
}
/** How far what the full app has at each of these px stands from it in Mini, px; where one of them has nothing there it is left out. down: how much lower the picture stands in Mini, px. */
function apart(S, { state, eye }, spots = SPOTS, down = 0) {
  const { chart, scene } = state, { G, walls } = scene, view = eye.view(), at = theirs(S), near = [I3, ...walls.map((w) => w.outward)], home = (frame) => placeOf(homeOf(scene, frame));
  return spots.flatMap((spot) => {
    const z = through(view, [spot[0], spot[1] + down]), p = chart.edge(z) > (chart.far ? 0.03 : 0) && at(spot);
    if (!p) return [];
    const here = G.norm(chart.toModel(z, view.ball)), a = home(G.lift(G.norm(p))), b = home(mul(view.matrix, G.lift(here)));
    const pixel = G.dist(here, G.norm(chart.toModel([z[0] + 1 / view.radius, z[1]], view.ball)));
    return [Math.min(...near.map((M) => G.dist(a, apply(M, b)))) / pixel];
  });
}
const most = (list) => Math.max(0, ...list.filter(Number.isFinite));

// ---- views by lot

const strips = ['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i'], KINDS = [
  [WALLPAPERS, EUCLID_WALLPAPER_CHARTS.filter((id) => id !== 'inverted')], [strips, EUCLID_FRIEZE_CHARTS], [['.', '*.', '2.', '5.', '*6.', '8.', '*8.'], EUCLID_ROSETTE_CHARTS],
  [['*532', '332', '2*2', '22', 'x', '3*2'], ['globe', 'stereo', 'peirce', 'mercator', 'projdisc']], [['*642', '3333', 'oo', 'f*', '*iii', '23i', '22f', '23x', '*2223'], ['disc', 'log', 'band']],
];
const shownAs = (sig, chart) => (chart === 'plane' && strips.includes(sig) ? 'strip' : chart), has = (sig, chart) => mini(`#k=${sig}&chart=${chart}`).state.chart.id === shownAs(sig, chart);
const VIEWS = KINDS.flatMap(([sigs, charts]) => sigs.flatMap((sig) => charts.filter((chart) => has(sig, chart)).map((chart) => [sig, chart])));

const roll = dice(7), some = (much) => much * (roll() - 0.5), anyTurn = () => unit(range(4).map(() => some(1))), token = (list) => list.map((x) => +x.toFixed(7)).join('_');
/** An address of the full app as a hand could have made it: gone along, turned, nearer or farther, its ball turned, and put aside where the chart has a place in its pane. A rosette turns about its own point, which stays in sight. */
function wordsByLot(sig, chart) {
  const { kind, figure } = surface(sig), turn = 6 * roll(), [c, s] = [Math.cos(turn), Math.sin(turn)], z = chart === 'band' ? 15 ** roll() : 0.5 * (chart === 'disc' ? 30 : 16) ** roll(), half = ROSETTE_CELL / 2, sheet = ['peirce', 'mercator'].includes(chart);
  const v = figure === 'strip' ? [some(9), 0, 0] : figure ? [half * (s - c), -half * (s + c), turn] : kind === 'E' ? [some(9), some(9), turn] : kind === 'S' ? [...anyTurn(), ...(sheet ? [some(5), some(1)] : [])] : [0, turn, 1.6 * roll(), 6 * roll()];
  const far = chart === 'plane' ? Math.min(0.9, z) : z, place = chart === 'band' || sheet || (chart === 'plane' && !figure) ? null : [shownAs(sig, chart) === 'strip' ? 0 : some(far), some(far)];
  return `k=${sig}&chart=${chart}&print=jets&v=${token(v)}&z=${z.toFixed(3)}${place ? `&pan=${token(place)}` : ''}${chart === 'riemann' ? `&ball=${token(anyTurn())}` : ''}`;
}

/** The views that are farther off than so much, by some measure: how many, and the first few with how much it is. */
const farOff = (views, much, far) => { const off = views.map((view) => [view, far(view)]).filter(([, d]) => !(d <= much)); return [`${off.length} of ${views.length}`, ...off.slice(0, 5).map(([view, d]) => `${d.toFixed(2)}: ${view}`)]; };
const none = (views) => [`0 of ${views.length}`];

const atHome = VIEWS.map(([sig, chart]) => `k=${sig}&chart=${chart}&print=jets`), byLot = VIEWS.map((view) => wordsByLot(...view)), slid = ['k=.&chart=plane&print=jets&v=1.8480898_0.8461006_5.7914336&z=2.235&pan=0.093031_0.2724403']; // (the plane around a mere dot goes anywhere under a hand)
test('M opens a view as large as it was and at the same place, on every chart and wherever it stands', () => {
  const views = [...atHome, ...byLot, ...slid];
  assert.deepEqual(farOff(views, 0.1, (words) => { const S = full(words); return most(apart(S, mini(press(S).miniAddress()))); }), none(views));
});
test('and so does an address of the full app that somebody opens in Mini, as near as its digits tell; and with no word for the zoom that is one', () => {
  const views = byLot.map((words, i) => (i % 2 ? words : words.replace(/&(z|pan)=[^&]*/g, '')));
  assert.deepEqual(farOff(views, 1.6, (words) => { const S = full(words); return most(apart(S, mini('#' + press(S).fullAddress()))); }), none(views));
});

// (Mercator's map goes by the shorter side of its window, and a rosette with many cells by the corners of its picture. In an upright window that is a square in the full app, over its cards, and Mini has all of the window. On the pages the square is a little smaller
// than the window is wide, on a phone 408 px of 430, and lower on a tablet, and every picture is as large as its page has room for it)
test('and in an upright window, both ways', () => {
  const size = [443, 771], pane = [443, 443], down = (771 - 443) / 2, spots = SPOTS.map(([x, y]) => [(x * pane[0]) / W, (y * pane[1]) / H]), views = VIEWS.filter(([sig, chart]) => ['peirce', 'mercator', 'riemann', 'plane'].includes(chart)).map((view) => wordsByLot(...view));
  assert.deepEqual(farOff(views, 0.1, (words) => {
    const S = full(words, { size: pane }), app = mini(press(S).miniAddress(), size);
    return Math.max(most(apart(S, app, spots, down)), most(apart(fromMini(app, pane), app, spots, down)));
  }), none(views));
});
test('beside the toolbar here a round picture has the room that it has beside the card there, in every wide window', () => {
  const css = readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), wide = /@media \(min-width: (\d+)px\) and \(min-aspect-ratio: 6\/5\) and \(min-height: (\d+)px\) \{\s*html\.bleed:not\(\.toy\) \{ --col: clamp\((\d+)px, min\((\d+)vw, (\d+)vw - (\d+)vh\), (\d+)px\)/;
  const [, across, high, least, part, half, less, most] = css.match(wide).map(Number), sizes = [...DEVICES.map(({ viewport }) => [viewport.width, viewport.height]), [1200, 800], [1000, 700], [2560, 1080]].filter(([w, h]) => w >= across && h >= high && w / h >= 1.2);
  assert.ok(sizes.length > 7);
  for (const [w, h] of sizes) assert.ok(Math.abs(cardIn(w, h) - clamp(Math.min(part * w, half * w - less * h) / 100, least, most)) < 1e-9, `${w} by ${h}: ${cardIn(w, h)}`);
});

// (its own words for the camera mean what they meant: a view radius is 0.47 of the window's shorter side at a zoom of 1)
test('Orbiflow Mini opens its own links as it did', () => {
  const frame = [0.8, -0.6, 0, 0.6, 0.8, 0, 0, 0, 1], unit = 0.47 * H;
  const views = VIEWS.map(([sig, chart], i) => { const zoom = [1, 2.75][i % 2]; return { sig, chart: shownAs(sig, chart), zoom, toString: () => `${sig} ${chart} ${zoom}` }; });
  assert.deepEqual(farOff(views, 1e-9, ({ sig, chart, zoom }) => {
    const { state, eye } = mini(`#k=${sig}&chart=${chart}&camera=${[zoom, 0.1, -0.2, ...frame, 0, 0, 1, 1].join('_')}`), { center, radius, matrix } = eye.view();
    return state.chart.id === chart ? Math.max(...[radius / unit - zoom, (center[0] - W / 2) / unit - 0.1, (center[1] - H / 2) / unit + 0.2, ...matrix.map((x, i) => x - frame[i])].map(Math.abs)) : Infinity;
  }), none(views));
});

// Until Wed 30 Dec 2026 an address that says nothing of a zoom opened a flat plane 0.85 times (2222) to 2.9 times (∗632) as large in Mini as in the full app, and a rosette's 1.8 times. Asked whether Mini should match: "yes to all", typed that morning.
// And of a ball it opened the stereographic map 1.5 times, Peirce's squares 1.2 times and, in an upright window, Mercator's map 1.3 times as large. An hour later: "yes they should match, but maybe match full to the mini instead. Mini is meant to be a cleaner slate".
test('an address that says nothing of a zoom opens as large in Mini as in the full app, in every window, and so does every chart after it', () => {
  // By the full app's own numbers, px to a unit of its plane: a view radius of Mini has 2.35 of them on a strip, and 1.65 on a rosette's.
  const flat = [...WALLPAPERS, ...strips, '.', '*.', '2.', '*6.', '*7.', '.12.', '.13.', '*.20.'], units = { strip: 2.35, rosette: 1.65 };
  for (const [size, pane] of [[SIZE], [[1376, 894]], [[430, 932], [430, 430]], [[820, 1180], [820, 820]]]) assert.deepEqual(farOff(flat, 1e-9, (sig) => {
    const { state, eye } = mini('#k=' + sig, size);
    return Math.abs(eye.view().radius / (units[state.scene.figure] ?? 1) / full('k=' + sig, { size: pane ?? size }).disc.scaleE - 1);
  }), none(flat), `${size}`);
  // Every surface, and each of its charts taken after the last one, as main.js has them beside the toolbar. A view that stands as it opens here opens there by "Full" as it opens there, which is a zoom of 1 inside of that page. (Of a ball its load is asked, for its maps tell a zoom by another
  // size than they open with. Of the others what the link says is enough: that is held to the picture above)
  const sigs = [...new Set([...catalog, ...KINDS.flatMap(([sigs]) => sigs), ...flat])], square = ([w, h]) => (w < 1.2 * h ? [w, w] : [w, h]);
  const off = (app, size) => Math.abs((app.state.scene.kind === 'S' && !app.state.scene.figure ? fromMini(app, square(size)).page.view.patZoom : new URLSearchParams(new URL(app.fullAddress()).hash.slice(1)).get('z') ?? 1) - 1) + (app.eye.pose().pan.some(Boolean) ? 1 : 0);
  for (const size of [SIZE, [1325, 1082], [430, 932]]) assert.deepEqual(farOff(sigs, 1e-6, (sig) => {
    const app = mini('#k=' + sig, size), { charts } = app.state;
    app.eye.resize(size[0] < 1.2 * size[1] ? 0 : cardIn(...size)); app.open();
    return Math.max(...[...charts, charts[0]].map(({ id }) => { app.change({ chart: id }); return off(app, size); }));
  }), none(sigs), `${size}`);
  // … and so does the key that brings a surface home, whatever a hand has done.
  for (const words of ['k=*632', 'k=2222', 'k=5.', 'k=ii', 'k=3333&chart=band']) { const app = mini('#' + words), { zoom } = app.eye.view(); app.eye.zoom(1.7); app.step(); assert.notEqual(app.eye.view().zoom, zoom); app.reset(); assert.equal(app.eye.view().zoom, zoom, words); }
});

// (With the place said, and without: until that day an address with a place and no zoom opened in Mini at the full app's size of before. And on Mercator's map the full app had the ball with its axis upright, where Mini has it as on the globe. Shown the two side by side that evening: "I like the mini
// choice, make it backport the Mini choice back to full")
test('an address that names a map of a ball opens the same picture in both apps, px on px, on every ball and at each of his screens', () => {
  const balls = [...new Set([...catalog.filter((sig) => surface(sig).kind === 'S' && !surface(sig).figure), 'x', '3*2', '*225', '7x', '22(13)', '(12)(12)'])];
  for (const { id, viewport: { width: w, height: h } } of [...DEVICES, { id: 'the laptop, his own window', viewport: { width: W, height: H } }, { id: 'the iPad, upright', viewport: { width: 1032, height: 1290 } }, { id: 'the phone on its side', viewport: { width: 923, height: 412 } }]) {
    // (in an upright window the full app has its picture in a square over its cards, and Mini has its own in the middle of the window)
    const pane = w < 1.2 * h ? [w, w] : [w, h], down = (h - pane[1]) / 2, spots = SPOTS.map(([x, y]) => [(x * pane[0]) / W, (y * pane[1]) / H]);
    const views = balls.flatMap((sig) => ['globe', 'stereo', 'peirce', 'mercator', 'projdisc'].filter((chart) => has(sig, chart)).flatMap((chart) => [`k=${sig}&chart=${chart}`, `k=${sig}&chart=${chart}&bare`]));
    assert.deepEqual(farOff(views, 0.1, (view) => { const words = view.replace('&bare', ''), S = full(words, { size: pane }); return most(apart(S, mini(`#${words}${words === view ? '&v=' + viewToken(S.m) : ''}`, [w, h]), spots, down)); }), none(views), id);
  }
});

/** A view of Mini as a hand leaves it. */
function movedByHand(sig, chart, more = '') {
  const app = mini(`#k=${sig}&chart=${chart}&paused=1${more}`), { state, eye, step } = app, { scene } = state, { G } = state.chart.ball ?? scene, strip = scene.figure === 'strip', lone = scene.figure === 'rosette' && !state.chart.ball;
  for (const _ of range(3)) {
    const [far, way, turn] = [strip ? 4 * roll() : 0.8 * roll(), strip ? 0 : 6 * roll(), strip || state.chart.level ? 0 : some(2)];
    if (lone) eye.turn([0, 0, 1], turn); else eye.transform((t) => mul(G.slide(t * far, way), rotation(t * turn)), 'drag');
    if (state.chart.pans) eye.shift(some(300), some(200), 'drag');
    eye.zoom(0.6 + 1.3 * roll(), [W / 2 + some(700), H / 2 + some(350)]);
    step();
  }
  return app;
}
/** Where the two are to be alike after "Full": all over the window. Only in its middle where Mini stands nearer or farther than the full app goes, and in a band, which has no place in the full app's pane: what stood in the middle stays there, as large. */
function alike(S, app, chart) {
  const asked = new URLSearchParams(new URL(app.fullAddress()).hash.slice(1)).get('z') ?? 1;
  return chart === 'band' || Math.abs(S.page.view.patZoom / asked - 1) > 1e-6 ? [[W / 2, H / 2]] : SPOTS;
}
test('"Full" opens a view of Mini as large as it was and at the same place, and ten times there and back nothing wanders', () => {
  const list = VIEWS.map((view, i) => { const app = i % 3 ? movedByHand(...view) : mini(`#k=${view[0]}&chart=${view[1]}`); return { app, chart: view[1], toString: () => app.link() }; });
  assert.deepEqual(farOff(list, 0.5, ({ app, chart }) => { const S = fromMini(app); return most(apart(S, app, alike(S, app, chart))); }), none(list));
  const few = list.filter((_, i) => i % 9 === 1);
  assert.deepEqual(farOff(few, 0.5, ({ app }) => { const S = fromMini(app); let now = app; for (const _ of range(10)) now = mini(press(fromMini(now)).miniAddress()); return most(apart(S, now)); }), none(few));
});

// (over every print but the Jets the full app has them on where an address says nothing)
test('"Full" shows the marks of the group where Mini has them on, and only there', () => {
  for (const print of prints.map(({ id }) => id)) for (const on of [false, true]) assert.equal(fromMini(mini(`#k=*442&print=${print}&marks=${+on}`)).page.choice.marksHis, on, print);
});

// Three links that the page made past 16 times (test/open-from-link.test.js) and two bands, nearer still, and views of Mini nearer than a flat or a round chart of the full app goes. (There a strip's line and a rosette's point stay in the pane, disc.js,
// mostOut: from five times on, what lies far beside them is not kept.)
test('nearer than the other app goes the middle of the window stays in the middle, and past 16 times the whole view stays as it was', () => {
  const deep = [
    'k=4444&v=1_-3.1340995548_0.3561310658_2.9390040386&lz=3.778713&dr=26.015105&da=-0.77953&dm=1.043813_0.206747_-0.363716_-10.171838_16.819773_19.63087_-10.176238_16.791292_19.659688',
    'k=222222&v=1_3.0265626139_1.2639725321_-0.9781781777&lz=3.303304&dr=10.571945&da=-0.589595&dm=-0.965104_-1.638757_-1.617699_12.178836_6.349954_13.698393_12.176021_6.481314_13.829784',
    'k=ooo&v=3_0.6473693969_0.4288017878_-0.214303565&lz=3.778713&dr=26.015105&da=-0.77953&dm=0.980449_-0.403813_0.352627_16.781633_18.773746_25.161016_16.780479_18.751442_25.183349',
    'k=*642&chart=band&v=0_1.2_0.7_2&z=40', 'k=23i&chart=band&v=0_-2_0.4_0.3&z=22',
  ], nearer = deep.map((words) => words.replace(/lz=[^&]*/, 'lz=5.7').replace(/&z=.*/, '&z=300'));
  assert.deepEqual(farOff(deep, 1, (words) => { const S = full(words); return most(apart(S, mini(press(S).miniAddress()))); }), none(deep));
  assert.deepEqual(farOff(nearer, 0.1, (words) => { const S = full(words); return most(apart(S, mini(press(S).miniAddress()), [[W / 2, H / 2]])); }), none(nearer));
  const near = VIEWS.filter(([sig, chart]) => surface(sig).kind !== 'H' && !['strip', 'ring'].includes(shownAs(sig, chart)) && !(chart === 'plane' && surface(sig).figure)).map(([sig, chart]) => {
    const app = mini(`#k=${sig}&chart=${chart}&paused=1`);
    app.eye.zoom(30, [W / 2 + some(300), H / 2 + some(300)]); app.step();
    return { app, toString: () => app.link() };
  });
  assert.deepEqual(farOff(near, 0.5, ({ app }) => most(apart(fromMini(app), app, [[W / 2, H / 2]]))), none(near));
});

// ---- the inks and the clock

/** At how many of these px the two have another ink, another time or another way of it. */
function otherInks({ disc, m }, { state, eye }, spots = SPOTS) {
  const { chart, scene, tc } = state, { G } = scene, view = eye.view(), plan = planOf(m), T = m.kind === 'H' ? tcViewInto(plan, picToPieceRaw(m, plan.base), m.st) : standing(m);
  return spots.filter((spot) => {
    const z = through(view, spot), p = chart.edge(z) > 0.01 && disc.toPoint(...spot)?.p;
    if (!p) return false;
    const there = plan.vals[tcLocate(plan, apply(T, p.length === 2 ? [...p, 1] : p)).vi], [ink, late, way] = fold(scene, tc, { matrix: mul(view.matrix, G.lift(chart.toModel(z, view.ball))), copy: view.copy }).copy;
    return way !== valDir(there) || [ink - there.p[0] / tc.n, late - valTime(there, tc.m, 0)].some((off) => Math.abs(off - Math.round(off)) > 1e-6);
  }).length;
}
/** Colours and times by lot that some wall of the surface shifts. */
function lawByLot(scene) {
  for (;;) {
    const [n, m] = [2, 3].map((most) => 1 + Math.floor(1.99 * most * roll())), column = (k) => scene.generators.map(() => Math.floor(k * roll()));
    try { const tc = assign(scene, { n, m, col: column(n), time: column(m), rev: column(m > 1 ? 2 : 1) }); if (tc.shifts.some(([ink, late, way]) => ink || late || way < 0)) return tc.token; } catch { /* the surface allows no such */ }
  }
}
test('the inks and the clock go along both ways, from a view that a hand has taken over walls that shift them', () => {
  const views = [['*632', 'plane'], ['442', 'plane'], ['xx', 'proj'], ['22*', 'riemann'], ['*22i', 'ring'], ['i*', 'plane'], ['*532', 'globe'], ['332', 'peirce'], ['2*2', 'stereo'], ['*642', 'disc'], ['3333', 'disc'], ['oo', 'log'], ['23x', 'disc'], ['*2223', 'band'], ['f*', 'disc'], ['23i', 'log']]
    .flatMap((view) => [view, view]).map(([sig, chart]) => { const tc = lawByLot(surface(sig)); return { sig, chart, tc, toString: () => `${sig} ${chart} ${tc}` }; });
  const M = ({ sig, chart, tc }) => {
    const S = full(`${wordsByLot(sig, chart)}&tc=${tc}`), { m } = S;
    if (m.kind === 'H') for (const _ of range(4)) { const way = 6 * roll(); shift(m, mul(mul(rotation(way), spaces.H.slide(0.9)), rotation(-way))); settle(m); }
    return otherInks(S, mini(press(S).miniAddress()));
  };
  assert.deepEqual(farOff(views, 0, M), none(views));
  assert.deepEqual(farOff(views, 0, ({ sig, chart, tc }) => {
    const app = movedByHand(sig, chart, `&tc=${tc}`), S = fromMini(app);
    return otherInks(S, app, alike(S, app, chart)) + otherInks(S, mini(press(S).miniAddress()));
  }), none(views));
});

// ---- Play

/** Where the picture went in the middle from one view to a later one: right, up and round, of length one. */
function wentFrom(was, now, k) { const by = mul(now, inv(was)); return unit([(by[2] - k * by[6]) / (k ? 2 : 1), (by[5] - k * by[7]) / (k ? 2 : 1), (by[3] - by[1]) / 2]); }
const apartWays = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
/** Where Mini's picture goes, and that of the full app, over a few frames in which it stays on one tile. */
function goesHere({ state, eye, step }) {
  for (;;) { const was = eye.pose(); step(4); const now = eye.pose(); if (now.copy === was.copy) return wentFrom(inv(was.matrix), inv(now.matrix), state.scene.G.curvature); }
}
function goesThere({ m, run }) {
  for (;;) { const { root, view } = m.st, was = view.slice(); run(4); if (m.st.root === root) return wentFrom(was, m.st.view, { S: 1, E: 0, H: -1 }[m.kind]); }
}
test('a named way of Play goes on along the same copy of its line, in the other app and in Mini\'s own link', () => {
  const ways = ['*632', '442', 'xx', '*532', '332', '2*2', '*642', '3333', '23x', '*2223'].flatMap((sig) => surface(sig).paths.map(({ id }) => ({ sig, id, toString: () => `${sig} ${id}` })).filter(({ id }) => id !== 'spin' || surface(sig).kind === 'S'));
  const byHand = () => [0.9 * roll(), 6 * roll(), 2 * roll()];
  /** The full app's Play at an address. */
  const goesFrom = (words) => {
    const q = new URLSearchParams(words), rig = createPlayRig(q.get('k')), { st } = readModel('#' + words);
    Object.assign(rig.m.st, { root: st.root, view: st.view }); refreshView(rig.m);
    rig.ctrl.setPath(pathOf((key) => q.get(key)), true); rig.ctrl.goOn(true); rig.run(2);
    return rig;
  };
  const views = ways.map((way) => {
    const app = mini(`#k=${way.sig}&play=1&dir=${way.id}`), { eye, state, step } = app, { G } = state.scene, [far, to, turn] = byHand();
    eye.transform((t) => mul(G.slide(t * far, to), rotation(t * turn)), 'drag'); step(80);
    return { ...way, app, link: app.link(), words: new URL(app.fullAddress()).hash.slice(1) };
  }), goes = new Map(views.map((view) => [view, goesHere(view.app)]));
  assert.deepEqual(farOff(views, 0.02, (view) => { const again = mini(view.link); again.step(1); return apartWays(goesHere(again), goes.get(view)); }), none(views), 'its own link');
  assert.deepEqual(farOff(views, 0.02, (view) => apartWays(goesThere(goesFrom(view.words)), goes.get(view))), none(views), '"Full"');
  // (and the list there has that name lit, but for Spin, which a hand has taken off the middle of the view: play-carry.js, dirNow)
  assert.deepEqual(views.filter(({ id, words }) => (goesFrom(words).ctrl.getPath().dir === id) !== (id !== 'spin')).map(String), [], 'the name');
  assert.deepEqual(farOff(views, 0.02, ({ sig, id }) => {
    const rig = createPlayRig(sig), { m, ctrl, run } = rig, [far, to, turn] = byHand(), { G } = surface(sig);
    ctrl.setPath({ rate: 1, dir: id }, true); ctrl.goOn(true); run(20);
    ctrl.handOnPlay();
    for (const _ of range(4)) { const by = mul(G.slide(far / 4, to), rotation(turn / 4)); if (m.kind === 'H') { shift(m, by); settle(m); ctrl.ride(by); } else { m.st.view = mul(by, m.st.view); refreshView(m); } }
    run(90);
    const S = full(`${surfaceWords(m)}&print=jets&v=${viewToken(m)}&play=1&dir=${id}`), app = mini(press(S, ctrl).miniAddress()), way = goesThere(rig);
    app.step(1);
    return apartWays(goesHere(app), way);
  }), none(views), 'M');
  // (an address tells it for the first ride. A hand that has moved the picture before that has put it elsewhere)
  const [told, put, bare] = [[true, false], [true, true], [false, false]].map(([says, hand]) => {
    const { ctrl } = createPlayRig('*642');
    ctrl.setPath({ rate: 1, dir: 'mirror.1', ...(says ? { way: unit([0.5, 0.4, 0.3]) } : null) }, true); if (hand) ctrl.handOnPlay(); ctrl.goOn(true);
    return ctrl.wayNow();
  });
  assert.ok(apartWays(told, unit([0.5, 0.4, 0.3])) < 1e-6 && apartWays(told, bare) > 0.1 && apartWays(put, bare) < 1e-9, JSON.stringify([told, put, bare]));
});

/** The full app's own Play has gone from an address for so many frames. */
function playing(words, frames = 20) { const S = full(words, { plays: true }); S.parts.play.takeUp({}); S.frames(frames); return S; }
/** Where the place in the middle of the window goes in the next frame, right and up: there, and here in one that stays on its tile. */
function goesOnThere(S) { const at = S.hold([W / 2, H / 2]); S.frames(1); const [x, y] = at(); return [x - W / 2, H / 2 - y]; }
function goesOnHere({ state: { chart, scene: { G } }, eye, step }) {
  for (;;) {
    const was = eye.view(), there = apply(was.matrix, chart.toModel(through(was, [W / 2, H / 2]), was.ball)); step(1); const now = eye.view();
    if (now.copy === was.copy) { const [x, y] = onScreen(now, chart.fromModel(apply(G.inverse(now.matrix), there), now.ball)); return [x - W / 2, H / 2 - y]; }
  }
}
/** By how many degrees the one goes beside the other. */
const beside = (a, b) => angleBetween(bearingOf(a), bearingOf(b));
const idsOf = (sig) => surface(sig).paths.map(({ id }) => id).filter((id) => id !== 'spin' || surface(sig).kind === 'S');
/** A stroke of so many px any way from the middle; and the hand stays at its end, or it is a flick. → which way, right and up */
function stroke(S, px, stays) { const to = 6 * roll(), [x, y] = [Math.cos(to), Math.sin(to)]; along(S, line([W / 2, H / 2], [W / 2 + px * x, H / 2 + px * y], 8), { type: 'mouse', stay: stays ? 20 : 0 })(); return [x, -y]; }

const by = (sigs, more, how) => sigs.flatMap((sig) => idsOf(sig).map((id) => ({ words: `k=${sig}&dir=${id}${more}`, how, toString: () => `${sig} ${id}${more}, ${how}` })));
// (a flick turns Play into its own way, and the path says the angle of that: play-swipe.js, and play-carry.js, dirNow. Until Thu 31 Dec 2026 it kept the name that it had)
test('M goes on the way that Play goes: after a flick, where nobody has aimed it, on Riemann\'s sphere and past 16 times', () => {
  const views = [
    ...by(['*632', '442', '*532', '*642', '3333', '23i', '*22i', '22i', 'ii'], '', 'a flick'), ...by(['*642', '*532'], '', 'the flick itself'), ...by(['442', '*632', 'xx'], '&chart=riemann', 'a stroke'), ...by(['*642', '23i'], '&z=30&pan=14_-6', 'a stroke'), ...by(['3333'], '&chart=band&z=30', 'a stroke'),
    ...['*532', '332', '*642', '3333', '23i', 'oo'].map((sig) => ({ words: 'k=' + sig, how: 'nothing', toString: () => sig + ', nobody aimed it' })),
  ];
  assert.deepEqual(farOff(views, 3, ({ words, how }) => {
    const S = playing(words + '&print=jets&play=1');
    const thrown = how === 'nothing' ? null : stroke(S, how === 'a stroke' ? 90 : 60, how === 'a stroke'); S.frames({ 'a flick': 240, 'a stroke': 40 }[how] ?? 3);
    const app = mini(press(S, S.parts.play).miniAddress());
    app.step(1);
    // (pressed while the picture still runs on from the hand, it goes the hand's way, as Play will)
    return beside(goesOnHere(app), how === 'the flick itself' ? thrown : goesOnThere(S));
  }), none(views));
});

// (a flick in Mini turns Play into its own way by an angle, `dir=37`, which on a flat surface means the nearest closed line here: up to twenty degrees beside it. And from a plane or a band of Mini's that is zoomed about a place the view is told in another
// frame than it has there: a way told in the old one led round a place that is no center of the pattern)
test('and "Full" goes on the way that Mini goes: from a view that is zoomed about a place, by an angle, round a cusp, on Riemann\'s sphere and past 16 times', () => {
  const views = [
    ...by(['442', '*632', '23i', '*22i', '*iii'], '', 1.6), ...by(['3333', '*642'], '&chart=band', 1.6), ...by(['442', '*632', 'xx'], '&chart=riemann', 1), ...by(['*642', '23i'], '', 30), ...by(['3333'], '&chart=band', 30),
    ...['442', '*632', '2222', 'o', '442&chart=riemann', '*532', '*642'].map((sig) => ({ words: `k=${sig}&dir=37`, how: 1.6, toString: () => sig + ' by an angle' })),
  ];
  assert.deepEqual(farOff(views, 3, ({ words, how }) => {
    // (a ball that lies over a plane is turned by a hand, and the plane under it as long as that is flat)
    const [, chart] = words.match(/&chart=(riemann)/) ?? [], app = mini(`#${words.replace('&chart=riemann', '')}&play=1`), { eye, state, step } = app, { G } = state.scene, [far, to, turn] = [0.8 * roll(), 6 * roll(), 2 * roll()];
    eye.transform((t) => (state.chart.level ? G.slide(t * far, 0) : mul(G.slide(t * far, to), rotation(t * turn))), 'drag');
    if (how > 1) eye.zoom(how, [W / 2 + some(700), H / 2 + some(400)]); step(60);
    if (chart) { app.change({ chart }); eye.transform((t) => mul(state.chart.ball.G.slide(t * far, to), rotation(t * turn)), 'drag'); step(60); }
    return beside(goesOnThere(playing(new URL(app.fullAddress()).hash.slice(1), 40)), goesOnHere(app));
  }), none(views));
});
