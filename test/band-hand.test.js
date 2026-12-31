// The band under a hand that slides on and on (src/band-line.js, createLineKept; src/page-camera.js, slideBand): the line that the picture stands by stays level, however far it goes. By the page's own disc, camera and charts, in Node (_pattern-hand.js).
//
// QUEUE.md, item 72: "On the band a line that lies level comes to lean after long slides", 10,200 px along it left 22f's .075 off level and 8,160 px 642's .24. The class (principle 0): every hyperbolic surface of the catalogue that has a closed line, and the two tubes that it leaves out; with the line in the
// middle, and with a hand having left it below or above; opened anew, by an address, and after a slider. The geodesic strip and the ring, whose own line it is: test/strip-hand.test.js, test/tube-ring-hand.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bandLineOf, bandStandsBy, createLineKept } from '../src/band-line.js';
import { bandMotion } from '../src/chart.js';
import { applyView, makeModel, parseSignature, restand, viewToken } from '../src/model.js';
import { precoded } from '../tools/jets-list.mjs';
import { patternUnder } from './_pattern-hand.js';

const HYPERBOLIC = [...new Set([...precoded(), 'ff', 'f*', 'fx', '22f'])].filter((sig) => { const p = parseSignature(sig); return p && p.orders && makeModel(p).kind === 'H'; });
/** Some numbers by lot, the same at every run. */
function lot(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
const band = (sig, more) => patternUnder(sig, { chart: 'band', size: [1717, 852], slides: true, ...more });

/** A hand slides the picture along its line by `goal` of that, in the steps of two fingers, evenly about the middle of the pane, so that it stays as high above the line as it is. */
function slideBy({ parts: { camera, charts } }, goal, roll) {
  const go = (dx) => [[-dx / 2, 0], [dx / 2, 0]], alongBy = (dx) => bandMotion(charts.bandNow(), ...go(dx)).along;
  for (let left = goal; left > 1e-13;) {
    let dx = 0.03 + 0.5 * roll(); if (alongBy(dx) > left) { let a = 0, b = dx; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (alongBy(c) > left) b = c; else a = c; } dx = a; if (!(dx > 0)) break; }
    left -= alongBy(dx); assert.equal(camera.movePattern(...go(dx), true, false, null, false, false), true);
  }
}
/** Is it the picture that it was, whichever tile it is told from? How far off, to the next power of ten; Infinity: it is another. */
const offFrom = (S, was) => { S.parts.pane.settleAll(); return [1e-9, 1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2].find((off) => restand(S.m, was.view, was.root, off)) ?? Infinity; };

test('a hand slides the band along its line, on and on, and the line stays level: after whole lengths of it, forty and a hundred units on, the picture is the one that it was; with the line in the middle, and above or below it', () => {
  const roll = lot(3), seen = { slides: 0, none: 0, high: 0 };
  for (const sig of HYPERBOLIC) for (const up of [0, 0.9, -0.6]) {
    const S = band(sig), { charts, camera } = S.parts, { len, kind } = bandLineOf(S.m); if (!(len > 0)) { seen.none++; continue; }
    if (up) camera.movePattern([0, 0], [0, -Math.atan(Math.sinh(up))], true, false, null, false, false);
    const depth = charts.bandNow(); S.parts.pane.settleAll(); const was = { view: S.m.st.view.slice(), root: S.m.st.root }, round = 2 * len;      // (a glide has the picture over after one)
    for (const goal of [40, 100]) {
      slideBy(S, Math.ceil(goal / round) * round, roll); const off = offFrom(S, was);
      assert.ok(off <= 1e-5, `${sig}, the ${kind} ${len.toFixed(2)} long, ${depth.toFixed(2)} below the middle, ${goal} units on: ${off}`); seen.slides++; if (Math.abs(depth) > 0.3) seen.high++;
    }
  }
  assert.ok(seen.slides > 400 && seen.high > 200 && seen.none < 60, JSON.stringify(seen));
});

/** Two fingers on a trackpad go by dx, dy px in a frame, over the place `at`. */
const swipe = (S, dx, dy, at) => { S.say('wheel', 0, at, { deltaX: -dx, deltaY: -dy, deltaMode: 0, wheelDeltaX: 3 * dx, wheelDeltaY: 3 * dy }); S.frames(); };

test('two fingers on a trackpad, twelve thousand pixels along and a little up and down, as a hand goes: what the page takes for level is a line of the surface still', () => {
  // (no hand is level: it goes up into the pattern and down again, and the line that the picture stands by is now above the middle, now below)
  let looks = 0;
  for (const sig of ['22f', '642', 'of', 'oo', '3333', '*642', '237', '23i', 'ff', 'o33']) {
    const S = band(sig), roll = lot(5), { charts } = S.parts; let px = 0;
    for (let k = 0; px < 12000; k++) {
      const at = [860 + 300 * (roll() - 0.5), 420 + 200 * (roll() - 0.5)], up = k % 2 ? -3 : 3;
      for (let i = 0; i < 10; i++) { const dx = 24 + 30 * roll(); swipe(S, dx, up * roll(), at); px += dx; }
      S.frames(30); const { off, depth } = charts.bandState(); if (Math.abs(depth) > 0.6) continue;
      assert.ok(off < 1e-8, `${sig}, ${px.toFixed(0)} px on: the line lies ${off} beside where the page has it, ${depth.toFixed(2)} below the middle`); looks++;
    }
    assert.ok(Math.abs(charts.bandState().depth) < 3, `${sig}: ${charts.bandState().depth}`);
  }
  assert.ok(looks > 200, `${looks} looks`);
});

test('opened by an address the view has ten digits, and its line is held to the pattern\'s own from the first slide on; a line that comes to no tile twice is left as it is, and a surface reshaped begins anew', () => {
  const roll = lot(9);
  for (const sig of ['22f', '642', 'oo', '3333', '*732']) {
    const S = band(sig); slideBy(S, 3.3, roll); const said = viewToken(S.m), again = band(sig); applyView(again.m, said); again.page.view.bandLost = true;
    const { len } = bandLineOf(again.m), was = { view: again.m.st.view.slice(), root: again.m.st.root }; slideBy(again, Math.ceil(40 / (2 * len)) * 2 * len, roll);
    assert.ok(offFrom(again, was) <= 1e-5 && again.parts.charts.bandState().off < 1e-9, `${sig}, opened at ${said}: ${JSON.stringify(again.parts.charts.bandState())}`);
  }
  const m = makeModel('3333'), kept = createLineKept(), { n } = bandStandsBy(m);
  assert.equal(kept.back(m, 0.4), null, 'the first time on a tile there is nothing to bring it back to'); assert.equal(kept.back(m, 0.4), null, 'and it lies where it lay');
  kept.is(m, n); const other = { ...m, geo: { ...m.geo } }; assert.equal(kept.back(other, 0.4), null, 'nor on a surface that is another by now');
});
