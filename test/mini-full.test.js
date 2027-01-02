// Orbiflow Mini beside what stands outside its folder: the full app, whose links, inks and
// charts it shares, the collector that takes its reports, and its old addresses. What needs
// only Mini is in mini/test/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DEVICES } from '../tools/lib/devices.mjs';
import { CHARTS_OFFERED, chartGeom, project, unproject } from '../src/chart.js';
import { baseFluidDomain, picToDomMatrix, scrollLayoutDomain, tcSigOf } from '../src/fluid-domain.js';
import { resolveViscosityTuning } from '../src/fluid-quality.js';
import { CATALOG_TABS, famousTree, quickTrays } from '../src/famous.js';
import { LOOKS } from '../src/famous-signs.js';
import { peekOf, traysOf } from '../src/famous-trays.js';
import { JET_INKS, clockInk, tcInk } from '../src/ink-palette.js';
import { JET_LOOKS, turnedVelFade } from '../src/jet-look.js';
import { buildJets } from '../src/jets.js';
import { decode as readModel, featuresOf, refreshView } from '../src/model.js';
import { nearMirror } from '../src/nozzle.js';
import { scene as patternOf } from '../src/pattern.js';
import { printOf } from '../src/prints.js';
import { skinInk, skinPrint } from '../src/skin-print.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { radialStart, resetRadialParams, setRadialParam } from '../src/radial-chart.js';
import { COLORS, FRIEZE_INFO, WALLPAPER_INFO, parseSignature as fullSignature, sigTokenOf } from '../src/signature.js';
import { OWNER_DEVICE_IDS, SKIP_LOG_DISABLED_KEY, SKIP_LOG_MAX_ENTRIES } from '../src/skip-log-format.js';
import {
  PEIRCE_K,
  peirceToS2,
  projectSphere,
  sphereChartGeom,
  sphereChartsListed,
  unprojectSphere,
} from '../src/sphere-chart.js';
import { stepSphere, viewTokenSphere } from '../src/sphere.js';
import {
  EUCLID_FRIEZE_CHARTS,
  EUCLID_WALLPAPER_CHARTS,
  defaultRiemannView,
  euclidChartGeom,
  projectEuclid,
  unprojectEuclid,
} from '../src/euclid-chart.js';
import { cellScaleOf } from '../src/euclid-model.js';
import { ballOf, ballToken, decByDefault, lookOf } from '../src/page-address.js';
import { gapOf, invIso, valDir, valMul, valTime } from '../src/tc-group.js';
import { tcGens, tcLocate, tcPlan } from '../src/tc-kernel.js';
import { TC_PERIOD, tcClear, tcFresh, tcImages, tcParse, tcSet } from '../src/tc-store.js';
import { buildReproUrls, reproCliFor, rowToEpisode } from '../collector/src/stats-episodes.js';
import { normalizeIngestPayload } from '../collector/src/stats-ingest.js';
import { bags, catalog, tabs } from '../mini/catalog.js';
import { charts } from '../mini/charts.js';
import { PERIOD } from '../mini/clock.js';
import { identity } from '../mini/copies.js';
import { fold, homeOf } from '../mini/fold.js';
import { I3, ORIGIN, TAU, angleBetween, apply, compose, dot, inv, matDiff, mod, mul, placeOf, range, spaces, sum, times, total, transpose } from '../mini/math.js';
import { own } from '../mini/meter/screen.js';
import { COLORS as colors } from '../mini/palette.js';
import clocks from '../mini/prints/clocks.js';
import { flowGLSL } from '../mini/prints/jets/flow.js';
import { nozzles } from '../mini/prints/jets/nozzles.js';
import { withPage } from '../mini/prints/jets/page.js';
import pebbles from '../mini/prints/pebbles.js';
import quotient from '../mini/prints/quotient.js';
import { surface } from '../mini/surface.js';
import { parseSignature } from '../mini/surface/signature.js';
import { assign, openSizes } from '../mini/time-color.js';
import { decode, encode, fullLink } from '../mini/viewer/link.js';
import { update } from '../mini/viewer/state.js';
import {
  close,
  dice,
  github,
  jets,
  load,
  outlineOf,
  pieceAt,
  record,
  screens,
  space,
  stand,
  tick,
  visit,
} from '../mini/test/kit.js';
import { functionsOf } from '../mini/test/glsl.js';
import { bring, createPlayRig, kindsOf } from './support/play-rig.js';
import { trayFault } from './support/tray-says.js';

// The same surface as the full app reads it.
const reference = (sig, metric) => readModel(new URLSearchParams({ k: sig, ...metric }));
// The full app opens the surfaces of handles, cross-caps and plain mirrors on the middle of their tile since Sat 2 Jan
// 2027, and Mini on their first pair of pants, as before: what comes over is his to choose (AGENTS.md, "Orbiflow Mini").
const firstPair = { oo: '0_-1.5707963268_0.5554884231_1.5707963268', ooooooo: '11_-1.5707963268_1.0896514383_1.5707963268' };
// A rosette has a flat plane in the full app and that of a ball here. It has a test of its own.
const [rosettes, others] = [true, false].map((is) => catalog.filter((sig) => sig.endsWith('.') === is));
// Where the camera of a link stands in the full app, seen from Mini's own cell.
function standing(hash) {
  const model = readModel(hash),
    { M, Vi, view } = picToDomMatrix(model, baseFluidDomain(model));
  return M ?? Vi ?? inv(view);
}

test('the two apps have the same screens, period and symbols', () => {
  assert.deepEqual(
    screens,
    DEVICES.filter((d) => d.host === 'pages').map((d) => d.viewport),
  );
  assert.equal(PERIOD, TC_PERIOD);
  assert.deepEqual([SKIP_LOG_MAX_ENTRIES, SKIP_LOG_DISABLED_KEY], [40, 'orbiflow.skipLog.disabled']);
  assert.deepEqual(own, OWNER_DEVICE_IDS); // the Macs that listen to their screen
  for (const sig of catalog) {
    const { frieze, rosette } = fullSignature(sig);
    assert.equal(surface(sig).figure, frieze ? 'strip' : rosette ? 'rosette' : undefined, sig);
  }
  for (const { key, sig } of Object.values(FRIEZE_INFO))
    for (const text of [key, sig]) assert.equal(surface(text).sig, key);
  for (const sig of Object.keys(WALLPAPER_INFO)) assert.equal(surface(sig).kind, 'E', sig);
});

test('both apps write the name of a finite orbifold alike, and read it', () => {
  const families = ['NN', '*NN', 'N*', 'Nx', '22N', '*22N', '2*N'];
  const names = families.flatMap((name) => [2, 5, 9, 10, 23, 57, 99].map((n) => name.replaceAll('N', `(${n})`)));
  for (const text of [...names, '1', '*', 'x', '332', '3*2', '*332', '432', '*432', '532', '*532']) {
    const parsed = parseSignature(text);
    assert.deepEqual([parsed.kind, parsed.sig], ['S', sigTokenOf(fullSignature(text))], text);
    // 23∗ is another surface than (23)∗.
    assert.deepEqual(parseSignature(parsed.sig), parsed, text);
  }
});

test('what a tray of Mini is called is true of every surface that lies on it', () => {
  let said = 0;
  const rest = new Set();
  for (const { name, lines } of [...bags, ...tabs].flatMap(({ trays }) => trays))
    for (const sig of lines.split(/[ /]/).filter((text) => text !== '-')) {
      const fault = trayFault(name, sig);
      if (fault === null) { rest.add(name); continue; }
      said++;
      assert.equal(fault, '', `${sig} on "${name}"`);
    }
  assert.ok(said >= 90, `${said} surfaces asked`);
  // (what these say is for an eye to read, as those of the full app are: famous.test.js)
  assert.deepEqual([...rest], ['The icosahedron and the dodecahedron', 'The cube and the octahedron', 'The tetrahedron', 'Prisms', 'Antiprisms and rotoreflections', 'The pentagonal prism', 'Modular subgroups with cone points', 'Pillows with cusps', 'A handle with cusps',
    'Four cones of order 3 on a sphere', 'Quadrilaterals and pillows', 'A handle with mirrors or cone points', 'Brick, tennis ball, pillow and projective plane', 'Escher’s Circle Limits', 'Regular tilings', 'The triangles of Hurwitz, Bolza and Bring',
    'The modular surface and the ideal triangle', 'Closed surfaces, a punctured torus and a pillow']);
});

// The full app has a colored triangle group more, and since Sun 27 Dec 2026 ∗∗××, which he had
// asked for there. What it says of the others stands here in Mini's symbols, a dash where a place
// stays free.
test('the catalog has the bags, the trays and the tabs of the full app', () => {
  function read(text) {
    try {
      return { text: surface(text).sig };
    } catch ({ message }) {
      return { error: message };
    }
  }
  const { cats, entries } = famousTree(read);
  const symbol = (entry) => (entry?.live ? entry.text : '-');
  // Leave out ∗∗××, and the places at the end of a line.
  const linesOf = ({ lines }) =>
    lines.map((line) =>
      line
        .filter((entry) => entry?.id !== 'star-star-xx')
        .map(symbol)
        .join(' ')
        .replace(/( -)+$/, ''),
    );
  const mine = ({ lines }) => lines.split('/').map((line) => line.replace(/( -)+$/, ''));
  assert.deepEqual(cats.map((kind) => LOOKS[kind.id].hue), bags.map((bag) => bag.hue));
  for (const [i, kind] of cats.entries()) {
    const bag = bags[i];
    const few = peekOf(kind);
    const own = bag.few.split(' ').flatMap((sig, i) => (sig === '-' ? [] : [sig + bag.families[i]]));
    assert.deepEqual(few.map(({ entry, k }) => symbol(entry) + Math.min(3, k)), own);
    assert.deepEqual(
      bag.trays.map(mine),
      traysOf(kind).map((tray) =>
        tray.id === 'octagons' ? [linesOf(tray)[0], '238 248 288'] : linesOf(tray),
      ),
    );
  }
  for (const [i, tab] of CATALOG_TABS.entries()) {
    const trays = quickTrays(tab, entries);
    assert.equal(tab.hue, tabs[i].hue);
    assert.deepEqual(tabs[i].trays.map(mine), trays.map(linesOf));
    assert.deepEqual(
      tabs[i].trays.map((tray) => tray.hue),
      trays.map((tray) => tray.hue),
    );
  }
});

test('a link of the full app opens at the same place, and Full leads back to it', () => {
  const flatAndSpherical = others.filter((sig) => surface(sig).kind !== 'H');
  for (const hash of [
    ...flatAndSpherical.map((sig) => '#k=' + sig),
    '#k=*642&chart=log',
    '#k=oo&v=' + firstPair.oo,
    '#k=3333&p=01a.a23&c=2.63392_0_0&chart=log&v=1_-.25_1.14_1.49',
    '#k=23x&p=01a&c=2.4_0_1_x0&v=0_1.6312854294_0.3283567691_1.783246655_f',
    '#k=o&v=.25_-.5_.8',
    '#k=**&v=-1.680952_0.1167876_0',
    '#k=*532&v=0_0_0_1',
    '#k=*532&v=0_.6_0_.8',
  ]) {
    const { state, eye } = stand(hash);
    // Construct both models independently. Only the final camera matrices
    // should agree, even when their internal domains have different shapes.
    const pose = eye.pose();
    // Such a link may spell a length, with five decimals.
    close(pose.matrix, standing(hash), hash, /&c=/.test(hash) ? 1e-5 : undefined);
    const there = fullLink(state, { ...pose, zoom: 2, pan: [0.1, 0] }, new URL(github));
    const { hash: link } = new URL(there);
    if (state.scene.G.hand(pose.matrix) > 0) {
      close(standing(link), pose.matrix, link);
      assert.match(link, /&v=.*&z=2&pan=0.1_0/);
    }
    assert.doesNotMatch(link, /camera/);
    Object.assign(state, update(state, { dir: state.scene.paths[0].id }));
    eye.reset();
    assert.deepEqual(eye.pose().matrix, state.path.frame);
  }
});

test('Peirce covers neighbouring squares, the poles and their shared edges', () => {
  const chart = charts.find((c) => c.id === 'peirce');
  for (let i = -16; i <= 16; ++i)
    for (let j = -16; j <= 16; ++j) {
      const x = i / 6,
        y = j / 6;
      const p = chart.toModel([x, y]);
      close(p, peirceToS2(x * PEIRCE_K, y * PEIRCE_K), '', 4e-8);
      close(p, chart.toModel(chart.fromModel(p)), '', 4e-8);
    }
});

test('the perspectives and their order are those of the menu of the full app', () => {
  const ids = (sig) => load('#k=' + sig).charts.map((c) => c.id);
  assert.deepEqual(ids('*642'), CHARTS_OFFERED);
  // Mini has no inverted plane: that view came to the full app on Mon 28 Dec 2026, and what comes over to Mini is his to choose (AGENTS.md, "Orbiflow Mini").
  assert.deepEqual(ids('*442'), EUCLID_WALLPAPER_CHARTS.filter((id) => id !== 'inverted'));
  assert.equal(load('#k=*442&chart=inverted').chart.id, 'plane');
  // It calls the strip of a frieze a plane, and so may a link.
  assert.deepEqual(ids('*ii'), EUCLID_FRIEZE_CHARTS.map((id) => (id === 'plane' ? 'strip' : id)));
  assert.equal(load('#k=*ii&chart=plane').chart.id, 'strip');
  for (const [sig, kind] of [
    ['332', 'noncentro'],
    ['*532', 'centro'],
    ['2*3', 'centro'],
    ['1', 'noncentro'],
    ['x', 'centro'],
  ])
    assert.deepEqual(ids(sig), sphereChartsListed(kind), sig);
  // The charts that the full app keeps in its card open the first one here.
  assert.equal(load('#k=332&chart=lambert').chart.id, 'globe');
});

const places = [-0.6, -0.2, 0, 0.3, 0.7].flatMap((x) => [-0.55, -0.1, 0.25, 0.6].map((y) => [x, y]));
test('the maps of a ball are those of the full app', () => {
  for (const id of ['mercator', 'projdisc']) {
    const chart = charts.find((c) => c.id === id);
    const G = sphereChartGeom(id, 1000, 1000);
    const unit = id === 'mercator' ? G.S * 2.35 : G.Rpx;
    for (const [x, y] of places) {
      const p = chart.toModel([x, y]);
      const full = unprojectSphere(G, G.cx + x * unit, G.cy - y * unit).p;
      close(p, full, id, 1e-6);
      const [u, v] = projectSphere(G, full);
      close(chart.toModel([(u - G.cx) / unit, (G.cy - v) / unit]), p, id, 1e-6);
      close(chart.toModel(chart.fromModel(p)), p, id, 1e-6);
    }
  }
});

test('the two balls of a plane show as much of it as in the full app, however Riemann’s is turned', () => {
  // As it opens, with its far points in front, and some other way.
  const balls = [defaultRiemannView(), [1, 0, 0, 0, -1, 0, 0, 0, -1], spaces.S.matrixOf([0.3, -0.5, 0.7, 0.41], 1)];
  for (const sig of Object.keys(WALLPAPER_INFO))
    for (const [id, view] of [['proj'], ...balls.map((view) => ['riemann', view])]) {
      const { chart } = load(`#k=${sig}&chart=${id}`);
      const G = euclidChartGeom(id, 1000, 1000, { cellScale: cellScaleOf(reference(sig)), riemannView: view });
      const ball = view && transpose(G.riemannView);
      for (const [x, y] of places) {
        const p = chart.toModel([x, y], ball);
        close(p, unprojectEuclid(G, G.cx + x * G.Rpx, G.cy - y * G.Rpx).p, `${sig} ${id}`, 1e-6);
        const [u, v] = projectEuclid(G, p);
        close(chart.fromModel(p, ball), [(u - G.cx) / G.Rpx, (G.cy - v) / G.Rpx], `${sig} ${id}`, 1e-6);
      }
    }
});

test('a ball that a hand has turned in the one app stands so in the other', () => {
  const view = ballOf('-0.9679895_0.16645_0.0789551_0.1704607');
  for (const sig of ['*442', '632', '2222', 'o', '22x', '5.', '*3.', '.']) {
    const hash = `#k=${sig}&chart=riemann&v=${sig.endsWith('.') ? '3.2_3.2_.4' : '.3_-.2_.4'}&ball=${ballToken(view)}&z=1.5&pan=.2_-.1`;
    const { state, eye } = stand(hash);
    const { matrix, ball, zoom, pan } = eye.pose();
    close(ball, transpose(view), sig, 1e-6);
    close([zoom, ...pan], [1.5, 0.2, -0.1], sig);
    // Its own link holds that, and Full hands it back.
    const again = decode(encode(state, eye.pose())).camera;
    close([...again.ball, ...again.pose.matrix], [...ball, ...matrix], sig, 1e-9);
    const there = new URLSearchParams(new URL(fullLink(state, eye.pose(), new URL(github))).hash.slice(1));
    close(ballOf(there.get('ball')), view, sig, 1e-6);
    assert.deepEqual([there.get('z'), there.get('pan')], ['1.5', '0.2_-0.1'], sig);
    if (!sig.endsWith('.')) close(standing('#' + there), matrix, sig, 1e-6);
  }
});

// Many surfaces open there with the scissors on. Their card takes the picture aside, and Play does not go with them.
// Asked whether "Full" should open such a surface without, he said "yes" (typed, Wed 30 Dec 2026).
test('a view opens in the full app without the scissors, and one that plays goes on, on every surface of the catalog', () => {
  const opts = { prints: ['quotient'], eye0: {}, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  const withScissors = [];
  for (const sig of catalog) {
    for (const plays of [false, true]) {
      const { hash } = new URL(stand(`#k=${sig}&print=quotient&play=${+plays}`).fullAddress());
      const model = readModel(hash);
      const { go, dec } = lookOf(hash, model, opts);
      assert.deepEqual([go, dec], [plays, false], hash);
      // A link of before says nothing of them. Then they are off where it plays, and else as the surface opens there.
      const opened = decByDefault(model, false);
      assert.equal(lookOf(hash.replace('&dec=0', ''), model, opts).dec, opened && !plays, hash);
      if (opened && plays) withScissors.push(sig);
    }
  }
  assert.ok(withScissors.length > 9 && withScissors.includes('22x'), withScissors.join(' '));
  // Who has chosen a feature has the scissors on all the same.
  assert.ok(lookOf('#k=22x&s=f0&play=1', readModel('#k=22x'), opts).dec);
});

// How the picture has moved on the screen between two views, as a turn and a step across and up, of length one.
function moved(from, to, curvature) {
  const M = mul(to, inv(from));
  const [x, y] = curvature ? [M[2] - curvature * M[6], M[5] - curvature * M[7]] : [2 * M[2], 2 * M[5]];
  const all = [M[3] - M[1], x, y];
  return times(1 / Math.hypot(...all), all);
}
// His word of Tue 29 Dec 2026: "match full and mini behavior". Another copy of the line may be nearer there, and seven
// handles have other numbers.
test('by its name a way of Play takes the picture there where it takes it here', () => {
  const [same, against] = [[], []];
  let all = 0;
  for (const sig of catalog.filter((sig) => sig !== 'ooooooo')) {
    const { kind, G, paths } = surface(sig);
    // Also when nobody has chosen one, where both take the same line. Only on two surfaces they set out on it from
    // its two ends.
    for (const { id } of [...paths, ...(['222', '*23i'].includes(sig) ? [] : [{ id: '' }])]) {
      if (id === 'spin' && kind !== 'S') continue; // the full app has it on balls alone
      const { state, eye, step } = stand(`#k=${sig}&play=1&dir=${id}`);
      const there = () => readModel(new URL(fullLink(state, eye.pose(), new URL(github))).hash).st;
      step(60);
      const { root, view } = there();
      step(4);
      const later = there();
      const { m, ctrl, run } = createPlayRig(new URLSearchParams(encode(state).slice(1)).get('k'));
      Object.assign(m.st, { root, view: view.slice() });
      refreshView(m);
      ctrl.setPath({ rate: 1, dir: id || null }, true);
      assert.ok(ctrl.goOn(true), `${sig} ${id}`);
      run(60);
      const [place, before] = [m.st.root, m.st.view.slice()];
      run(4);
      if (later.root !== root || m.st.root !== place) continue; // over a wall
      const far = dot(moved(view, later.view, G.curvature), moved(before, m.st.view, G.curvature));
      all += id ? 1 : 0;
      if (id && far > 0.995) same.push(sig + ' ' + id);
      if (far < -0.995) against.push(sig + ' ' + (id || 'unasked'));
    }
  }
  assert.deepEqual(against, []);
  assert.ok(all > 400 && same.length > 0.9 * all, `${same.length} of ${all}`);
});

// QUEUE.md, item 72. In the full app a ball had the points of the compass alone until that day.
test('on a ball the dial of Play has the same dots in both apps, whichever way it is turned, and by one of them it goes the same way', () => {
  const roll = dice(13);
  const typed = ['(13)(13)', '*55', '3*', '5x', '7x', '22(13)', '*22(13)', '2*7', '223', '*225'];
  const balls = catalog.filter((sig) => surface(sig).kind === 'S' && !surface(sig).figure);
  let [dots, centers] = [0, 0];
  for (const sig of new Set([...balls, ...typed])) {
    const { m, ctrl } = createPlayRig(sig);
    // As it opens, turned anyhow, and with each kind of center in the middle.
    const opening = m.st.view.slice();
    const sides = range(5).map((i) => () => {
      m.st.view = opening.slice();
      if (i) stepSphere(m.st, ...range(3).map(() => 6 * roll() - 3));
    });
    const middles = kindsOf(m).map(({ id }) => () => {
      m.st.view = opening.slice();
      bring(m, kindsOf(m).find((kind) => kind.id === id).p);
    });
    for (const [i, turn] of [...sides, ...middles].entries()) {
      turn();
      ctrl.setPath({ rate: 1, dir: null }, true);
      const said = `${sig} ${i}`;
      const link = `#k=${sig}&v=${viewTokenSphere(m.st)}`;
      const mine = stand(link).play.ways().map(({ angle }) => angle);
      const { ticks, tickPoints } = ctrl.pathDial();
      const full = tickPoints.filter(({ line }) => line);
      assert.equal(full.length, mine.length, `${said}: ${mine} here, ${full.map(({ deg }) => deg)} there`);
      // And the compass beside them, where Mini has room for it (mini/ui/dial.js).
      const free = range(8).map((i) => 45 * i).filter((tick) => mine.every((way) => angleBetween(way, tick) > 9));
      assert.deepEqual(ticks, [...mine, ...free].sort((a, b) => a - b), said);
      // Mini tells them in whole degrees.
      for (const { angle } of full) assert.ok(mine.some((x) => angleBetween(x, angle) < 0.501), `${said}: ${angle}, ${mine}`);
      dots += full.length;
      if (i < sides.length || !full.length) continue;
      const { deg, angle } = full[i % full.length];
      const view = stand(`${link}&play=1&dir=${mine.find((x) => angleBetween(x, angle) < 0.501)}`);
      view.step(60);
      ctrl.setPath({ rate: 1, dir: deg }, true);
      ctrl.goOn(true);
      close([angleBetween(view.play.bearing(), angle), angleBetween(ctrl.playSummary().dirDeg, angle)], [0, 0], said, 0.06);
      ctrl.stopPlay();
      centers++;
    }
  }
  assert.ok(dots > 300 && centers > 20, `${dots} dots, and Play from ${centers} centers`);
});

// His “yes” of that day to the shortest line of a plane. It turns with the view, and either way of it takes the picture to
// the left when Play begins.
test('when nobody picked a way a plane slides along its shortest line, as in the full app, and so does the ball over it', () => {
  for (const sig of Object.keys(WALLPAPER_INFO))
    for (const view of ['', '&v=.31_-.22_.4', '&v=.1_.2_-1.3', '&v=.1_.2_2.9']) {
      const link = `#k=${sig}&play=1${view}`;
      const [on, over] = [link, link + '&chart=riemann'].map((link) => stand(link));
      const { hash } = new URL(on.fullAddress());
      const { m, ctrl, run } = createPlayRig(sig);
      Object.assign(m.st, { view: readModel(hash).st.view.slice() });
      refreshView(m);
      ctrl.setPath({ rate: 1, dir: null }, true);
      assert.ok(ctrl.goOn(true), sig);
      run(60);
      const before = m.st.view.slice();
      run(4);
      const [, x, y] = moved(before, m.st.view, 0);
      const angle = (on.play.bearing() * TAU) / 360;
      close([x, y], [Math.cos(angle), Math.sin(angle)], sig + view, 1e-3);
      assert.ok(x < 1e-6, sig + view);
      assert.equal(over.play.bearing(), on.play.bearing(), sig + view);
    }
});

test('the two charts of a strip are those of the full app, whatever the colors make of the ring', () => {
  for (const [tc, id, shown, copies] of [
    ['', 'strip', 'plane', 8],
    ['', 'ring', 'ring', 8],
    ['&tc=c3.1', 'ring', 'ring', 9],
    ['&tc=c5.1_t4.1', 'ring', 'ring', 20],
  ]) {
    const { chart } = load(`#k=ii&chart=${id}${tc}`);
    const G = euclidChartGeom(shown, 1000, 1000, { subtype: 'frieze', ringCopies: copies });
    for (const [x, y] of [-0.7, -0.4, 0.1, 0.5].flatMap((x) => [-0.6, -0.3, 0.2, 0.4].map((y) => [x, y]))) {
      if (chart.edge([x, y]) < 0) continue;
      const p = chart.toModel([x, y]);
      close(p, unprojectEuclid(G, G.cx + x * G.Rpx, G.cy - y * G.Rpx).p, id, 1e-6);
      const [u, v] = projectEuclid(G, p);
      close(chart.fromModel(p), [(u - G.cx) / G.Rpx, (G.cy - v) / G.Rpx], id, 1e-6);
    }
  }
});

test('the log-radial disc maps the screen as the full app does, on every surface', (t) => {
  t.after(resetRadialParams);
  for (const sig of ['*642', '3333', 'oo', 'oooooo', 'ff']) {
    const { state } = stand(`#k=${sig}&chart=log`);
    setRadialParam('log', radialStart('log', TAU * (state.scene.cost - 2)));
    for (const { viewport } of DEVICES) {
      const G = chartGeom('log', viewport.width, viewport.height);
      const { eye } = stand(`#k=${sig}&chart=log`, viewport);
      const { center, radius } = eye.view();
      assert.deepEqual(center, [G.cx, G.cy]);
      close(radius, G.Rpx);
      const q = state.chart.toModel([0.35, -0.4]);
      close(q, unproject(G, G.cx + 0.35 * G.Rpx, G.cy + 0.4 * G.Rpx).p, sig);
      const [u, v] = state.chart.fromModel(q);
      close([G.cx + u * G.Rpx, G.cy - v * G.Rpx], project(G, q));
      eye.reset({ zoom: 32, pan: [16, -8] });
      assert.equal(eye.pose().zoom, 8);
      assert.deepEqual(eye.pose().pan, [4, -2]);
    }
  }
});

test('saved assignments keep the same ordered generators wherever the old list was unambiguous', () => {
  // (and some that one may type, whose mirrors or half turns stand equally far)
  const typed = ['*88', '*22(10)', '*22(34)', '22(10)', '22(13)', '22(46)', '*3222', '*8222', '*2232', '*22(12)2', '2262'];
  for (const sig of [...others, ...typed]) {
    const scene = surface(sig);
    const domain = scrollLayoutDomain(reference(sig));
    const previous = tcGens(domain);
    if (sig === 'oooo') {
      // (since Tue 29 Dec 2026 as many, and the same ones but for two necks at the end: of those that are as good either app takes others, and no offset without a reversal moves a neck)
      assert.deepEqual([previous.length, scene.generators.length], [10, 10]);
      const same = scene.generators.map((g, i) => matDiff(g.matrix, previous[i].M) < 1e-4 * Math.max(...g.matrix.map(Math.abs)));
      assert.deepEqual(same, [...new Array(8).fill(true), false, false]);
      continue;
    }
    if (sig === 'ooooooo') {
      // (the full app's piece stands about another middle than Mini's cell since Fri 25 Dec 2026, when it became whole there too: its list is longer)
      assert.ok(previous.length > scene.generators.length, sig);
      assert.equal(scene.walls.length, 12 * sig.length - 6, sig);
      const token = 'c2.' + previous.map((_, i) => (i === 1 ? 1 : 0)).join('.');
      assert.throws(() => assign(scene, token), /generator list/);
      continue;
    }
    assert.equal(scene.generators.length, previous.length, sig);
    for (const [i, g] of scene.generators.entries()) {
      const scale = Math.max(...g.matrix.map(Math.abs));
      const hair = scene.kind === 'E' ? 1e-5 : 1e-9; // Mini's flat square has one side a hair longer
      assert.ok(matDiff(g.matrix, previous[i].M) < hair * scale, `${sig} ${g.name.label}`);
    }
  }
});

test('a cone or a corner of a ball or of a plane has the letter or the number that it has in the full app', () => {
  const balls = ['22(12)', '*22(12)', '(12)(12)', '*(12)(12)', '233', '*323', '342', '*253'];
  for (const sig of [...others.filter((sig) => surface(sig).kind !== 'H'), ...balls]) {
    const { G, sig: k, places, walls } = surface(sig);
    const model = reference(k);
    const cell = { G, walls };
    const { Vi, view } = picToDomMatrix(model, baseFluidDomain(model));
    const into = Vi ?? inv(view);
    const cones = patternOf(model, 4, { cache: false }).cones.filter((c) => !c.port);
    for (const [i, { label, point }] of places.filter((p) => p.order).entries()) {
      const at = (c) => placeOf(homeOf(cell, G.lift(G.norm(apply(into, c.p)))));
      const here = cones.filter((c) => matDiff(at(c), point) < 1e-4).map((c) => c.f);
      assert.ok(here.includes(i), `${sig}: ${label} is place ${i}, and ${here} in the full app`);
    }
  }
});

test('an assignment gives every feature the ink and the clock that it has in the full app', () => {
  const roll = dice(5);
  const some = (k, n) => range(k).map(() => Math.floor(n * roll()));
  for (const sig of others.filter((sig) => surface(sig).kind !== 'H')) {
    const scene = surface(sig);
    const { G, center, features, generators, walls } = scene;
    const model = reference(sig, sig === 'o' ? { e: '1.41421_0' } : {});
    // The cells around that of the middle.
    const tiles = [I3];
    for (const tile of tiles.length < 12 ? tiles : [])
      for (const { outward, what } of walls) {
        const next = mul(tile, outward);
        if (what.type !== 'rim' && tiles.length < 12 && !tiles.some((t) => matDiff(t, next) < 1e-6)) tiles.push(next);
      }
    let asked = 0;
    for (let i = 0; i < 200 && asked < 5; i++) {
      const [n, m, k] = [1 + Math.floor(4 * roll()), 1 + Math.floor(6 * roll()), generators.length];
      let tc;
      try {
        tc = assign(scene, { n, m, col: some(k, n), time: some(k, m), rev: some(k, m > 1 ? 2 : 1) });
      } catch {
        continue;
      }
      if (!tc.shifts.some(([shift, delay, way]) => shift || delay || way < 0)) continue;
      asked++;
      tcClear();
      tcSet({ ...tcFresh(), ...tcParse(tc.token), sig: tcSigOf(model) });
      const { tc: plan } = tcPlan(baseFluidDomain(model), tcSigOf(model), null, true);
      for (const tile of tiles)
        for (const { home } of features) {
          // A hair from the feature toward the middle of its cell, where only one copy is.
          const p = apply(tile, G.mix(placeOf(home), center, 0.02));
          const [ink, delay, way] = fold(scene, tc, { matrix: G.lift(p), copy: identity }).copy;
          const value = plan.vals[tcLocate(plan, p).vi];
          const off = [ink - value.p[0] / n, delay - valTime(value, m, 0)].map((x) => x - Math.round(x));
          close([...off, way], [0, 0, valDir(value)], `${sig} ${tc.token}`, 1e-6);
        }
    }
    // The turns of an icosahedron, for one, allow no assignment.
    assert.ok(asked || !openSizes(scene).length, sig);
  }
  tcClear();
});

test('a rosette has the names, the group, the inks and the view of the full app', () => {
  const roll = dice(11);
  const some = (k, n) => range(k).map(() => Math.floor(n * roll()));
  // The full app has its point at (3.2, 3.2) of a plane.
  const middle = [3.2, 3.2, 1];
  const linear = (m) => [m[0], m[1], m[3], m[4]];
  for (const sig of [...rosettes, '9.', '.12.', '*.10.']) {
    const scene = surface(sig);
    const { G, generators, places } = scene;
    const model = reference(sig);
    const domain = scrollLayoutDomain(model);
    const kinds = (list) => list.filter((f) => f.kind !== 'end').map(({ kind, order }) => [kind, order]);
    assert.deepEqual(kinds(places), kinds(featuresOf(model)), sig);
    assert.deepEqual(range(generators.length), tcGens(domain).map((_, i) => i), sig);
    for (const [i, { M }] of tcGens(domain).entries()) {
      close(linear(generators[i].matrix), linear(M), `${sig} ${i}`);
      close(apply(M, middle), middle, sig);
    }
    let asked = 0;
    for (let i = 0; generators.length && i < 200 && asked < 6; i++) {
      const [n, m, k] = [1 + Math.floor(5 * roll()), 1 + Math.floor(6 * roll()), generators.length];
      let tc;
      try {
        tc = assign(scene, { n, m, col: some(k, n), time: some(k, m), rev: some(k, m > 1 ? 2 : 1) });
      } catch {
        continue;
      }
      tcClear();
      tcSet({ ...tcFresh(), ...tcParse(tc.token), sig: tcSigOf(model) });
      const plan = tcPlan(domain, tcSigOf(model), null, true)?.tc;
      if (!plan) continue; // nothing is assigned
      asked++;
      for (let angle = 0.03; angle < 6.28; angle += 0.17) {
        const [x, y] = [Math.cos(angle), Math.sin(angle)];
        const frame = { matrix: G.lift(G.polar(1, angle)), copy: identity };
        const [ink, delay, way] = fold(scene, tc, frame).copy;
        const value = plan.vals[tcLocate(plan, [3.2 + x, 3.2 + y, 1]).vi];
        const off = [ink - value.p[0] / n, delay - valTime(value, m, 0)].map((x) => x - Math.round(x));
        close([...off, way], [0, 0, valDir(value)], `${sig} ${tc.token} ${angle}`, 1e-6);
      }
    }
    // Turned by a hand, it stands as far round in the full app, with its point in the middle.
    const { state, eye, step } = stand('#k=' + sig);
    eye.turn(ORIGIN, 0.7);
    step();
    const { view } = readModel(new URL(fullLink(state, eye.pose(), new URL(github))).hash).st;
    close(apply(view, middle), ORIGIN, sig);
    close(linear(view), linear(inv(eye.pose().matrix)), sig);
    const back = decode(encode(state, eye.pose())).camera;
    close(back.pose.matrix, eye.pose().matrix, sig);
  }
  tcClear();
});

test('walls agree with the original group metric, on every kind of surface', () => {
  for (const sig of ['*532', '*642', '*iii', 'oo', '3333', 'o']) {
    const { kind, center, G, walls } = surface(sig);
    for (const { outward, inward, normal, distance } of walls) {
      const other = apply(outward, center);
      close(inward, invIso(kind, outward), sig);
      close(2 * distance, gapOf(kind, center, other), sig);
      close(dot(normal, G.mix(center, other, 0.5)), 0, sig);
    }
  }
});

test('mirrors that turn time round keep their order across a fold, a saved camera and the next wall', () => {
  for (const [sig, token, chart] of [
    ['*33', 'c2.1.1_t3.r1.r2', 'globe'],
    ['**', 'c4.2.0.1_t6.r0.r1.3', 'plane'],
    ['*iii', 'c2.1.0.1_t3.r1.r2.0', 'disc'],
  ]) {
    const state = load(`#k=${sig}&chart=${chart}&tc=${token}`);
    const { scene, tc } = state;
    const { G, center, world, generators } = scene;
    const images = tcImages(tc, generators.length);
    const home = { zoom: 1, pan: [0, 0], copy: [0, 0, 1, 1] };
    const check = ({ copy: [shift, delay, way] }, expected) => {
      assert.equal(mod(Math.round(shift * tc.n), tc.n), expected.p[0], sig);
      assert.equal(way, valDir(expected), sig);
      const off = delay - valTime(expected, tc.m, 0);
      assert.ok(Math.abs(off - Math.round(off)) < 1e-8, sig);
    };
    for (const [i, j] of [
      [0, 1],
      [1, 0],
    ]) {
      const [A, B] = [generators[i].matrix, generators[j].matrix];
      const product = valMul(images[i], images[j], tc.m);
      assert.notDeepEqual(product, valMul(images[j], images[i], tc.m));
      check(fold(scene, tc, { ...home, matrix: compose(A, B, world) }), product);

      // Stop in A, reload, then cross B. Exactly on the mirror the camera stays in A.
      // Just beyond it the clock is A(B(time)), once only.
      const first = fold(scene, tc, { ...home, matrix: compose(A, world) });
      const saved = decode(encode(state, first)).camera.pose;
      check(saved, images[i]);
      for (const t of [0.49, 0.5, 0.51]) {
        const point = G.mix(center, apply(B, center), t);
        const next = fold(scene, tc, { ...saved, matrix: G.translate(ORIGIN, point) });
        check(next, t > 0.5 ? product : images[i]);
        assert.deepEqual(fold(scene, tc, next).copy, next.copy, sig);
      }
    }
  }
});

test('Jets and Clocks use Orbiflow’s inks, in its order for every color count', () => {
  for (const token of ['', 'c3.0.0.0', 't2.0.0.1']) {
    const { planes, slots, tones } = jets('#k=*642&tc=' + token).uniforms;
    const inks = JET_INKS.flatMap(({ a, b }) => [...a, ...b]);
    assert.deepEqual([planes, tones], [1, inks]);
    assert.ok(new Set(slots).size >= 3);
  }
  for (let n = 2; n <= 8; ++n) {
    const { uniforms, scene, tc } = jets(`#k=o&tc=c${n}.1.0`);
    const { clockInks } = clocks.uniforms(scene, tc);
    assert.equal(uniforms.planes, n);
    for (let i = 0; i < n; ++i) {
      const { a, b } = tcInk(n, i);
      assert.deepEqual(uniforms.tones.slice(6 * i, 6 * i + 6), [...a, ...b]);
      close(clockInks.slice(3 * i, 3 * i + 3), clockInk(n, i));
    }
  }
});

test('the flow of the Jets loses by the second what it loses in the full app, more of it where time turns round', () => {
  // His word of 28 December 2026: Mini "has not enough friction, which adds too many swirls".
  const { viscosity, curl, velFade: usual } = JET_LOOKS.glow;
  for (const [turned, fade] of [
    [false, usual],
    [true, turnedVelFade({})],
  ]) {
    const { velFade } = resolveViscosityTuning({ velFade: fade, curl, viscosity });
    const drag = Number(flowGLSL(turned).match(/DRAG = ([\d.]+),/)[1]);
    const lost = -60 * Math.log(velFade);
    assert.ok(Math.abs(drag - lost) < 0.005, `${turned}: ${drag}, ${lost}`);
  }
});

test('beside a mirror the ink of a jet stands where it does in the full app, at any size of the nozzles', () => {
  // How far the jets are from their mirrors, in their radii: at a corner, at a mirror by itself and in a row along one.
  for (const sig of ['*442', '*632', '*2222', '*642', '*2223', '*3333', '*532', '**', '22*', '*x', '***', '*']) {
    const model = reference(sig), s = withPage(surface(sig));
    const there = buildJets(model, baseFluidDomain(model)).jets.map(({ off = 0, radius }) => off / radius);
    const here = nozzles(s, assign(s)).filter(({ push }) => push).map(({ mirror: [ahead, aside, off], radius, usual }) => (radius > usual || (!ahead && !aside) ? null : off / radius));
    const [full, mini] = [there, here].map((list) => [...new Set(list.filter(Boolean).map((x) => x.toFixed(1)))].sort());
    assert.ok(mini.length > 0, sig);
    assert.deepEqual(mini.filter((x) => !full.includes(x)), [], `${sig}: ${mini} here, ${full} there`);
  }
  // And how much nearer the middle of its ink is than that.
  let code;
  jets('#k=*642', { made: (name, text) => name.startsWith('finish') && (code = text) });
  for (let size = 0.1; size < 1.01; size += 0.05) {
    const { fromNozzle } = functionsOf(code, { nozzle: size });
    const [, y] = fromNozzle([0, 0], [0, 1, 1]);
    assert.ok(Math.abs(1 - y - nearMirror(size)) < 1e-12, `a nozzle of ${size} stands ${1 - y} as far off here, and ${nearMirror(size)} there`);
  }
});

test('Pebbles use Orbiflow’s colors', () => assert.deepEqual(colors, COLORS));

test('the stones of Pebbles are as large as those of the full app', () => {
  // How far an outline is from its own middle, on average.
  function sizeOf(G, outline) {
    const middle = G.norm(outline.reduce(sum));
    return total(outline.map((p) => G.dist(p, middle))) / outline.length;
  }
  // Not where the full app fills bands, along lines and at a neck, nor on a ball with poles alone.
  const others = ['*22', '*33', '22', '33', '22*i', '333*i'];
  let count = 0;
  for (const sig of catalog.filter((sig) => !others.includes(sig))) {
    const scene = surface(sig);
    const { G, features } = scene;
    if (!features.every((f) => f.order)) continue;
    const model = reference(sig);
    const printed = printOf(model, G.kind === 'H' ? {} : null, 'pebbles');
    const full = featuresOf(model)
      .map((f, i) => (Array.isArray(printed) ? printed[i] : printed[f.key])[1])
      .filter((rim) => !rim.open)
      .map((rim) => sizeOf(G, rim.map((p) => p.slice(0, 3))));
    const uniforms = pebbles.uniforms(scene);
    const own = features
      .filter((f) => f.order < Infinity)
      .map(({ home }) => sizeOf(G, outlineOf(scene, uniforms, home, 24).map((place) => placeOf(place))));
    const [a, b] = [full, own].map((sizes) => sizes.toSorted((x, y) => x - y));
    assert.equal(a.length, b.length, sig);
    a.forEach((size, i) => assert.ok(Math.abs(b[i] / size - 1) < 0.18, `${sig} ${size} ${b[i]}`));
    count += a.filter((size, i) => Math.abs(b[i] / size - 1) < 0.05).length;
  }
  assert.ok(count > 200, `${count} stones are within a twentieth of their size`);
});

test('Quotient is the picture of the full app on every surface of the catalog', () => {
  const tones = QUOTIENT_PALETTE.map((pair) =>
    pair.map((hex) => hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255)),
  );
  const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.01);
  for (const { 0: light, 1: deep } of QUOTIENT_PALETTE)
    for (const hex of [light, deep])
      assert.ok(quotient.glsl.includes(`vec3(${hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255)})`));
  // The strips along a waist end in the full app where its other prints do, and here at the rim.
  const typed = ['*44', '*55', '2*7', '2*(10)', '243', '*352', '244', '*424', '253'];
  for (const sig of [...others, ...typed].filter((sig) => !['ff', '22f'].includes(sig))) {
    const scene = surface(sig);
    const { G } = scene;
    const model = reference(sig, sig === 'o' ? { e: '1.41421_0' } : sig in firstPair ? { v: firstPair[sig] } : {});
    const rule = skinPrint(model, 'quotient');
    const { M, Vi, view } = picToDomMatrix(model, baseFluidDomain(model));
    // (the piece of ooooooo has another middle there: Mini's own camera stands at the same place)
    const camera = sig === 'ooooooo' ? stand('#k=' + sig).eye.pose().matrix : (M ?? Vi ?? inv(view));
    let same = 0;
    const count = 200;
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const far = { S: Math.acos(1 - 2 * u), E: 5 * Math.sqrt(u), H: 2 * Math.atanh(0.9 * Math.sqrt(u)) };
      const place = G.polar(far[G.kind], 2.399963 * i);
      if (scene.figure === 'strip') place[1] /= 5; // into the strip
      const { hue, side } = pieceAt(scene, homeOf(scene, compose(camera, G.lift(place))));
      const color = skinInk(rule, apply(inv(model.st.view), place));
      const [light, deep] = hue == null ? [[], []] : tones[hue];
      if (color[3] < 0.5 ? hue == null : near(side > 0 ? light : deep, color)) same++;
    }
    assert.ok(same > 0.99 * count, `${sig} ${same}`);
  }
});

test('the collector opens Orbiflow Mini for its tag and keeps the other viewer addresses', () => {
  const app = 'orbiflow-mini';
  for (const [url, host] of [
    [github, 'github-pages'],
    [space, 'spacesheep'],
  ]) {
    const log = visit(url);
    for (let n = 0; n < 60; n++) log.record(record(n + 1, (n + (n > 40)) * tick), 0.5 + n / 60);
    log.close();
    assert.equal(log.wire.length, 1);
    const result = normalizeIngestPayload(log.wire[0]);
    assert.ok(result.ok, result.error);
    const ep = rowToEpisode({ ...result.items[0].episode, id: 7 });
    assert.deepEqual([ep.page, ep.host, ep.skips, ep.frames], [app, host, 1, 60]);
    // It drops a name that it does not know, without a word.
    const [sent] = JSON.parse(log.wire[0]).episodes;
    const kept = { ...ep.diagnostics, ...ep };
    assert.deepEqual(Object.keys(sent).filter((name) => !(name in kept)), []);
    const { simRes, dyeRes, renderW, renderH, shutTaps } = ep.gpuMetrics;
    assert.deepEqual([simRes, dyeRes, renderW, renderH, shutTaps], [160, 640, 800, 600, 1]);
    // The collector keeps a zero for whatever is missing, and a reader would take it for a good
    // result. So every number of motion has to be there.
    const near = (key, value, from = ep) =>
      assert.ok(Math.abs(from[key] - value) < 0.05, key + ' ' + from[key]);
    for (const [key, value] of Object.entries({
      intervalP50Ms: tick,
      intervalP95Ms: tick,
      intervalWorstMs: 2 * tick,
      handoverUsualMs: 0.98,
      handoverMaxMs: 1.48,
      frameWorkUsualMs: 4,
      frameWorkMaxMs: 4,
      ghostStepPx: 8,
      mprtBlurPx: 8,
      scrollVelPx: 480,
    }))
      near(key, value);
    for (const key of ['gpuMsP50', 'gpuMsP95', 'gpuMsMax']) near(key, 9, ep.gpuMetrics);
    assert.equal(ep.reproUrls.githubPages, github + '#k=*642&print=jets&repro=7');
    assert.equal(
      ep.reproUrls.spacesheep,
      'https://spacesheep.dev/@yaroslavvb/' + app + '#k=%2A642&print=jets&repro=7',
    );
    assert.equal(reproCliFor(ep.page, ep.id), '');
  }
  // At 120 Hz a picture can be late by half its time. The causes still have to
  // add up to whole skips, or the collector drops them.
  const log = visit(github);
  for (let n = 0; n < 60; n++) {
    const now = n * tick,
      ms = n % 20 === 10 ? 20 : 9;
    log.record({ ...record(n + 1, now, 120), work: { ms, done: now + ms } });
  }
  log.close();
  const ep = rowToEpisode({ ...normalizeIngestPayload(log.wire[0]).items[0].episode, id: 8 });
  assert.deepEqual([ep.skips, ep.causes, ep.lostPictures], [2, { gpu: 2 }, 1.5]);
  assert.equal(buildReproUrls({ app: 'orbiflow' }).githubPages, 'https://yaroslavvb.github.io/orbiflow/');
  assert.match(buildReproUrls({ app: 'cut' }).githubPages, /fenchel-nielsen-cut/);
});

test('the addresses of Minimal Slow lead to Orbiflow Mini and take the view along', () => {
  for (const [name, to] of [
    ['index.html', 'orbiflow-mini/'],
    ['classic.html', 'orbiflow-mini/classic.html'],
  ]) {
    const old = new URL('../docs/orbiflow-minimal-slow/' + name, import.meta.url),
      page = readFileSync(old, 'utf8');
    let next;
    const location = {
      search: '?debug=1',
      hash: '#k=*642&print=jets',
      replace: (url) => (next = new URL(url, old)),
    };
    new Function('location', /<script>(.*)<\/script>/.exec(page)[1])(location);
    assert.equal(next.href, new URL('../docs/' + to, import.meta.url).href + '?debug=1#k=*642&print=jets');
    assert.ok(existsSync(new URL(next.pathname, next)), name);
  }
});
