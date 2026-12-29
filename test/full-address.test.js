// A link to the picture over the whole window: his typed ask of Mon 28 Dec 2026, "Make it possible to share full-screen links, maybe like a URL parameter I can add."
import test from 'node:test';
import assert from 'node:assert/strict';
import { fullAddress, fullOf, lookOf, withoutFull } from '../src/page-address.js';
import { cutsOf, decode, piecesOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';

test('full is read from an address and from a search, whichever says it, and by itself', () => {
  for (const yes of ['#full', '#full=1', '#k=442&full=1', '#k=442&full=1&chart=inverted', 'full=yes']) assert.equal(fullOf(yes), true, yes);
  for (const no of ['#full=0', '#k=442&full=0']) assert.equal(fullOf(no), false, no);
  for (const none of ['', null, '#k=442', '#k=442&jets=fill', '#k=442&fuller=1', '#k=442&print=full']) assert.equal(fullOf(none), null, String(none));
  assert.equal(fullOf('#k=442', '?full=1'), true);
  assert.equal(fullOf('#k=442&full=0', '?full=1'), false, 'the hash goes first');
});

test('a search loses that word and nothing else', () => {
  assert.equal(withoutFull('?full=1'), '');
  assert.equal(withoutFull('?theme=light&full&debug=1'), '?theme=light&debug=1');
  assert.equal(withoutFull('?fuller=1'), '?fuller=1');
});

const EYE = { az: 0, el: 0, zoom: 1, roll: 0 }, OPTS = { prints: ['chain'], eye0: EYE, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
function addressOf(m, more = {}) {
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  return fullAddress({ m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', print: { kind: 'chain', theta: [] }, patZoom: 1, viewOffset: [0, 0], stageView: EYE, eye0: EYE, sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, playPath: null, ...more });
}

test('the address says it while the picture has the window, and only then', () => {
  const m = decode('k=237');
  assert.equal(fullOf(addressOf(m, { full: true })), true);
  assert.equal(fullOf(addressOf(m, { full: false })), null);
  assert.equal(addressOf(m, { full: true }).replace('&full=1', ''), addressOf(m));
});

test('added by hand to a bare address it changes no view', () => {
  for (const k of ['k=237', 'k=ff', 'k=iii']) { const m = decode(k), chart = (hash) => lookOf(hash, m, OPTS).chart; assert.equal(chart(`#${k}&full=1`), chart(`#${k}`), k); }
});
