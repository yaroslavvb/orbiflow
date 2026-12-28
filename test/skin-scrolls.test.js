// The Clocks and the Scrolls that a closed figure works out for itself (src/skin-scrolls.js), beside the law of the Clocks: each pixel by the program's own lines (_figure-scrolls.js).
// While they run there is no picture of them for a closed figure. Until Sun 27 Dec 2026 there was one for all of it, two to six px of the screen to one of its own at the laptop's size. (At rest the other prints have been sharp since Thu 24 Dec.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beside, cardOf, figureOf } from './_figure-scrolls.js';
import { torusCell } from '../src/torus-print.js';
import { scrollsOn } from '../src/skin-scrolls.js';
import { patchFragment } from '../src/gl3-shaders.js';
import { clockAt, frameAt, outFrom } from '../src/clocks.js';
import { tcLocate } from '../src/tc-kernel.js';
import { apply, inv } from '../src/hyp.js';
import { inv3 } from '../src/gl-math.js';

/** Ten figures of the three geometries, and one of each other kind: mirrors with corners and without, a cross-cap alone and beside others, an open end; and the longest sheet of the catalogue, seven handles. */
const FIGURES = ['o2', 'oo', 'ooo', '3333', '2222', '4*2', '532', '*642', 'o3x', '2x', '333', '*532', '3*2', '22x', 'xx', '*x', '23i', 'o*', '*2223', 'ooooooo'];

test('each pixel of a closed figure shows what the Clocks have there: in the plane, on the ball and on the hyperbolic plane, whole and under the scissors', () => {
  let inside = 0, full = 0;
  for (const name of FIGURES) for (const cut of [false, true]) {
    if (cut && !['oo', '3333', 'o3x', '2222'].includes(name)) continue;
    const f = figureOf(name, { cut }), words = `${name}${cut ? ', cut' : ''}`;
    assert.ok(f.told, `${words}: it works them out for itself`);
    const got = beside(f, 80, 3);
    assert.equal(got.off, null, words);
    assert.ok(got.tried > 50 && got.far < 8, `${words}: ${got.tried} places tried, ${got.far} walls between one and its part's middle`);
    inside += got.inside; full += got.full;
  }
  assert.ok(inside > 200 && full > 80, `${inside} on a scroll, ${full} of them where it is full`);
});

test('and each copy in its own colour and at its own time, where an assignment is on, also one that turns time round', () => {
  for (const [name, tc, cut] of [['3333', 't3.1.0.0', false], ['2222', 'c2.1.0.0_t2.0.0.1', false], ['oo', 'c2.1.0.0.0_t4.0.1.0.0', true], ['o*', 'c6.0.1.0_t8.0.0.1', false], ['*632', 'g1_c2.0.1_t2.0.r0', false]]) {
    const got = beside(figureOf(name, { tc, cut }), 80, 3), words = `${name}, ${tc}${cut ? ', cut' : ''}`;
    assert.equal(got.off, null, words);
    assert.ok(name === '*632' || got.kinds.size > 1, `${words}: ${got.kinds.size} kinds of copy on the figure`);
  }
});

test('the Scrolls stand full, and before the Clocks begin to fill nothing is', () => {
  const still = beside(figureOf('532', { still: true }), 160, 5), begin = beside(figureOf('532', { t: 0 }), 160, 5);
  assert.deepEqual([still.off, begin.off], [null, null]);
  assert.ok(still.inside > 10 && still.full === still.inside && begin.inside === still.inside && begin.full === 0, JSON.stringify([still, begin]));
});

test('its outline is one pixel wide however near the figure is brought, and a step from the ink to the ground takes no more', () => {
  // (across the edge of the scroll of ∗642, from its middle out: so many pixels to its reach as a figure has on a phone, on his laptop, and brought ten times nearer. The picture that it wore had the line of a painter in
  // px of its own, two to six of the screen's to each)
  const f = figureOf('*642', { still: true }), { told, set } = f, card = cardOf(told), { M } = told.starts[0], back = inv(M), widths = [];
  for (const px of [60, 400, 4000]) {
    const e = set.r / px, ways = [0.4, 1.9, 3.3, 5].map((way) => {
      const at = (d) => { const p = outFrom('H', set.q, set.fr, d * Math.cos(way), d * Math.sin(way)), [a, b] = frameAt('H', p); return card(0, apply(back, p), apply(back, a.map((c) => c * e)), apply(back, b.map((c) => c * e))); };
      const line = Array.from({ length: 4 * px }, (_, i) => at((1.1 * set.r * i) / (4 * px))), ground = line.at(-1), inks = line.map((c) => Math.hypot(c[0] - ground[0], c[1] - ground[1], c[2] - ground[2]));
      // (from the last place that has all of the ink to the first that has none: how many pixels, a quarter of one at a time)
      let out = inks.length - 1; while (out > 0 && inks[out] < 0.01) out--;
      let ink = out; while (ink > 0 && Math.abs(inks[ink] - inks[ink - 1]) + Math.abs(inks[ink] - inks[Math.max(0, ink - 4)]) > 0.004) ink--;
      return ((out - ink) / 4) * 1.1;
    });
    widths.push(Math.max(...ways));
  }
  assert.ok(widths.every((w) => w > 0.8 && w < 3.5), `so many px from the ink to the ground: ${widths.map((w) => w.toFixed(2))}`);
});

test('the donut, which the stage draws itself, has them from its own tile', () => {
  const f = figureOf('o', { t: 1.3 }), cell = torusCell(f.model, 'clocks'), told = scrollsOn(f.worn, null, null, cell.home), card = cardOf(told);
  assert.equal(told.made, null);
  let inside = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    const uv = [(i + 0.5) / 12, (j + 0.5) / 12, 1], law = clockAt(f.set, tcLocate, apply(f.worn.toPiece, apply(cell.home, uv)), 1.3), step = inv3(cell.home).map((v) => v * 1e-3), shows = card(0, uv, [step[0], step[3], 0], [step[1], step[4], 0]);
    const lit = Math.hypot(...shows.slice(0, 3).map((c, k) => c - [20, 20, 24][k] / 255)) > 0.1;
    if (Math.abs(Math.hypot(...law.at) - 1) > 0.05 && law.inside) { inside++; assert.ok(lit, `${uv}: a scroll lies there`); } else if (Math.hypot(...law.at) > 1.05) assert.ok(!lit, `${uv}: none lies there`);
  }
  assert.ok(inside > 10, `${inside} places on a scroll`);
});

test('a hyperbolic surface whose mesh falls into no hexagons has the picture that it had', () => {
  const { worn, shape } = figureOf('3333');
  assert.equal(scrollsOn(worn, shape, null), null);
  assert.equal(scrollsOn(worn, null, null), null);
});

/** How many vectors of uniforms a program of the card asks for, each counted for itself: the most that a card can make of them. */
function vectorsOf(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' '), said = Object.fromEntries(Array.from(text.matchAll(/(?:#define|const int) (\w+)\s*=?\s*(\d+)/g), (m) => [m[1], +m[2]])), wide = { mat3: 3, mat4: 4 };
  let n = 0;
  for (const [, type, names] of text.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;{]+);/g)) {
    if (type.includes('sampler')) continue;
    for (const name of names.split(',')) { const many = /\[(\w+)\]/.exec(name)?.[1]; n += (wide[type] ?? 1) * (many ? said[many] ?? Number(many) : 1); }
  }
  return n;
}

test('the programs that draw a figure ask for no more uniforms than a phone has room for', () => {
  // (224 vectors are all that WebGL2 promises, and some phones have no more: with one too many the figure would not be drawn there at all. In the first build of this there were 234, and what stands still about the scrolls
  // comes in a texture since. That left room for two. With the numbers of the finer parts of an open tile told several to a vector there are 214, and the next one who needs a few has them)
  for (const [name, source] of [['a figure in its print', patchFragment(true)], ['the donut', patchFragment(false, true)]]) {
    const n = vectorsOf(source);
    assert.ok(n > 20 && n <= 224, `${name}: ${n} vectors of them`);
  }
});
