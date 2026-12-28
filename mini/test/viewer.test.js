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
      const uniforms = Object.values(print.uniforms(scene, next.tc)).flat(Infinity);
      assert.ok(uniforms.every(Number.isFinite), sig + ' ' + print.id);
    }
  }
});

test('every setting of a view survives its link', () => {
  const unusual = { print: 'clocks', chart: 'log', chartParam: 6.55, tc: 'c2.0.0.1', dir: 'mirror.1' };
  Object.assign(unusual, { playing: true, paused: true, marks: true, rate: -4, shutter: 35 });
  const words = encode(update(load('#k=*642'), unusual));
  assert.match(words, plain);
  const link = decode(words);
  for (const key in unusual) assert.equal(String(link[key]), String(unusual[key]), key);
  // The camera keeps its place in the pose, and a link of the full app has its own words for it.
  const others = ['sig', 'tuned', 'pose', 'v', 'zoom', 'pan'];
  assert.deepEqual(Object.keys(link).sort(), [...Object.keys(unusual), ...others].sort());
});

test('a camera and an assignment go round through the same link, and a usual value takes no room', () => {
  const state = load('#k=**&tc=t6.0.0.1&shutter=35&marks=1');
  const { eye } = stand(state);
  eye.turn([0.3, 0.2, 1], 1);
  eye.expose(1 / 60);
  const { matrix } = eye.pose();
  const link = encode(state, eye.pose());
  close(decode(link).pose.matrix, matrix, link);
  assert.equal(encode(load(link), decode(link).pose), link);
  assert.equal(load(link).tc.token, 't6.0.0.1');
  assert.equal(encode(load('#k=o&rate=1&shutter=100&play=0')), '#k=o&print=jets&chart=plane');
  // Three thirds can be a hair less than one.
  const copy = decode(encode(state, { ...eye.pose(), copy: [1 - 2e-16, 0, 1, 1] })).pose.copy;
  assert.deepEqual(copy, [1, 0, 1, 1]);
  // What is out of range is not taken.
  const { zoom, pan, pose } = decode('#k=o&z=1e9&pan=1_x&camera=1_2');
  assert.deepEqual([zoom, pan, pose], [undefined, undefined, undefined]);
  const { rate, shutter } = load('#k=o&rate=99&shutter=101');
  assert.deepEqual([rate, shutter], [16, 100]);
  // Nor is a place on a ball that the full app has turned, however deep it lies.
  const turned = decode('#k=442&chart=riemann&ball=0.983_0_-0.1526_0.1017&z=300&pan=-106.5_74.4');
  assert.deepEqual([turned.zoom, turned.pan], [undefined, undefined]);
  const patched = update(load(''), { rate: -99, shutter: 101 });
  assert.deepEqual([patched.rate, patched.shutter], [-16, 100]);
});

test('a new surface forgets the path and the place of the last one, and keeps what it can', () => {
  const state = update(load('#k=*642&dir=mirror.1&chart=log&print=clocks&tc=c2.0.0.1'), { placeId: 'k1' });
  const sphere = update(state, { sig: '532' });
  assert.deepEqual([sphere.dir, sphere.placeId, sphere.place, sphere.tc.token], [null, null, undefined, '']);
  assert.deepEqual([sphere.chart.id, sphere.print.id], ['globe', 'clocks']);
  assert.equal(update(state, { sig: '*732' }).chart.id, 'log');
  // What a link asks for has to be there.
  assert.throws(() => load('#k=o&chart=band'), /View unavailable/);
  assert.throws(() => load('#k=o&dir=orbit.2'), /No such trajectory/);
});

test('the full app gets the same view, in its own words, wherever this page stands', () => {
  const state = load('#k=*642&shutter=35');
  const pose = { ...stand(state).eye.pose(), zoom: 2, pan: [0.1, 0] };
  const at = (href) => fullLink(state, pose, new URL(href));
  const github = at('https://yaroslavvb.github.io/orbiflow/orbiflow-mini/');
  assert.match(github, /^https:\/\/yaroslavvb\.github\.io\/orbiflow\/#k=.*&v=.*&z=2&pan=0\.1_0$/);
  assert.doesNotMatch(github, /camera|shutter/);
  assert.match(at('https://some.spacesheep.app/'), /^https:\/\/spacesheep\.dev\/@yaroslavvb\/orbiflow#/);
  assert.match(at('http://localhost:8000/dist/'), /^https:\/\/yaroslavvb\.github\.io\/orbiflow\/#/);
});

test('a reach follows the surface, until the user sets one', () => {
  const reach = (state) => state.chart.setting.value;
  const start = load('#k=*642&chart=log');
  close(reach(start), 2);
  close(reach(update(start, { sig: 'oo' })), 4.4);
  close(reach(update(start, { sig: 'oooooo' })), 7.7);
  const picked = update(start, { chartParam: 6.55 });
  const away = update(picked, { chart: 'area' });
  assert.doesNotMatch(encode(away), /reach=/);
  const back = update(away, { sig: 'oo', chart: 'log' });
  close(reach(back), 6.55);
  close(reach(start), 2);
  const reset = update(back, { chartParam: back.chart.setting.own });
  assert.doesNotMatch(encode(reset), /reach=/);
  close(reach(update(reset, { sig: '*642' })), 2);
  close(reach(update(picked, decode('#k=*642&chart=log'))), 2);
});

// A viewer without a page. It notes what it tells the page.
function open(hash, { configure = () => {} } = {}) {
  const told = [];
  globalThis.location = { hash, search: '' };
  globalThis.history = { replaceState: (_, title, link) => (location.hash = link) };
  const canvas = { clientWidth: 900, clientHeight: 600, addEventListener() {} };
  const app = viewer(canvas, { configure }, (complaint) => told.push(complaint));
  app.open();
  app.show();
  let now = 1000;
  function step(ms) {
    const picture = app.step((now += ms), { at: now, dt: 1 / 60 });
    app.told();
    return picture;
  }
  return { app, complaint: told[0], told, step };
}

test('a change moves the link and the address, and one that fails moves nothing', () => {
  const { app, told, step } = open('#k=*442&print=pebbles');
  assert.match(location.hash, /k=\*442.*print=pebbles/);
  app.change({ sig: '3333', chart: 'log' });
  const link = app.link();
  // Once the picture rests, for a slider makes a change for every picture.
  step(10);
  assert.notEqual(location.hash, link);
  step(300);
  assert.equal(location.hash, link);
  assert.match(link, /k=3333.*chart=log/);
  const bad = [{ sig: '23' }, { print: 'none' }, { chart: 'plane' }, { dir: 'orbit.9' }, { tc: 'garbled' }];
  for (const patch of bad) {
    assert.throws(() => app.change(patch));
    assert.equal(app.link(), link);
  }
  assert.deepEqual(told, ['', '']);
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
  app.told();
  step(100);
  assert.equal(location.hash, before);
  step(300);
  assert.notEqual(location.hash, before);
  assert.equal(location.hash, app.link());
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
