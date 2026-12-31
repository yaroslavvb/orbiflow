// viewer.js and its folder. A link, the view that it describes and what changes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../catalog.js';
import { PERIOD } from '../clock.js';
import { bearingOf, degrees, mod } from '../math.js';
import { prints } from '../prints.js';
import { decode, encode, fullLink } from '../viewer/link.js';
import { update } from '../viewer/state.js';
import { close, load, stand } from './kit.js';

// Spacesheep takes an address into its own bar only when it is made of these, and there a view
// is copied from.
const plain = /^#[\w.=%&/-]*$/;

test('every surface of the catalog can be linked, revisited and seen in every print and chart', () => {
  for (const sig of catalog) {
    const { state, link: linkOf } = stand('#k=' + sig);
    const { scene } = state;
    const link = linkOf();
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
  Object.assign(unusual, { playing: true, paused: true, marks: true, rate: 4, nozzle: 0.55, time: 4.25 });
  const words = encode(update(load('#k=*642'), unusual));
  assert.match(words, plain);
  const link = decode(words);
  for (const key in unusual) assert.equal(String(link[key]), String(unusual[key]), key);
  // The camera keeps its place in the pose, and a link of the full app has its own words for it.
  const others = ['sig', 'camera'];
  assert.deepEqual(Object.keys(link).sort(), [...Object.keys(unusual), ...others].sort());
});

test('a camera and an assignment go round through the same link, and a usual value takes no room', () => {
  const { state, eye, step } = stand('#k=**&tc=t6.0.0.1&marks=1');
  eye.turn([0.3, 0.2, 1], 1);
  step();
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
    const usual = stand(`#k=${sig}&chart=riemann`);
    const [camera] = usual.link().match(/camera=[^&]*/);
    const app = stand(`#k=${sig}&chart=riemann&print=clocks&${camera}&ball=${turned}`);
    const { ball, matrix } = app.eye.pose();
    close(ball[8], -0.9294184862, sig, 1e-8); // its farthest point is nearly in front
    assert.match(app.link(), RegExp(`&ball=${turned}$`));
    assert.match(app.fullAddress(), RegExp(`&chart=riemann&marks=0&dec=0&v=[^&]*&z=1&ball=${turned}$`));
    // Another assignment leaves it as it is, and only its own chart tells of it.
    app.change({ tc });
    app.step();
    assert.deepEqual([app.eye.pose().ball, app.eye.pose().matrix], [ball, matrix], sig);
    app.change({ chart: 'plane' });
    assert.doesNotMatch(app.link(), /ball=/);
    const before = stand(`#k=${sig}&chart=riemann&${camera}`).eye.pose();
    assert.deepEqual([before.ball, before.matrix], [usual.eye.pose().ball, matrix], sig);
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
  // The chart comes back with the next surface that has it, unless a link asks for none.
  for (const from of [state, sphere]) assert.equal(update(from, { sig: '*732' }).chart.id, 'log');
  assert.equal(update(sphere, decode('#k=*732')).chart.id, 'disc');
  // What the surface does not have gives way to the first one, and the rest of a link stays.
  for (const id of ['band', 'klein', 'none']) assert.equal(load('#k=o&chart=' + id).chart.id, 'plane');
  const { dir, path, print, tc } = load('#k=*2223&print=none&dir=slide&tc=c2.1.0.1.0');
  assert.deepEqual(
    [dir, path.id, print.id, tc.token],
    [null, load('#k=*2223').path.id, 'jets', 'c2.1.0.1.0'],
  );
});

test('the full app gets the same view, in its own words, wherever this page stands', () => {
  const { state, eye } = stand('#k=*642&z=2&pan=0.1_0');
  const pose = eye.pose();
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

test('a link of the full app opens by the room that its picture has beside the toolbar', () => {
  // That lays a rosette with many cells by the corners of its room, and one with a few by the nearer side. In
  // Spacesheep's frame on the laptop the room is a little higher than wide.
  for (const [width, height, beside] of [
    [1717, 908, 362],
    [1325, 1082, 316],
  ])
    for (const [sig, radius] of [
      ['*7.', (width) => Math.hypot(width, height) / 5.76],
      ['5.', (width) => Math.min(width, height) / 6.4],
    ]) {
      const { eye, open } = stand(`#k=${sig}&v=-3.2_-3.2_0&z=2`, { width, height });
      close(eye.view().radius, 2 * 1.65 * radius(width), sig);
      eye.resize(beside);
      open();
      const room = width - beside;
      close([eye.view().radius, eye.view().center[0]], [2 * 1.65 * radius(room), room / 2], sig);
    }
  // The plane around a mere dot fills the window, as a wallpaper does.
  const { eye } = stand('#k=.', { width: 1717, height: 908 });
  eye.resize(362);
  close(eye.view().center, [1717 / 2, 908 / 2]);
});

test('a link tells on which copy of its path Play goes along', () => {
  const wayOf = (link) => decode(link).camera.way;
  for (const [sig, dir] of [
    ['*642', 'mirror.0'],
    ['442', 'orbit.4.0'],
    ['*532', 'spin'],
    ['xx', 'glide.0'],
  ]) {
    const { state, eye, link, step } = stand(`#k=${sig}&dir=${dir}&play=1`);
    assert.equal(state.dir, dir);
    eye.turn([0.3, 0.2, 1], 2);
    eye.transform((t) => state.scene.G.slide(t, 1), 'drag');
    assert.equal(wayOf(link()), undefined); // the hand has it still
    step(60);
    const way = wayOf(link());
    const again = stand(link());
    close(wayOf(again.link()), way, sig);
    // It is the same all along the path.
    for (const app of [{ link, step }, again]) {
      app.step(100);
      close(wayOf(app.link()), way, sig, 1e-6);
    }
    again.change({ playing: false });
    assert.equal(wayOf(again.link()), undefined);
  }
});

test('Play goes straight the way of a link that its path does not go', () => {
  for (const [sig, dir, way, angle] of [
    ['*642', 'mirror.0', '0.7986355_0.601815_0', '37'],
    ['*532', '', '0.7808688_0.5884275_-0.2096', '37'],
    ['442', '90', '0.7986355_0.601815_0', '37'],
    ['22i', 'cw', '-1_0_0', 'ccw'],
  ]) {
    const { state, step, play } = stand(`#k=${sig}&dir=${dir}&play=1&way=${way}`);
    step(3);
    const [x, y] = play.wayNow();
    assert.equal(state.dir, angle, sig);
    close(degrees(bearingOf([x, y])), angle === 'ccw' ? 180 : 37, sig);
  }
});

test('a change moves the link and the address, and one that fails moves nothing', () => {
  const app = stand('#k=*442&print=pebbles');
  assert.match(location.hash, /k=\*442.*print=pebbles/);
  app.change({ sig: '3333', chart: 'log' });
  const link = app.link();
  // Once the picture rests, for a hand on the dial can make a change for every picture.
  app.step();
  assert.notEqual(location.hash, link);
  app.step(20);
  assert.equal(location.hash, link);
  assert.match(link, /k=3333.*chart=log/);
  // The ball is a word of the camera.
  const bad = [{ sig: '23' }, { tc: 'garbled' }, { ball: [1, 0, 0, 0, 1, 0, 0, 0, 1] }];
  for (const patch of bad) {
    assert.throws(() => app.change(patch));
    assert.equal(app.link(), link);
  }
  assert.equal(app.synced(), 1);
});

test('a graphics card that refuses a shader leaves the picture that it has', () => {
  let works = true;
  const configure = () => {
    if (!works) throw Error('No shader.');
  };
  const app = stand('#k=*442', undefined, { configure });
  const link = app.link();
  works = false;
  assert.throws(() => app.change({ print: 'quotient' }), /No shader/);
  assert.equal(app.state.print.id, 'jets');
  assert.equal(app.link(), link);
});

test('an address that cannot be opened stays until something else is chosen', () => {
  const bad = '#k=*442&tc=c2.1';
  const app = stand(bad);
  assert.match(app.complaint, /different generator list.*Showing \*442/);
  assert.equal(location.hash, bad);
  app.step(60);
  assert.equal(location.hash, bad);
  app.change({ marks: true });
  app.step(20);
  assert.equal(location.hash, app.link());
  // A symbol that is none leads to the landing.
  assert.match(stand('#k=23').complaint, /constant-curvature.*Showing \*642/);
});

test('a link that only the full app can open keeps the rest of its view here, and Full leads to it', () => {
  // Lee's map went, and what was panned in it says nothing of the globe.
  const lee = stand('#k=332&chart=lee&camera=1_5.2_1.5_1_0_0_0_1_0_0_0_1_0_0_1_1');
  assert.equal(lee.complaint, '');
  assert.deepEqual([lee.state.chart.id, lee.eye.pose().pan], ['globe', [0, 0]]);
  const app = stand('#k=*632&chart=proj&print=clocks&play=1&tc=g1_t2.r0.0');
  assert.match(app.complaint, /only in the full Orbiflow.*Showing \*632/);
  const { chart, print, playing, tc } = app.state;
  assert.deepEqual([chart.id, print.id, playing, tc.token], ['proj', 'clocks', true, '']);
  assert.match(app.fullAddress(), /orbiflow\/#k=\*632&chart=proj&print=clocks&play=1&tc=g1_t2\.r0\.0$/);
  app.change({ marks: true });
  assert.match(app.fullAddress(), /orbiflow\/#k=\*632&print=clocks&chart=proj&play=1&marks=1&dec=0&v=/);
});

test('the clock of the pattern goes round without a jump, and the globe finds the middle of Peirce', () => {
  const app = stand('#k=*532&print=clocks&chart=peirce');
  let { time } = app.step();
  for (let i = 0; i < 1000; i++) {
    const next = app.step().time;
    assert.ok(next < PERIOD);
    close(mod(next - time, PERIOD), 1 / 60);
    time = next;
  }
  app.eye.shift(4000, 300, 'drag');
  app.step();
  assert.notDeepEqual(app.eye.pose().pan, [0, 0]);
  app.change({ chart: 'globe' });
  assert.deepEqual(app.eye.pose().pan, [0, 0]);
});

test('the address follows a hand once the view is at rest', () => {
  const app = stand('#k=*442');
  const before = location.hash;
  app.eye.shift(40, 0, 'drag');
  assert.equal(app.step().action, 'drag');
  app.step(7);
  assert.equal(location.hash, before);
  app.step(20);
  assert.notEqual(location.hash, before);
  assert.equal(location.hash, app.link());
});

test('a choice is told by the next picture, or by the first one that counts after a solve', () => {
  const solved = [undefined, 0.2, 0.7, 1];
  const draw = (picture) => (picture.solved = solved.shift());
  const app = stand('#k=*442', undefined, { draw });
  const actions = (count) => Array.from({ length: count }, () => app.step().action);
  assert.deepEqual(actions(1), ['sig']);
  app.change({ print: 'jets' });
  assert.deepEqual(actions(4), ['print', 'print', 'print', 'ambient']);
  // Play moves every picture, and leaves the word to a choice all the same.
  app.change({ playing: true });
  assert.deepEqual(actions(3), ['playing', 'play', 'play']);
  app.change({ marks: true });
  assert.deepEqual(actions(2), ['marks', 'play']);
});

test('a patch can hold a chart, an assignment or a place to stand, alone or together', () => {
  const app = stand('#k=*532&chart=mercator&print=clocks');
  app.eye.shift(300, 200, 'drag');
  app.step();
  app.change({ chart: 'globe', tc: 't2.1.1.1' });
  assert.deepEqual(app.eye.pose().pan, [0, 0]);
  app.change({ camera: { zoom: 3, pan: [0.1, 0] } });
  assert.deepEqual([app.eye.pose().zoom, app.eye.pose().pan], [3, [0.1, 0]]);
});

test('the address follows a choice while Play runs, and then rests', () => {
  const app = stand('#k=*642&play=1&chart=disc');
  const rest = () => (app.step(30), location.hash);
  rest();
  app.change({ sig: '3333', chart: 'log' });
  const link = rest();
  assert.match(link, /k=3333.*chart=log/);
  assert.match(link, /play=1/);
  assert.equal(rest(), link);
});
