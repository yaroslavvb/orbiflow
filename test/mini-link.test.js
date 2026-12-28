// mini-link.test.js — M opens the view that is on the screen in Orbiflow Mini (src/mini-link.js): what Mini reads out of the link is what the page showed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { miniHome, miniLink } from '../src/mini-link.js';
import { decode as readModel, viewToken } from '../src/model.js';
import { chartsOffered } from './_mini-charts.js';
import { decode } from '../mini/viewer/link.js';
import { update } from '../mini/viewer/state.js';
import { prints } from '../mini/prints.js';

const read = (link) => decode(link.slice(link.indexOf('#')));

test('his view: 2*2 in the Jets, stereographic, turned', () => {
  const v = '-0.4426868_-0.5217256_0.5560121_0.4718913_1.7695585_2.0495184';
  const link = miniLink(`k=2*2&chart=stereo&print=jets&v=${v}&eye=-0.11_-1.356_1_-0.095&z=1.4&tc=c2.0.0.1_t2.0.0.1&dir=300&rate=2&play=1`, { chart: 'stereo', v: 'not this one', marks: true }), said = read(link);
  assert.deepEqual([said.sig, said.chart, said.print, said.zoom, said.tc, said.dir, said.rate, said.playing, said.marks], ['2*2', 'stereo', 'jets', 1.4, 'c2.0.0.1_t2.0.0.1', '300', '2', true, true]);
  assert.deepEqual(said.v.numbers, v.split('_').map(Number));
  assert.ok(!link.slice(link.indexOf('#')).includes('*'));                     // (Spacesheep would lose the view)
});

test('what the address leaves out is said: every chart of every geometry, the place, the marks, and a print that Mini has', () => {
  for (const [sig, charts] of chartsOffered) for (const chart of charts) {
    const m = readModel('k=' + sig), said = read(miniLink(`k=${sig}&print=waves`, { chart, v: viewToken(m) }));
    assert.deepEqual([said.chart, said.print, said.marks, said.zoom], [chart, 'jets', false, 1]);
    assert.ok(said.v.numbers.every(Number.isFinite), sig);
    assert.doesNotThrow(() => update({}, said), `${sig} ${chart}: Mini has such a view`);
  }
  for (const { id } of prints) assert.equal(read(miniLink(`k=642&print=${id}`)).print, id);
});

test('where Mini is: beside the page, wherever that is served, and a space of its own on Spacesheep', () => {
  assert.equal(miniHome('https://yaroslavvb.github.io/orbiflow/?opt=x#k=642'), 'https://yaroslavvb.github.io/orbiflow/orbiflow-mini/');
  assert.equal(miniHome('http://127.0.0.1:8977/index.html#k=642'), 'http://127.0.0.1:8977/orbiflow-mini/');
  for (const at of [['https://x.spacesheep.app/', false], ['https://yaroslavvb.github.io/orbiflow/', true]]) assert.equal(miniHome(...at), 'https://spacesheep.dev/@yaroslavvb/orbiflow-mini');
});
