// The page's own count of how sharp a printed figure is (src/fidelity-printed.js). His note of Tue 22 Dec 2026, 12:02, of oo in the
// Surface: "it's actually quite blurry and pixelated"; the episode of that minute has one pixel to a texel, sharp. Principle
// 10: a fault that he saw and the page did not count is first the meter's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { torusCell } from '../src/torus-print.js';
import { skinPrint } from '../src/skin-print.js';
import { nearCopies } from '../src/printed-near.js';
import { createPrintMeter } from '../src/fidelity-printed.js';

const HIS_OO = 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0';
/** A camera on the closed figure, straight on: `px` of the canvas to one of the figure's own units, `turn` about the upright. */
function cameraOf(px, W, H, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn), d = 40, vp = new Float64Array(16), rows = [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  // (from far away: the figure's depth changes nothing)
  for (let j = 0; j < 3; j++) { vp[4 * j] = rows[0][j] * (2 * px / W) * d; vp[4 * j + 1] = rows[1][j] * (2 * px / H) * d; vp[4 * j + 3] = -rows[2][j]; }
  vp[15] = d;
  return vp;
}
/** What the stage hands the meter, for a printed surface that wears a picture of `size` texels: `how`, as torus-print.js lays it. */
function sampleOf(m, size, how, turn = 0, px = 800) {
  const shape = printedUnfold(m, how.cell?.disc ? { disc: true } : how.cell), { pos } = shape.mesh.at(1), n = pos.length / 3, corners = new Float32Array(12 * n);
  for (let i = 0; i < n; i++) corners.set([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], 12 * i);
  return { vp: cameraOf(px, 3164, 1770, turn), corners, stride: 12, size, frame: { t: 1, tile: 0, shape, view: m.st.view, ...how } };
}

test('his oo as it was: a texel over some ten pixels, where the page counted one; as it is now, a third of that', () => {
  const m = decode(HIS_OO), shape = printedUnfold(m, { disc: true }), read = createPrintMeter();
  const was = read(sampleOf(m, 1160, { cell: { disc: true, reach: 4.4 } }), 3164, 1770);
  // (at the copy of the tile that lies nearest the middle, onto which oo opens since the same day; at the tile's own the worst was over 20)
  assert.ok(was.ppt > 7 && was.ppt < 16 && was.worstPpt > 14, JSON.stringify(was));
  const near = nearCopies(m, skinPrint(m, 'quotient'), shape.mesh.at(1), shape.home), lens = 1 / Math.tanh((near.reach + 0.3) / 2);
  const now = read(sampleOf(m, 2048, { near, cell: { disc: true, reach: 0, lens } }), 3164, 1770);
  assert.ok(now.ppt < was.ppt / 2.4 && now.worstPpt < was.worstPpt / 2.4, JSON.stringify({ was, now }));
});

test('it goes by the picture and the screen: twice the texels halve it, twice the canvas doubles it, and a still eye is not read again', () => {
  const m = makeModel('3333'), cell = { disc: true, reach: 0, lens: 1.4 }, read = createPrintMeter(), one = sampleOf(m, 1024, { cell });
  const a = read(one, 3164, 1770), b = read({ ...one, size: 2048 }, 3164, 1770), c = read(one, 6328, 3540);
  assert.ok(Math.abs(b.ppt / a.ppt - 0.5) < 1e-6 && Math.abs(c.ppt / a.ppt - 2) < 1e-6);
  assert.ok(Math.abs(Math.log2(b.worstPpt / a.worstPpt) + 1) < 0.13 && a.worstPpt >= a.ppt);
  const d = read(one, 3164, 1770);
  assert.equal(read(one, 3164, 1770), d);
  const turned = read({ ...one, vp: cameraOf(800, 3164, 1770, 0.6) }, 3164, 1770);
  assert.ok(turned.ppt > 0 && turned.ppt !== d.ppt, 'another eye is');
});

test('the flat pillows and the cylinder are read by their own repeat; off the screen, and with no picture, there is nothing to say', () => {
  const read = createPrintMeter();
  const m = makeModel('o');
  assert.ok(torusCell(m, 'chain'), 'the donut has a meter of its own (fidelity-torus.js)');
  for (const sig of ['2222', '632', '**']) {
    const flat = makeModel(sig), basis = { inverse: [0.2, 0, 0, 0.2], basis: [5, 0, 0, 5] }, got = read(sampleOf(flat, 1160, { cell: basis }, 0.3, 500), 3164, 1770);
    assert.ok(got && got.ppt > 0.2 && got.ppt < 60 && got.worstPpt >= got.ppt, `${sig}: ${JSON.stringify(got)}`);
  }
  const oo = sampleOf(decode(HIS_OO), 1160, { cell: { disc: true, reach: 4.4 } }), away = { ...oo, vp: oo.vp.map((v, i) => (i === 12 ? 1e3 : v)) };
  assert.equal(read(away, 3164, 1770), null);
  assert.equal(read({ ...oo, size: 0 }, 3164, 1770), null);
  assert.equal(read(null, 3164, 1770), null);
});
