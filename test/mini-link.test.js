// mini-link.test.js — M opens the view that is on the screen in Orbiflow Mini (src/mini-link.js): what Mini reads out of the link is what the page showed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { miniHome, miniLink } from '../src/mini-link.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { decode as readModel, viewToken } from '../src/model.js';
import { JETS_NOZZLE } from '../src/nozzle.js';
import { tcStandardText } from '../src/tc-kernel.js';
import { tcFresh, tcParse } from '../src/tc-store.js';
import { ballWords } from '../src/ball-words.js';
import { ballOf, ballToken } from '../src/page-address.js';
import { defaultRiemannView } from '../src/euclid-chart.js';
import { transpose } from '../mini/math.js';
import { chartsOffered } from './_mini-charts.js';
import { decode } from '../mini/viewer/link.js';
import { update } from '../mini/viewer/state.js';
import { prints } from '../mini/prints.js';

function read(link) {
  const { camera, ...choices } = decode(link.slice(link.indexOf('#')));
  return { ...choices, camera, ...camera };
}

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
    // (with no word for the zoom both apps open a view alike, since Wed 30 Dec 2026. The page's own M says it all the same: mini-view.js)
    assert.deepEqual([said.chart, said.print, said.marks, said.zoom], [chart, 'jets', false, undefined]);
    assert.ok(said.v.numbers.every(Number.isFinite), sig);
    const shown = update({}, said).chart.id;                                    // (Mini has those of the menu. Any other opens there in the first)
    // (Mini has no inverted plane: that view came to the full app on Mon 28 Dec 2026, and what comes over to Mini is his to choose (AGENTS.md, "Orbiflow Mini"). A link to it opens the flat plane there)
    assert.ok((chart === 'inverted' ? ['plane'] : [chart, 'strip', 'disc', 'globe']).includes(shown), `${sig} ${chart}: ${shown}`);
  }
  for (const { id } of prints) assert.equal(read(miniLink(`k=642&print=${id}`)).print, id);
});

test('Riemann’s ball stands in Mini as it does here, however near it is, and a rosette’s leans back', () => {
  const ball = ballOf('-0.9679895_0.16645_0.0789551_0.1704607'), at = 'k=*442&chart=riemann&print=jets&v=-0.4336742_-1.594422_0', m = readModel(at);
  const off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const near = read(miniLink(`${at}&ball=${ballToken(ball)}&z=3.5&pan=0.4_-1.2`, { chart: 'riemann' }));
  assert.ok(off(near.ball, transpose(ball)) < 1e-6 && near.zoom === 3.5 && off(near.pan, [0.4, -1.2]) === 0);
  // (past 8 times the address has other words for it, and Mini goes as far as 128: the same place is in the middle of the window)
  for (const [zoom, part] of [[40, 1], [5000, 0.0256]]) {
    const said = read(miniLink([at, ...ballWords(m, { zoom, off: [0.3 * zoom, -0.2 * zoom], ball })].join('&'), { chart: 'riemann' }));
    assert.ok(off(said.ball, transpose(ball)) < 1e-5, `${zoom}: ${said.ball}`);
    assert.ok(Math.abs(said.zoom / (zoom * part) - 1) < 1e-5 && off(said.pan, [0.3 * zoom * part, -0.2 * zoom * part]) < 1e-3 * zoom * part, `${zoom}: ${said.zoom} ${said.pan}`);
  }
  assert.ok(off(read(miniLink('k=5.&print=jets', { chart: 'riemann' })).ball, transpose(defaultRiemannView('rosette'))) < 1e-6);
  for (const [k, chart] of [['5.', 'plane'], ['632', 'riemann']]) assert.equal(read(miniLink(`k=${k}&print=jets`, { chart })).ball, undefined);
  // (the inverted plane tells its place by the same words. Mini has it not and opens the flat plane, where they say nothing)
  const over = [1, 0, 0, 0, -1, 0, 0, 0, -1], inverted = at.replace('riemann', 'inverted');
  for (const lens of [['ball=0.7_0.7_0.1_0.1', 'z=3', 'pan=0.4_-1.2'], ballWords(m, { zoom: 40, off: [12, -8], ball: over, chart: 'inverted' })]) {
    const { zoom, pan, ball: turned } = read(miniLink([inverted, ...lens].join('&'), { chart: 'inverted' }));
    assert.deepEqual([zoom, pan, turned], [undefined, undefined, undefined], lens.join('&'));
  }
});

test('the geodesic strip and the ring of a tube, which Mini has not, open there as the band: the same tube, with its waist across the picture', () => {
  for (const sig of ['ff', 'fx', 'f*', '22f']) for (const chart of ['geodesic', 'ring']) {
    const said = read(miniLink(`k=${sig}&chart=${chart}&print=pebbles`, { chart, v: viewToken(readModel('k=' + sig)) }));
    assert.deepEqual([said.sig, said.chart, update({}, said).chart.id, said.print], [sig, 'band', 'band', 'pebbles'], chart);
  }
});

// (the words on the right are those of Mini's own code of 28 Dec 2026, which knew both sets until that day)
test('colours and times told by the smaller set of generators arrive by the usual ones, which are all that Mini knows', () => {
  for (const [sig, tc, usual] of [['*632', 'g1_t2.r0.0', 't2.r0.r0.r0'], ['*2223', 'g1_c2.0.1.1_t2.1.1.0', 'c2.1.0.1.0_t2.1.1.1.1'], ['*632', 'c2.1.0.1', 'c2.1.0.1']]) {
    const said = tcStandardText(baseFluidDomain(readModel('k=' + sig)), { ...tcFresh(), sig, ...tcParse(tc) });
    assert.equal(said, usual, `${sig} ${tc}`);
    assert.equal(update({}, read(miniLink(`k=${sig}&print=jets&tc=${tc}`, { tc: said }))).tc.token, usual);
  }
  assert.equal(read(miniLink('k=*632&print=waves', { tc: 't2.r0.r0.r0' })).tc, '', 'a print that takes none has none in its address');
});

// (his typed ask of Mon 28 Dec 2026 gave both apps the size as a setting, and that of the next day the same size to open with. M shows the same screen, whatever either opens with)
test('how large the Jets\' nozzles are goes along, also where this page\'s address leaves it out, and there and back it is the same', () => {
  const words = ['&nozzle=0.2', '&nozzle=0.65&visc=0.5', ''].map((more) => miniLink('k=3333&print=jets' + more, { chart: 'disc', v: '0_0_0' }));
  assert.deepEqual(words.map((link) => update({}, read(link)).nozzle), [0.2, 0.65, JETS_NOZZLE]);
  assert.equal(update({}, read('')).nozzle, JETS_NOZZLE, 'both apps open with the same size');
  for (const print of ['clocks', 'waves']) assert.equal(new URLSearchParams(miniLink('k=3333&print=' + print).split('#')[1]).get('nozzle'), null, print + ' has no size to say');
});

test('where Mini is: beside the page, wherever that is served, and a space of its own on Spacesheep', () => {
  assert.equal(miniHome('https://yaroslavvb.github.io/orbiflow/?opt=x#k=642'), 'https://yaroslavvb.github.io/orbiflow/orbiflow-mini/');
  assert.equal(miniHome('http://127.0.0.1:8977/index.html#k=642'), 'http://127.0.0.1:8977/orbiflow-mini/');
  for (const at of [['https://x.spacesheep.app/', false], ['https://yaroslavvb.github.io/orbiflow/', true]]) assert.equal(miniHome(...at), 'https://spacesheep.dev/@yaroslavvb/orbiflow-mini');
});
