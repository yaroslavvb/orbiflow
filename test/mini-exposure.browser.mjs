// Compare a moving picture of still ink with sharp views along the way that it should
// have been exposed over: the last step, and for a long step the one before it too. A
// shutter that stays open for longer fails here, and so do copies that stand apart in a
// fast scroll. That goes as far as 440 px from one picture to the next.
//   node test/mini-exposure.browser.mjs [page.html]
//   HZ=120 DPR=2 node test/mini-exposure.browser.mjs    as in the iPad app
import assert from 'node:assert/strict';
import { hz, probe } from './mini-probe.mjs';

function measure([steps, hz]) {
  const canvas = document.querySelector('canvas'),
    gl = canvas.getContext('webgl2');
  draw(2 * hz);
  mini.change({ paused: true });
  draw(3);
  // The canvas has its size only now. Take in the whole width of a disc.
  const w = Math.round(canvas.width * 0.6),
    h = Math.round(canvas.height * 0.4);
  const linear = Array.from({ length: 256 }, (_, i) =>
    i < 11 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
  );
  const color = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  function read() {
    const data = new Uint8Array(w * h * 4);
    gl.readPixels((canvas.width - w) / 2, (canvas.height - h) / 2, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  }
  function pan(dx) {
    // The hand is there at the time of the next picture, not a frame before it.
    const event = new WheelEvent('wheel', {
      clientX: innerWidth / 2,
      clientY: innerHeight / 2,
      deltaX: -0.8 * dx,
      deltaY: -0.6 * dx,
    });
    Object.defineProperty(event, 'timeStamp', { value: performance.now() + 1000 / hz });
    canvas.dispatchEvent(event);
    return draw();
  }
  function go(pans) {
    canvas.dispatchEvent(new MouseEvent('dblclick'));
    draw(12);
    let frame;
    for (const dx of pans) frame = pan(dx);
    return frame;
  }
  return steps.map((dx) => {
    const frame = go([dx, dx, dx, dx]),
      moving = read();
    const next = draw(),
      still = read();
    const long = Math.max(346, Math.min(1080, innerHeight, innerWidth)) / 72,
      soft = Math.max(0, Math.min(1, frame.step / long - 1));
    const light = new Float32Array(still.length);
    const sharpViews = Math.max(48, Math.ceil(frame.exposure.pixels / 4));
    let all = 0;
    for (let i = 0; i < sharpViews; i++) {
      const x = ((i + 0.5) / sharpViews) * (1 + soft),
        share = Math.min(1, x / soft, (1 + soft - x) / soft);
      go(x < 1 ? [dx, dx, dx, (1 - x) * dx] : [dx, dx, (2 - x) * dx]);
      draw(3);
      const sharp = read();
      all += share;
      for (let k = 0; k < sharp.length; k++) light[k] += share * linear[sharp[k]];
    }
    // The error of a whole picture, and how many of a thousand pixels are far off.
    const off = (picture, k) => (k % 4 === 3 ? 0 : Math.abs(picture[k] - color(light[k] / all)));
    const error = (picture) =>
      Math.sqrt(picture.reduce((sum, _, k) => sum + off(picture, k) ** 2, 0) / (w * h * 3));
    let far = 0;
    for (let k = 0; k < moving.length; k += 4)
      far += Math.max(off(moving, k), off(moving, k + 1), off(moving, k + 2)) > 32;
    const total = (picture) => picture.reduce((sum, v, k) => (k % 4 === 3 ? sum : sum + linear[v]), 0);
    return {
      dx,
      step: frame.step,
      blur: frame.exposure.pixels,
      instants: frame.exposure.instants,
      moving: error(moving),
      still: error(still),
      far: (1000 * far) / (w * h),
      light: total(moving) / light.reduce((sum, v, k) => (k % 4 === 3 ? sum : sum + v / all), 0),
      after: next.exposure.instants,
      glError: gl.getError(),
    };
  });
}

// Fast scrolls in every chart, and slow ones where a blur is easy to see.
const views = [
  ['k=*642&marks=1', [3, 10, 30, 100, 300]],
  ['k=332', [3, 10, 30]],
  ['k=2222&print=pebbles', [3, 10, 30, 200]],
  ['k=*642&print=clocks', [200]],
  ['k=3333&print=quotient&chart=log', [200]],
  ['k=*642&print=pebbles&chart=klein', [200]],
  ['k=*642&print=quotient&chart=band', [100]],
  ['k=*642&print=quotient&chart=uhp', [100]],
  ['k=*642&print=quotient&chart=equi', [100]],
  ['k=*642&print=quotient&chart=area', [100]],
  ['k=332&print=quotient&chart=stereo', [10, 60]],
  ['k=532&print=pebbles&chart=globe', [100]],
  ['k=532&print=quotient&chart=peirce', [100]],
  // Pebbles near this rim are smaller than a pixel, and flicker.
  ['k=2222&print=quotient&chart=proj', [30, 100]],
  ['k=2222&print=pebbles&chart=riemann', [30, 100]],
  ['k=332&print=pebbles&chart=lambert', [100]],
  ['k=*532&print=quotient&chart=projdisc', [100]],
  ['k=332&print=pebbles&chart=mercator', [100]],
  ['k=332&print=pebbles&chart=lee', [30, 100]],
  // Far tiles at a rim, and a chart that grows very fast there.
  ['k=*642&print=pebbles', [30], 2],
  ['k=*642&chart=soft&pull=4&print=quotient', [2, 100], 2],
];
await probe(async (open) => {
  const all = [];
  for (const [hash, steps, deviceScaleFactor = Number(process.env.DPR ?? 1)] of views) {
    const page = await open('#' + hash, { deviceScaleFactor });
    const results = await page.evaluate(measure, [steps, hz]);
    console.log(hash);
    console.table(results);
    // In the plane every point goes as far as the hand.
    if (hash === 'k=2222&print=pebbles') for (const { dx, step } of results) assert.ok(Math.abs(step - dx) < 1e-6);
    all.push(...results);
    await page.close();
  }
  for (const r of all) {
    assert.equal(r.glError, 0);
    assert.ok(r.blur >= 0.99 * r.step && r.blur <= 2 * r.step + 0.01, 'the blur is one step, or up to two');
    assert.ok(
      r.moving < 4.5 && r.moving < Math.max(2, r.still / 4),
      'the moving picture must follow its exposure',
    );
    assert.ok(r.far < 1.5, 'the picture must hold up to its rim');
    assert.ok(Math.abs(r.light - 1) < 0.01, 'an exposure keeps its light');
    assert.equal(r.after, 1, 'the picture after a stop is sharp');
  }
  console.log('Mini exposure OK. One step long, with soft ends on a long one, sharp after a stop.');
});
