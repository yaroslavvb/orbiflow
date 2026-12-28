// The relief of the Jets' ink on the hyperbolic plane goes by the ink two pixels to every side of a pixel (inkSlope, src/fluid-shaders-parts-h.js), and by no difference that two pixels share. The shine goes by the eighteenth power of the slope, and along
// a steep edge that made a row of bright teeth of it, two pixels each: the arms of ∗642's star three times in by the rim (found by the walk of the meters, Sun 27 Dec 2026; QUEUE.md, item 64).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_CACHED_H_FS, DISPLAY_H_FAST_FS, DISPLAY_H_FS } from '../src/fluid-shaders-display-h.js';
import { INK_AT_REST_GLSL } from '../src/fluid-shaders-parts-h.js';
import { SHADE_FLUID_H_GLSL } from '../src/fluid-shaders-shade.js';
import { beside, glsl } from './_glsl-lines.js';

const N = 256, uniforms = { uReliefRead: 1, uFilter: 0, uDyeOnly: 0, uCuspCount: 0, uHypChildParams: [0, 0, 0, 0], uDyeRes: N, uUseMip: 0, uColorSym: 0, uOverlay: 0, uMsCascade: 0, gSlope: [0, 0, 0, 0], inkHere: (c) => c, textureLod: (s, at) => s(at) };
/** An edge of ink that rises over `wide` px and lies aslant, one texel to the px. */
const edge = (wide) => Object.assign(([u, v]) => { const d = (0.8944 * v - 0.4472 * u) * N - 60, s = Math.max(0, Math.min(1, d / wide + 0.5)), a = 0.05 + 0.9 * s * s * (3 - 2 * s); return [0.65 * a, 0.4 * a, 0.24 * a, a]; }, { size: [N, N] });
const LIT = `
vec4 lit(vec2 uv) {
  vec4 ink = textureLod(uDye, uv, 0.0);
  inkSlope(uv, 0.0, 0.0);
  return shadeFluidLod(ink, 1.0, 1.0, 1.0, 1.0, 1.0, 0.0, 0.0);
}`;

test('the shine along an edge of ink that lies aslant is one line, and no row of teeth, however steep the edge', () => {
  for (const wide of [2, 5]) {
    const uDye = edge(wide), card = (more) => glsl(SHADE_FLUID_H_GLSL + INK_AT_REST_GLSL + LIT, { ...uniforms, uDye, ...more }), on = card({}), off = card({ uDyeOnly: 1 }), peaks = [];
    for (let x = 60; x < 73; x++) {
      let most = 0;
      for (let y = Math.floor(60 / 0.8944 + x / 2) - 4; y < 60 / 0.8944 + x / 2 + 4; y++) {
        const uv = [0, 0], light = (f) => { const c = beside((n) => { uv[0] = (x + 0.5 + (n === 1)) / N; uv[1] = (y + 0.5 + (n === 2)) / N; }, () => f('lit', uv)); return c[0] + c[1] + c[2]; };
        most = Math.max(most, (255 / 3) * (light(on) - light(off)));
      }
      peaks.push(most);
    }
    const mean = peaks.reduce((a, b) => a + b) / peaks.length, spread = (Math.max(...peaks) - Math.min(...peaks)) / mean;
    assert.ok(mean > 2, `an edge ${wide} px wide has no shine: ${mean.toFixed(1)} of 255`);
    assert.ok(spread < 0.6, `along an edge ${wide} px wide the shine goes from ${Math.min(...peaks).toFixed(1)} to ${Math.max(...peaks).toFixed(1)} of 255`);
  }
});

test('every hyperbolic picture of the Jets that stands asks for those slopes, and of the whole picture at once', () => {
  // (behind a question of each pixel's own the compiler for the card on a Mac died of the quick picture's program, and the page lost its contexts: Mon 28 Dec 2026)
  for (const [name, fs] of Object.entries({ DISPLAY_CACHED_H_FS, DISPLAY_H_FAST_FS, DISPLAY_H_FS })) assert.equal(fs.match(/ inkSlope\((?:uvDom|uvRec\.xy), mag, lod\);/g)?.length, 1, name);
  const text = /void inkSlope[\s\S]*?\n\}/.exec(INK_AT_REST_GLSL)[0], asks = text.match(/\bif \(([^{]*)\) \{/g);
  assert.equal(asks.length, 1); assert.doesNotMatch(asks[0], /\b(?:mag|lod|uv|step|here)\b/); assert.doesNotMatch(text, /return/);
});
