// Which of the Quotient's triangles are light and which deep: by the surface alone, and not by the last digit of a browser's sines (kaleido.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../src/model.js';
import { kaleidoGroup } from '../src/kaleido.js';
import { skinInk, skinPrint } from '../src/skin-print.js';
import { cross3, dot3 } from '../src/gl-math.js';
import { elsewhere } from './_other-browser.js';

const read = (k) => decode(new URLSearchParams({ k }));

test('on the solids the light triangle is the one whose corners go round counterclockwise, from the 5 or the 4 by the 3 to the 2, in every browser', () => {
  // (two triangles are equally near there, each the mirror image of the other. Until Tue 29 Dec 2026 the last digit took one of them: 532 had the other than ∗532, and Chrome than Node)
  for (const k of ['332', '432', '532', '*332', '*432', '*532', '3*2', '*233', '243', '*352']) for (const seed of [0, 1, 2, 3, 4, 5]) {
    const [P, Q, R] = elsewhere(seed, () => kaleidoGroup(read(k)).tri, seed ? 2 : 0);
    assert.ok(dot3(cross3(P, R), Q) > 0.01, `${k} in browser ${seed}`);
  }
});

test('and on every flat and round surface what is light is light in every browser', () => {
  for (const k of ['1', '*', 'x', '33', '*33', '*44', '3*', '3x', '2*3', '2*4', '222', '223', '*222', '*223', '442', '*442', '4*2', '632', '*632', '333', '*333', '3*3', '2222', '*2222', '2*22', '22*', '22x', '**', '*x', 'xx', 'o', '532', '*432']) {
    const tones = () => {
      const m = read(k), rule = skinPrint(m, 'quotient'), out = [];
      for (let i = 0; i < 150; i++) { const a = 2.399963 * i, z = 1 - (2 * i + 1) / 150, r = 3 * Math.sqrt((i + 0.5) / 150); out.push(skinInk(rule, m.kind === 'S' ? [Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z] : [r * Math.cos(a), r * Math.sin(a), 1])[1] > 0.45); }
      return out;
    };
    const here = tones();
    assert.ok(here.includes(true) && here.includes(false), k);
    for (const seed of [1, 2, 3]) { const there = elsewhere(seed, tones, 2); assert.ok(here.filter((l, i) => l !== there[i]).length <= 2, `${k} in browser ${seed}`); }
  }
});
