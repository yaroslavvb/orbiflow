// The ink across a mirror that shifts it and its clock, the light of cells that are open at a
// funnel, thin at a cusp, cut at the rim of a strip or without a wall, and nozzles of another size.
//   node test/mini-jets.browser.mjs [page.html]
import assert from 'node:assert/strict';
import { apply, inv, range } from '../mini/math.js';
import { palette } from '../mini/palette.js';
import { withPage } from '../mini/prints/jets/page.js';
import { load } from '../mini/test/kit.js';
import { hz, probe } from './mini-probe.mjs';

const hash =
  '#k=*642&print=jets&chart=disc&tc=c2.0.0.1_t2.0.0.1&camera=2.8591752329_0.040728981_-0.1001976661_-0.4456228028_0.8995354891_0.0879987419_-0.947823826_-0.4398922402_0.3031092017_-0.3113674477_-0.0516650677_1.048627182_0_0_1_1';

// A dark wall would pass any continuity check. Lay a smooth bright spot over the
// wall, of the first ink in one time phase and of the second in the other. The fluid
// should carry it as one uninterrupted plume. Six times a second a sheet of ink is kept,
// from which the next pictures are drawn. The pass of the ink reads it.
function sample({ uv, points, tall, tones, hz }) {
  const gl = document.querySelector('canvas').getContext('webgl2');
  let kept;
  gl.drawArrays = (...how) => {
    const program = gl.getParameter(gl.CURRENT_PROGRAM),
      sheet = gl.getUniformLocation(program, 'kept');
    if (sheet) {
      gl.activeTexture(gl.TEXTURE0 + gl.getUniform(program, sheet));
      kept = gl.getParameter(gl.TEXTURE_BINDING_2D);
    }
    WebGL2RenderingContext.prototype.drawArrays.apply(gl, how);
  };
  const {
    gpu: { dyeRes: w },
    pose: { center, radius },
  } = draw(hz / 6);
  const [cx, cy] = center;
  delete gl.drawArrays;
  gl.bindTexture(gl.TEXTURE_2D, kept);
  // Two pages of so many texels in a row, and two rows. A texel is a square.
  const side = w / 2,
    high = 2 * Math.round((side * tall) / 2),
    data = new Float32Array(4 * w * 2 * high);
  for (let y = 0; y < high; y++)
    for (let x = 0; x < side; x++) {
      const r2 = ((x + 0.5) / side - uv[0]) ** 2 + ((y + 0.5) / high - uv[1]) ** 2;
      const v = 0.67 * Math.exp(-50 * r2);
      // The second row of pages shows each ink as a copy does that shifts it.
      for (const shift of [0, 1])
        for (const phase of [0, 1]) {
          const ink = tones[(phase + shift) % 2];
          data.set([...ink.map((c) => c * v), v], 4 * ((y + high * shift) * w + x + side * phase));
        }
    }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, 2 * high, gl.RGBA, gl.FLOAT, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  draw(12);
  const width = gl.drawingBufferWidth,
    height = gl.drawingBufferHeight;
  const rgb = new Uint8Array(4 * width * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
  let peak = 0;
  const jumps = points
    .map(([x, y, z]) => {
      const i = Math.floor(cx + (radius * x) / (1 + z) - 0.5),
        j = Math.floor(height - cy + (radius * y) / (1 + z));
      const a = 4 * (j * width + i);
      peak = Math.max(peak, Math.min(rgb[a + 2], rgb[a + 6]));
      return Math.max(...[0, 1, 2].map((k) => Math.abs(rgb[a + k] - rgb[a + 4 + k])));
    })
    .sort((a, b) => a - b);
  return { error: gl.getError(), peak, p95: jumps[Math.floor(0.95 * jumps.length)], max: jumps.at(-1) };
}

// The share of the picture that is lit after some seconds, or a WebGL error.
function lit({ seconds, hz }) {
  draw(hz * seconds);
  const gl = document.querySelector('canvas').getContext('webgl2');
  const width = gl.drawingBufferWidth,
    height = gl.drawingBufferHeight;
  const rgb = new Uint8Array(4 * width * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
  let count = 0;
  for (let i = 0; i < rgb.length; i += 4) count += Math.max(rgb[i], rgb[i + 1], rgb[i + 2]) > 40;
  return gl.getError() ? 'error' : count / (width * height);
}

// How much the pictures after a change of the nozzles differ each from the one before: the mean over
// the picture, of 255, for the largest step.
function largestStep({ nozzle, pictures }) {
  const gl = document.querySelector('canvas').getContext('webgl2');
  function picture() {
    draw(1);
    const size = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const rgb = new Uint8Array(4 * size[0] * size[1]);
    gl.readPixels(0, 0, ...size, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
    return rgb;
  }
  let last = picture();
  let most = 0;
  mini.change({ nozzle });
  while (pictures--) {
    const next = picture();
    const sum = next.reduce((sum, level, i) => sum + Math.abs(level - last[i]), 0);
    most = Math.max(most, (4 * sum) / 3 / next.length);
    last = next;
  }
  return gl.getError() ? 'error' : most;
}

await probe(async (open) => {
  const { scene, tc } = load(hash),
    { G, walls, low, span, project } = withPage(scene);
  const { from, to } = walls[tc.shifts.findIndex(([shift, delay]) => shift && delay)];
  const back = inv(new URLSearchParams(hash).get('camera').split('_').slice(3, 12).map(Number));
  const uv = project(G.mix(from, to, 0.5)).map((v, i) => (v - low[i]) / span[i]);
  const points = range(400).map((i) => apply(back, G.mix(from, to, (i + 0.5) / 400)));
  const page = await open(hash),
    tones = palette(2).map(({ deep }) => deep),
    stats = await page.evaluate(sample, { uv, points, tall: span[1] / span[0], tones, hz });
  await page.close();
  console.log('Jets mirror, 400 pixel pairs', stats);
  assert.equal(stats.error, 0);
  assert.ok(stats.peak > 130, 'expected a bright blue plume on both sides');
  assert.ok(stats.p95 < 8 && stats.max < 24, 'the mirror breaks the plume');
  for (const sig of ['iff', 'iif', 'of', '2f*', 'ff', 'iii', '33', '1', 'ii', '2*i', '.', '2.', '*8.']) {
    const page = await open('#k=' + sig + '&print=jets'),
      share = await page.evaluate(lit, { seconds: 4, hz });
    await page.close();
    console.log(sig, 'lit', share);
    assert.ok(share > 0.008 && share < 0.6, sig + ' stays dark or runs away');
  }
  // Balls of ink give more light than very small nozzles, also where time turns round and the ink is on
  // film. After a period all of the picture is laid by the nozzles of now.
  for (const view of ['2223', '*ii&tc=t2.r0.r0', '*642&tc=c2.0.0.1_t2.0.0.r1']) {
    const page = await open('#k=' + view + '&print=jets');
    const shares = [];
    for (const nozzle of [0.2, 1, 0.2]) {
      await page.evaluate((nozzle) => mini.change({ nozzle }), nozzle);
      shares.push(await page.evaluate(lit, { seconds: shares.length ? 6 : 8, hz }));
    }
    await page.close();
    console.log(view, 'lit by small nozzles, balls and small ones again', shares);
    const [small, ball, again] = shares;
    assert.ok(ball > 1.25 * small && ball < 0.6 && again < 1.2 * small && again > 0.8 * small, view);
  }
  // Under a hand on the slider the ink of a film comes up by degrees, and does not leap.
  const landing = await open('');
  await landing.evaluate(() => draw(1200));
  for (const nozzle of [1, 0.7, 0.2]) {
    const step = await landing.evaluate(largestStep, { nozzle, pictures: 120 });
    console.log('the first view, to a nozzle of', nozzle, 'in steps up to', step);
    assert.ok(step < 4, 'the ink on film leaps');
  }
});
