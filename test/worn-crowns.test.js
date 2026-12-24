// worn-crowns.test.js — the painted figures of surfaces whose mirrors have many corners (src/skin-twin.js): a polygon of mirrors, whatever its corners are; and crowns with so many of them, or of such orders, or with
// so many at infinity, that the farthest lie ten and more from the crown's neck. Each figure is its surface, whole and once (_worn-places.js), and is made about as fast as any other for its size; and where a
// surface has no figure to wear its print, the question whether it has one says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { apply, mul, slide, turnAbout, windOf, ORIGIN } from '../src/hyp.js';
import { wearsPrint, wornShape, PAINTED } from '../src/skin-sheet.js';
import { giveFigure } from '../src/printed-shapes.js';
import { createPageState } from '../src/page-state.js';
import { createTorusPrint } from '../src/torus-print.js';
import { cornersAstray, faultsOf } from './_worn-places.js';

const model = (name) => makeModel(parseSignature(name));
/** Names by lot, the same ones every time. */
const byLot = (seed) => { let r = seed; const next = () => (r = (r * 16807) % 2147483647) / 2147483647; return { next, corners: (k, of) => Array.from({ length: k }, () => of[Math.floor(of.length * next())]).join('') }; };
/** The share of a figure's part of the pattern that lies the wrong way round. */
function turned({ mesh }) {
  const { places, tri } = mesh.at(1);
  let up = 0, down = 0;
  for (let t = 0; t < tri.length; t += 3) { const d = windOf(places, tri[t], tri[t + 1], tri[t + 2]); if (d > 0) up += d; else down -= d; }
  return Math.min(up, down) / (up + down);
}

test('which way round a triangle runs, and how large it is, is told to the last digits however far out it lies', () => {
  // (a triangle a thirtieth wide, carried out along many ways. By the plain product its size was up to a twentieth off at a distance of 12, four fifths at 13, and its sign was as good as tossed for at 15)
  const small = [[0, 0], [0.03, 0.004], [0.011, 0.029]].map(([x, y]) => [x, y, Math.hypot(1, x, y)]), own = windOf(small.flat(), 0, 1, 2);
  assert.ok(Math.abs(own - (0.03 * 0.029 - 0.004 * 0.011)) < 1e-9);
  for (const far of [0.5, 5, 8, 12, 14, 16]) for (let k = 0; k < 24; k++) {
    const M = mul(turnAbout(ORIGIN, 0.1 + (k * Math.PI) / 12), mul(slide(ORIGIN, [Math.sinh(far), 0, Math.cosh(far)]), turnAbout(ORIGIN, k))), P = small.map((p) => apply(M, p)).flat();
    for (const [i, j, l, sign] of [[0, 1, 2, 1], [1, 2, 0, 1], [0, 2, 1, -1]]) assert.ok(Math.abs(windOf(P, i, j, l) / own - sign) < 1e-4, `${far} out it is ${windOf(P, i, j, l) / own} times itself`);
  }
});

test('every polygon of mirrors wears its print, with any number of corners and of any orders', () => {
  // (with five corners and more, or one of a large order, the question said yes and there was no figure)
  const lot = byLot(5), names = ['*237', '*20.20.20', '*2.3.99', '*iii', '*35793', '*99999', '*234567', '*7i2i3i784', '*222222222222', ...[5, 7, 9].map((k) => '*' + lot.corners(k, '23456789i'))];
  for (const name of names) {
    const m = model(name), shape = wornShape(m), { faults } = faultsOf(m, shape);
    assert.equal(wearsPrint(m), PAINTED.H, name);
    assert.deepEqual(faults, [], name);
    assert.deepEqual(cornersAstray(m, shape), [], name + ': a corner of the figure wears another corner of the pattern');
  }
});

test('a round pillow with a point of a large order has its figure as long as it is said to', () => {
  // (from the order 18 on it was said to and had none)
  for (const name of ['22(18)', '22(25)', '22(40)', '22(60)', '*22(18)', '*22(60)', '2*(18)']) { const m = model(name); assert.equal(wearsPrint(m), PAINTED.S, name); assert.ok(wornShape(m), name); }
  for (const n of [31, 45, 61, 75]) for (const name of [`22(${n})`, `*22(${n})`, `2*(${n})`]) { const m = model(name); assert.equal(!!wearsPrint(m), !!wornShape(m), name); }
});

test('whether a surface has a figure to wear its print is said truly of any crown, and without a throw', () => {
  // (asked of two crowns by lot in a hundred with five to nine corners, the numbers of the farthest being one and the same, it threw)
  const lot = byLot(11);
  for (let i = 0; i < 160; i++) {
    const name = ['', 'o', '2', '38'][Math.floor(4 * lot.next())] + '*' + lot.corners(5 + Math.floor(8 * lot.next()), '23456789i') + ['', '*', '*22'][Math.floor(3 * lot.next())];
    assert.doesNotThrow(() => wearsPrint(model(name)), name);
  }
  // (three corners at infinity that cannot stand opposite each other; twelve corners, the farthest beyond what the numbers tell; and one that is far, and has its figure)
  for (const [name, has] of [['i6*i48ii2', false], ['o85*752597395569*', false], ['o*665857664', true], ['*2i2i2i2i2', true]]) { const m = model(name); assert.equal(wearsPrint(m), has ? PAINTED.H : '', name); assert.equal(!!wornShape(m), has, name); }
});

test('a crown with corners at infinity and large orders, whose farthest lie sixteen out, lies the right way round, and is made as fast as any for its size', () => {
  const cpu = () => { const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage(); return user + system; };
  const made = (name) => { const m = model(name), t0 = cpu(), shape = wornShape(m); return { shape, each: (cpu() - t0) / (shape.mesh.at(1).tri.length / 3) }; };
  made('o*642');
  const usual = made('oo*642').each;
  // (its triangles were told the wrong way round by numbers with no digits left, and cut again and again to set them right: up to ten thousand of them, a quarter of the sheet, in 4 to 24 seconds)
  for (const name of ['*3i3224*', '89*54i72492', 'oo*9iii4*22']) {
    const { shape, each } = made(name);
    assert.ok(turned(shape) < 1e-6, `${name}: ${(100 * turned(shape)).toFixed(4)} % of its area lies the wrong way round`);
    assert.ok(each < 5 * usual, `${name}: ${(each / usual).toFixed(1)} times as long for each triangle as oo*642`);
  }
});

test('a surface that is said to wear its print and has no figure for it stands bare', () => {
  // (the page threw, and an address opened *642 in its place)
  const page = createPageState(), told = [], m = model('i6*i48ii2'), stage = { setTorusUnfold: (frame) => { told.push(frame); }, setSkin() {}, setTorusTile() {} };
  Object.assign(page.print, { torusMode: 'paint', kind: 'jets' });
  Object.assign(page.layout, { mainTab: 'surface', decomposing: false });
  page.view.chartKind = 'disc';
  const wear = createTorusPrint({ stage, stage2: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) }, disc: { cellScale: 1, setChart() {}, setZoom() {} }, page, isDark: () => true });
  giveFigure(m, { id: PAINTED.H, record: () => null });
  page.view.m = m;
  for (const mode of ['paint', 'plane']) { wear.reset(mode, 1); assert.equal(told.at(-1), null, mode); }
});
