import { stepped } from '../helpers/stepped.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';
import { section, openBare, rest, ok } from '../harness.mjs';

// A synthetic exposure has an explicit starting quaternion. A real drag has
// to recover it from the previous frame, then keep it through every sample.
// (The reference is added up as light, as the shutter adds its moments (blur3.js). Until Thu 24 Dec 2026 it was the mean of the
// screen's own numbers, from 24 pictures. On a dark figure with no line on it the two are the same to half a step. Since that day a
// figure that opens has its mirrors' red rims on it, and the lines along its sides, and a thin bright line that sweeps over
// a dark ground is far darker in the one mean than in the other. Nor do 24 pictures of a line two px wide make a smear.
// And the picture is read over the page's ground, as it is seen. The smear was right in the stage's own light, and too dark on the page: the browser lays the canvas over the ground in the screen's own
// numbers, and where a rim had passed over the bare ground it was the paler the longer that was to be seen, 3.7 on ∗∗ as it opens. Now the light is added up as it is seen over the ground (blur3.js,
// seen): 0.9 there, and 1.8 at the most, on oo as it opens. On the light ground, too.)
section('Surface drag follows the full camera arc on printed and ordinary figures', async () => {
  const views = [
    ['o', 'k=o&e=1.41421_0&sv=torus&eye=0.962_-1.174_1_2.701&unf=0', 'torus'],
    ['oo', 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&sv=double&eye=2.592_-0.557_1_2.757', 'double'],
    ['oo opening', 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&sv=double&eye=-0.404_0.585_1_-0.029&unf=0.1', 'double', 0.1],
    ['oo flattening', 'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&sv=double&eye=-0.404_0.585_1_-0.029&unf=0.437', 'double', 0.437],
    ['**', 'k=**&e=2&sv=cylinder', 'cylinder'],
    ['** opening', 'k=**&e=2&sv=cylinder&unf=0.25', 'cylinder', 0.25],
    ['** opening on the light ground', 'k=**&e=2&sv=cylinder&unf=0.25&theme=light', 'cylinder', 0.25],
    ['3333', 'k=3333&p=01a.a23&c=2.63392_0_0'],
  ];
  for (const [sig, hash, model, at] of views) {
    const { ctx, page } = await openBare(contextOf(pick(at || sig === '**' ? 'pixel-10' : 'laptop')[0], /theme=light/.test(hash) ? { colorScheme: 'light' } : {}), hash + '&tab=surface&print=jets');
    try {
      await page.waitForFunction(() => !!window.orbiflow?.stage?.pose);
      await rest(page);
      const result = await page.evaluate(() => {
        const S = window.orbiflow.stage, c = S.canvas, box = c.getBoundingClientRect();
        // Read all poses in one task so the fluid and ink stay at the same time.
        const crop = document.createElement('canvas');
        crop.width = Math.round(box.width / 2);
        crop.height = Math.round(box.height / 2);
        const ctx = crop.getContext('2d', { willReadFrequently: true });
        const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(), [g0, g1, g2] = [1, 3, 5].map((k) => parseInt(ground.slice(k, k + 2), 16));
        function grab() {
          ctx.fillStyle = ground;
          ctx.fillRect(0, 0, crop.width, crop.height);
          ctx.drawImage(c, 0, 0, crop.width, crop.height);
          return ctx.getImageData(0, 0, crop.width, crop.height).data;
        }
        const A = { ...S.view };
        S.setMotion({ moments: 6, shutter: 1 });
        S.expose(A);
        const pointer = (type, dx, dy) => c.dispatchEvent(new PointerEvent(type, {
          pointerId: 81, pointerType: 'mouse', isPrimary: true, bubbles: true,
          buttons: type === 'pointerup' ? 0 : 1, button: 0,
          clientX: box.left + box.width / 2 + dx, clientY: box.top + box.height / 2 + dy,
        }));
        pointer('pointerdown', 0, 0);
        pointer('pointermove', 49, 63);
        S.render(performance.now() + 17, { stepSec: 1/60, openSec: 1/60, taps: 12 });
        const B = { ...S.view }, info = S.blurInfo(), live = grab();
        pointer('pointerup', 49, 63);
        S.expose(B, A);
        const explicit = grab();
        // An independent reference: the light of 72 sharp pictures along the same path.
        const N = 72, truth = new Float32Array(live.length);
        const light = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        for (let i = 0; i < N; ++i) {
          S.expose(S.viewBetween(A, B, (i + 0.5) / N));
          const sample = grab();
          for (let j = 0; j < sample.length; ++j) truth[j] += light[sample[j]] / N;
        }
        for (let j = 0; j < truth.length; ++j) truth[j] = 255 * (truth[j] <= 0.0031308 ? 12.92 * truth[j] : 1.055 * truth[j] ** (1 / 2.4) - 0.055);
        S.expose(A);
        let diff = 0, error = 0, n = 0;
        for (let j = 0; j < live.length; j += 4) {
          if (Math.max(Math.abs(truth[j] - g0), Math.abs(truth[j+1] - g1), Math.abs(truth[j+2] - g2)) <= 3) continue;
          for (let i = j; i < j + 3; ++i) {
            diff += Math.abs(live[i] - explicit[i]);
            error += Math.abs(live[i] - truth[i]);
            n++;
          }
        }
        return { model: S.pose.model, j: window.orbiflow.unfold.state().j, n, diff: diff/n, error: error/n, info };
      });
      const { moments, taps, samples, steps } = result.info;
      ok((!model || result.model === model) && (!at || Math.abs(at - result.j) < 1e-5) &&
          result.n > 5000 && moments >= 4 && steps === 1 &&
          taps >= 8 && samples === moments * taps && result.diff < 0.5 && result.error < 2.4,
        sig + ' follows the same path under a drag and explicit exposure',
        JSON.stringify(result));
    } finally { await ctx.close(); }
  }
}, 9);

// The viewer can still turn the saved camera for the return journey. Once
// flat, the printed mesh no longer follows that camera. Freeze time to verify
// that the two views have identical pixels, then turn with actual touch events.
section('Flat printed tiles stay fixed during camera turns', async () => {
  for (const hash of ['k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&sv=double', 'k=**&e=2&sv=cylinder']) {
    const { page, ctx } = await stepped(hash + '&tab=surface&print=jets&unf=0.6', 'pixel-10');
    try {
      const rows = await page.evaluate(async () => {
        const f = window.orbiflow, S = f.stage, D = window.__step, c = S.canvas, b = c.getBoundingClientRect();
        const copy = document.createElement('canvas');
        copy.width = c.width; copy.height = c.height;
        const ctx = copy.getContext('2d', { willReadFrequently: true });
        const grab = view => {
          S.expose(view);
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.drawImage(c, 0, 0);
          return ctx.getImageData(0, 0, c.width, c.height).data;
        };
        const event = (type, j) => c.dispatchEvent(new PointerEvent(type, {
          pointerId: 81, pointerType: 'touch', isPrimary: true, bubbles: true,
          buttons: type === 'pointerup' ? 0 : 1, button: 0,
          clientX: b.left + b.width/2 + 9*j, clientY: b.top + b.height/2 + 12*j,
        }));
        const rows = [];
        for (const j of [0.5, 0.6, 0.95, 0.1]) {
          f.unfold.to(j);
          await D.frames(15);
          const A = { ...S.view }, a = grab(A), b = grab({ ...A, az: A.az + 0.75, el: 0.25 });
          let changed = 0, visible = 0;
          for (let i = 0; i < a.length; i += 4) {
            if (a[i+3]) visible++;
            if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3]) changed++;
          }
          await D.frames(3);
          f.fidelity.reset();
          await D.frame(() => event('pointerdown', 0));
          for (let i = 1; i <= 4; ++i) await D.frame(() => event('pointermove', i));
          const info = S.blurInfo(), g = f.fidelity.get().ghost;
          rows.push({ j, changed, visible, samples: info.samples, moving: g.movingFrames, flagged: g.ghostFrames });
          await D.frame(() => event('pointerup', 4));
        }
        return rows;
      });
      ok(rows.every(r => r.visible > 1000 && (r.j < 0.5
        ? r.changed > 100 && r.samples > 6 && r.moving > 0
        : r.changed === 0 && !r.samples && !r.moving && !r.flagged)),
        hash + ' only the 3D camera-dependent view needs exposure', JSON.stringify(rows));
    } finally { await ctx.close(); }
  }
}, 12);
