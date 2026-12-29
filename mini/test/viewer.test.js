// viewer.js and its folder. A link, the view that it describes and what changes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { PERIOD } from '../clock.js';
import { mod } from '../math.js';
import { prints } from '../prints.js';
import { viewer } from '../viewer.js';
import { decode, encode, fullLink } from '../viewer/link.js';
import { update } from '../viewer/state.js';
import { close, load, stand } from './kit.js';

// Spacesheep takes an address into its own bar only when it is made of these, and there a view
// is copied from.
const plain = /^#[\w.=%&/-]*$/;

test('every surface of the catalog can be linked, revisited and seen in every print and chart', () => {
  for (const sig of catalog) {
    const state = load('#k=' + sig);
    const { scene } = state;
    const link = encode(state, stand(state).eye.pose());
    assert.match(link, plain);
    assert.deepEqual(load(link).scene.walls, scene.walls, sig);
    for (const { id } of state.charts) assert.equal(update(state, { chart: id }).chart.id, id);
    for (const print of prints) {
      const next = update(state, { print: print.id });
      assert.equal(next.print.id, print.id, sig);
      assert.equal(next.scene, scene);
      const uniforms = Object.values(print.uniforms?.(scene, next.tc) ?? {}).flat(Infinity);
      assert.ok(uniforms.every(Number.isFinite), sig + ' ' + print.id);
    }
  }
});

test('every setting of a view survives its link', () => {
  const unusual = { print: 'clocks', chart: 'log', tc: 'c2.0.0.1', dir: 'mirror.1' };
  Object.assign(unusual, { playing: true, paused: true, marks: true, rate: 4, nozzle: 0.55 });
  const words = encode(update(load('#k=*642'), unusual));
  assert.match(words, plain);
  const link = decode(words);
  for (const key in unusual) assert.equal(String(link[key]), String(unusual[key]), key);
  // The camera keeps its place in the pose, and a link of the full app has its own words for it.
  const others = ['sig', 'camera'];
  assert.deepEqual(Object.keys(link).sort(), [...Object.keys(unusual), ...others].sort());
});

test('a camera and an assignment go round through the same link, and a usual value takes no room', () => {
  const state = load('#k=**&tc=t6.0.0.1&marks=1');
  const { eye } = stand(state);
  eye.turn([0.3, 0.2, 1], 1);
  eye.expose(1 / 60);
  const { matrix } = eye.pose();
  const link = encode(state, eye.pose());
  const { pose } = decode(link).camera;
  close(pose.matrix, matrix, link);
  assert.equal(encode(load(link), pose), link);
  assert.equal(load(link).tc.token, 't6.0.0.1');
  assert.equal(encode(load('#k=o&rate=1&play=0')), '#k=o&print=jets&chart=plane');
  // Three thirds can be a hair less than one.
  const copy = decode(encode(state, { ...eye.pose(), copy: [1 - 2e-16, 0, 1, 1] })).camera.pose.copy;
  assert.deepEqual(copy, [1, 0, 1, 1]);
  // What is out of range is not taken.
  const none = decode('#k=o&z=1e9&pan=1_x&camera=1_2').camera;
  assert.deepEqual([none.zoom, none.pan, none.pose], [undefined, undefined, undefined]);
  assert.equal(load('#k=o&rate=99').rate, 16);
  assert.deepEqual(
    ['', '&nozzle=0', '&nozzle=7', '&nozzle=0.33', '&nozzle=x'].map((n) => load('#k=o' + n).nozzle),
    [0.8, 0.1, 1, 0.35, 0.8],
  );
});

test('a link holds how a ball is turned, and one from before opens with the usual lean', () => {
  const turned = '-0.9679894842_0.1664499973_0.0789550987_0.1704606972';
  for (const [sig, tc] of [
    ['*442', 't2.1.1.1'],
    ['5.', 't5.1'],
  ]) {
    const usual = load(`#k=${sig}&chart=riemann`);
    const camera = encode(usual, stand(usual).eye.pose()).match(/camera=[^&]*/)[0];
    const { app, step } = open(`#k=${sig}&chart=riemann&print=clocks&${camera}&ball=${turned}`);
    const { ball, matrix } = app.eye.pose();
    close(ball[8], -0.9294184862, sig, 1e-8); // its farthest point is nearly in front
    assert.match(app.link(), RegExp(`&ball=${turned}$`));
    assert.match(app.fullAddress(), RegExp(`&chart=riemann&v=[^&]*&ball=${turned}$`));
    // Another assignment leaves it as it is, and only its own chart tells of it.
    app.change({ tc });
    step(10);
    assert.deepEqual([app.eye.pose().ball, app.eye.pose().matrix], [ball, matrix], sig);
    app.change({ chart: 'plane' });
    assert.doesNotMatch(app.link(), /ball=/);
    const before = open(`#k=${sig}&chart=riemann&${camera}`).app.eye.pose();
    assert.deepEqual([before.ball, before.matrix], [stand(usual).eye.pose().ball, matrix], sig);
  }
  for (const text of ['', '1_2_3', '0_0_0_0', '1_x_0_0'])
    assert.equal(decode('#k=632&ball=' + text).camera.ball, undefined);
  // The inverted plane of the full app is a ball too. We have it not, and its z and pan say nothing here.
  for (const [chart, ...lens] of [
    ['riemann', 3, [0.4, -1.2]],
    ['inverted', undefined, undefined],
  ]) {
    const { zoom, pan } = decode(`#k=442&chart=${chart}&ball=${turned}&z=3&pan=.4_-1.2`).camera;
    assert.deepEqual([zoom, pan], lens, chart);
  }
});

test('a new surface forgets the path and the place of the last one, and keeps what it can', () => {
  const state = update(load('#k=*642&dir=mirror.1&chart=log&print=clocks&tc=c2.0.0.1'), { placeId: 1 });
  const sphere = update(state, { sig: '532' });
  assert.deepEqual([sphere.dir, sphere.placeId, sphere.place, sphere.tc.token], [null, null, undefined, '']);
  assert.deepEqual([sphere.chart.id, sphere.print.id], ['globe', 'clocks']);
  assert.equal(update(state, { sig: '*732' }).chart.id, 'log');
  // A chart that the surface does not have gives way to the first one. Anything else that a link asks for has
  // to be there.
  for (const id of ['band', 'klein', 'none']) assert.equal(load('#k=o&chart=' + id).chart.id, 'plane');
  assert.throws(() => load('#k=o&dir=orbit.2'), /No such trajectory/);
});

test('the full app gets the same view, in its own words, wherever this page stands', () => {
  const state = load('#k=*642');
  const pose = { ...stand(state).eye.pose(), zoom: 2, pan: [0.1, 0] };
  const at = (href) => fullLink(state, pose, new URL(href));
  const github = at('https://yaroslavvb.github.io/orbiflow/orbiflow-mini/');
  assert.match(github, /^https:\/\/yaroslavvb\.github\.io\/orbiflow\/#k=.*&v=.*&z=2&pan=0\.1_0$/);
  assert.doesNotMatch(github, /camera/);
  // The size of the nozzles goes along for the print that has any, also the usual one.
  assert.match(github, /&nozzle=0\.8&/);
  const clocks = update(state, { print: 'clocks' });
  assert.doesNotMatch(fullLink(clocks, pose, new URL('http://localhost/')), /nozzle/);
  assert.match(at('https://some.spacesheep.app/'), /^https:\/\/spacesheep\.dev\/@yaroslavvb\/orbiflow#/);
  assert.match(at('http://localhost:8000/dist/'), /^https:\/\/yaroslavvb\.github\.io\/orbiflow\/#/);
});

// A viewer without a page. It counts how often the controls have to catch up.
function open(hash, { configure = () => {}, draw = () => {} } = {}) {
  const page = { synced: 0 };
  globalThis.location = { hash };
  globalThis.history = { replaceState: (_, title, link) => (location.hash = link) };
  const canvas = { clientWidth: 900, clientHeight: 600, addEventListener() {} };
  const app = viewer(canvas, { configure, draw }, () => page.synced++);
  const complaint = app.open();
  let now = 1000;
  const step = (ms) => app.step((now += ms), { at: now, dt: 1 / 60 });
  return { app, complaint, page, step };
}

test('a change moves the link and the address, and one that fails moves nothing', () => {
  const { app, page, step } = open('#k=*442&print=pebbles');
  assert.match(location.hash, /k=\*442.*print=pebbles/);
  app.change({ sig: '3333', chart: 'log' });
  const link = app.link();
  // Once the picture rests, for a hand on the dial can make a change for every picture.
  step(10);
  assert.notEqual(location.hash, link);
  step(300);
  assert.equal(location.hash, link);
  assert.match(link, /k=3333.*chart=log/);
  // The ball is a word of the camera.
  const bad = [{ sig: '23' }, { dir: 'orbit.9' }, { tc: 'garbled' }, { ball: [1, 0, 0, 0, 1, 0, 0, 0, 1] }];
  for (const patch of bad) {
    assert.throws(() => app.change(patch));
    assert.equal(app.link(), link);
  }
  assert.equal(page.synced, 1);
});

test('a graphics card that refuses a shader leaves the picture that it has', () => {
  let works = true;
  const configure = () => {
    if (!works) throw Error('No shader.');
  };
  const { app } = open('#k=*442', { configure });
  const link = app.link();
  works = false;
  assert.throws(() => app.change({ print: 'quotient' }), /No shader/);
  assert.equal(app.state.print.id, 'jets');
  assert.equal(app.link(), link);
});

test('an address that cannot be opened stays until something else is chosen', () => {
  const bad = '#k=*442&tc=c2.1';
  const { app, complaint, step } = open(bad);
  assert.match(complaint, /different generator list.*Showing \*442/);
  assert.equal(location.hash, bad);
  step(10);
  step(1000);
  assert.equal(location.hash, bad);
  app.change({ marks: true });
  step(10);
  step(300);
  assert.equal(location.hash, app.link());
  // A symbol that is none leads to the landing.
  assert.match(open('#k=23').complaint, /constant-curvature.*Showing \*642/);
});

test('a link that only the full app can open keeps the rest of its view here, and Full leads to it', () => {
  // Lee's map went, and what was panned in it says nothing of the globe.
  const lee = open('#k=332&chart=lee&camera=1_5.2_1.5_1_0_0_0_1_0_0_0_1_0_0_1_1');
  assert.equal(lee.complaint, '');
  assert.deepEqual([lee.app.state.chart.id, lee.app.eye.pose().pan], ['globe', [0, 0]]);
  const { app, complaint } = open('#k=*632&chart=proj&print=clocks&play=1&tc=g1_t2.r0.0');
  assert.match(complaint, /only in the full Orbiflow.*Showing \*632/);
  const { chart, print, playing, tc } = app.state;
  assert.deepEqual([chart.id, print.id, playing, tc.token], ['proj', 'clocks', true, '']);
  assert.match(app.fullAddress(), /orbiflow\/#k=\*632&chart=proj&print=clocks&play=1&tc=g1_t2\.r0\.0$/);
  app.change({ marks: true });
  assert.match(app.fullAddress(), /orbiflow\/#k=\*632&print=clocks&chart=proj&play=1&marks=1&v=/);
});

test('the clock of the pattern goes round without a jump, and the globe finds the middle of Peirce', () => {
  const { app, step } = open('#k=*532&print=clocks&chart=peirce');
  let { time } = step(10);
  for (let i = 0; i < 1000; i++) {
    const next = step(10).time;
    assert.ok(next < PERIOD);
    close(mod(next - time, PERIOD), 1 / 60);
    ({ time } = { time: next });
  }
  app.eye.shift(4000, 300, 'drag');
  step(10);
  assert.notDeepEqual(app.eye.pose().pan, [0, 0]);
  app.change({ chart: 'globe' });
  assert.deepEqual(app.eye.pose().pan, [0, 0]);
});

test('the address follows a hand once the view is at rest', () => {
  const { app, step } = open('#k=*442');
  const before = location.hash;
  app.eye.shift(40, 0, 'drag');
  assert.equal(step(10).action, 'drag');
  step(100);
  assert.equal(location.hash, before);
  step(300);
  assert.notEqual(location.hash, before);
  assert.equal(location.hash, app.link());
});

test('a choice is told by the next picture, or by the first one that counts after a solve', () => {
  const solved = [undefined, 0.2, 0.7, 1];
  const { app, step } = open('#k=*442', { draw: (picture) => (picture.solved = solved.shift()) });
  const actions = (count) => Array.from({ length: count }, () => step(10).action);
  assert.deepEqual(actions(1), ['sig']);
  app.change({ print: 'jets' });
  assert.deepEqual(actions(4), ['print', 'print', 'print', 'ambient']);
});

test('the address follows a choice while Play runs, and then rests', () => {
  const { app, step } = open('#k=*642&play=1&chart=disc');
  const rest = () => {
    for (let ms = 0; ms < 500; ms += 10) step(10);
    return location.hash;
  };
  rest();
  app.change({ sig: '3333', chart: 'log' });
  const link = rest();
  assert.match(link, /k=3333.*chart=log/);
  assert.match(link, /play=1/);
  assert.equal(rest(), link);
});
