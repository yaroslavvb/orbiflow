// What the shaders of a print show, pixel by pixel, beside the same rule in numbers.
//   node test/mini-prints.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { charts } from '../mini/charts.js';
import { homeOf } from '../mini/fold.js';
import { mul, range } from '../mini/math.js';
import { COLORS } from '../mini/palette.js';
import pebbles from '../mini/prints/pebbles.js';
import { surface } from '../mini/surface.js';
import { pieceAt, stoneAt } from '../mini/test/kit.js';
import { QUOTIENT_PALETTE } from '../src/quotient-palette.js';
import { probe } from './mini-probe.mjs';

const rgb = (hex) => hex.match(/\w\w/g).map((x) => parseInt(x, 16));
const black = [0, 0, 0];
// The colors around these places of the window, in CSS pixels.
function read(places) {
  draw();
  const canvas = document.querySelector('canvas'),
    gl = canvas.getContext('webgl2'),
    fine = canvas.width / innerWidth;
  return places.map(([x, y]) => {
    const pixel = new Uint8Array(4);
    gl.readPixels(x * fine, canvas.height - y * fine, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return [...pixel.slice(0, 3)];
  });
}

await probe(async (open) => {
  const page = await open('#k=*642&paused=1');
  // Everywhere but close to a border the pixels have the color of the rule. That tells it for a
  // frame of the cell, which the camera and the fold find here in doubles.
  async function compare({ sig, chart: id, print }, ruleOf, colors) {
    const show = (patch) => (mini.change(patch), draw(3).views[0]);
    const { matrix, center, radius } = await page.evaluate(show, { sig, print, chart: id });
    const scene = surface(sig);
    const chart = charts.find((c) => (id ? c.id === id : c.kind === scene.kind));
    const rule = ruleOf(scene);
    function colorAt([x, y]) {
      const z = [(x - center[0]) / radius, (center[1] - y) / radius];
      if (chart.edge(z) * radius > 9) return rule(homeOf(scene, mul(matrix, scene.G.lift(chart.toModel(z)))));
    }
    const beside = ([x, y], r, angle) => [x + r * Math.cos(angle), y + r * Math.sin(angle)];
    const spots = range(600).flatMap((i) => {
      const at = beside(center, radius * Math.sqrt(i / 600), 2.4 * i);
      const color = colorAt(at);
      const around = range(8).every((k) => String(colorAt(beside(at, 4, (k * Math.PI) / 4))) === String(color));
      return color && around ? [{ at, color }] : [];
    });
    const pixels = await page.evaluate(read, spots.map((s) => s.at));
    const off = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    const wrong = spots.filter(({ color }, i) => colors.some((c) => off(c, pixels[i]) < off(color, pixels[i])));
    assert.ok(spots.length > 100, `${print} of ${sig}: ${spots.length} places`);
    assert.equal(wrong.length, 0, `${print} of ${sig} is wrong at ${wrong.length} of ${spots.length} places`);
  }

  const tones = QUOTIENT_PALETTE.map((pair) => pair.map(rgb));
  for (const [sig, chart] of [['ooo'], ['ooo', 'band'], ['2*32'], ['fff'], ['2222'], ['632', 'proj'], ['3*2'], ['532', 'peirce']])
    await compare(
      { sig, chart, print: 'quotient' },
      (scene) => (frame) => {
        const { hue, side } = pieceAt(scene, frame);
        return hue == null ? black : tones[hue][side > 0 ? 0 : 1];
      },
      [black, ...tones.flat()],
    );
  const inks = COLORS.map(rgb);
  for (const [sig, chart] of [['*642'], ['*642', 'klein'], ['2223'], ['iiii'], ['oo'], ['23f'], ['442'], ['22x', 'riemann'], ['33'], ['*532', 'lee']])
    await compare(
      { sig, chart, print: 'pebbles' },
      (scene) => {
        const uniforms = pebbles.uniforms(scene);
        return (frame) => {
          const { ink, gap } = stoneAt(scene, uniforms, frame);
          return gap > 0 ? inks[ink] : black;
        };
      },
      [black, ...inks],
    );
  console.log('Mini prints OK. Quotient paints the pieces of the surface, and Pebbles its stones.');
});
