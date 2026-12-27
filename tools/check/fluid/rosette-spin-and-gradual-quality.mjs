import { section, errors, ok, browser, baseFor } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { steppedInit, pictureOf, sharpnessOf } from '../../lib/stepped-page.mjs';

// ---- n-1210-140920 ("Spinning the rosette 6• in Jets leaves the picture looking dirty")
//   and n-1207-143159 ("Quality changes by degrees, never abruptly, as on 4∗2 at high zoom"):
// 1. Rosettes (6• and peers 4•, 8•, *6•) use the unified 1.85 rad shutter sweep budget so fast
//    spins keep their 2/3-pass soft-ended tent (blurSteps ~ 1.85..2.0) with 0 ghost frames.
// 2. Gradual quality tier drops keep high-zoom sharpness continuous (no frame goes more than 4 % beyond what the sway
//    of the picture does by itself: until Sat 26 Dec 2026 that was counted in, 4.5 % for both, and the sway of a ball
//    alone takes 1.4 % a frame of a picture that is sharp),
//    including floating speck/spark fades on 3333 UHP tier 1 -> 2 over SPARK_LEAVE (0.6 s).
section('his notes of Thu 10 Dec (n-1210-140920) and Sun 7 Dec 2026 (n-1207-143159): rosette spins keep soft-ended shutter without ghosting, and high-zoom quality steps gradually', async () => {
  const err0 = errors.length;

  // 1. Rosette sweep at Pixel 10 dimensions (443x771 @ 2.44x) on stepped 60 Hz clock
  const spinCases = [
    { name: '6• plane dark', hash: 'k=6.&print=jets&marks=0', angStep: 0.42 },
    { name: '6• plane light', hash: 'k=6.&print=jets&marks=0&theme=light', angStep: 0.42 },
    { name: '6• riemann dark', hash: 'k=6.&print=jets&chart=riemann&marks=0', angStep: 0.40 },
    { name: '4• plane dark', hash: 'k=4.&print=jets&marks=0', angStep: 0.42 },
    { name: '8• plane dark', hash: 'k=8.&print=jets&marks=0', angStep: 0.42 },
    { name: '*6• plane dark', hash: 'k=*6.&print=jets&marks=0', angStep: 0.42 },
  ];

  const badSpin = [];
  const spinSummary = [];
  for (const c of spinCases) {
    const { ctx, page } = await stepped(c.hash, 'pixel-10-frame');
    const res = await page.evaluate(async (angStep) => {
      const S = window.__step;
      const f = window.orbiflow;
      const canvas = document.getElementById('c2');
      const box = canvas.getBoundingClientRect();
      const cx = box.left + box.width * 0.5;
      const cy = box.top + box.height * 0.5;
      const r = Math.min(box.width, box.height) * 0.42;
      const send = (type, ang, down) => canvas.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        clientX: cx + r * Math.cos(ang), clientY: cy + r * Math.sin(ang),
        pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0,
      }));
      let ang = 0;
      await S.frame(() => send('pointerdown', ang, 1));
      // Smooth three-frame ramp into steady fast spin before resetting ghost meter
      for (const frac of [0.5, 1.0, 1.0]) {
        ang += angStep * frac;
        await S.frame(() => send('pointermove', ang, 1));
      }
      f.fidelity.reset();
      for (let i = 0; i < 6; i++) {
        ang += angStep;
        await S.frame(() => send('pointermove', ang, 1));
      }
      const fl = f.fluid();
      const q = f.fidelity.get();
      await S.frame(() => send('pointerup', ang, 0));
      await S.frames(26);      // (a picture that moves is judged with those after it, or 400 ms later)
      return {
        steps: fl?.flowTaps?.steps ?? 0,
        passes: fl?.flowTaps?.passes ?? 0,
        ghostFrames: q?.ghost?.ghostFrames ?? -1,
        ghostMax: q?.ghost?.maxScore ?? -1,
        pops: f.fidelity.get()?.pops ?? 0,
      };
    }, c.angStep);
    await ctx.close();

    const good = res.steps >= 1.90 && res.ghostFrames === 0 && res.ghostMax <= 0.32 && res.pops === 0;
    if (!good) badSpin.push(`${c.name}: ${JSON.stringify(res)}`);
    spinSummary.push(`${c.name}(steps=${res.steps.toFixed(2)},gf=${res.ghostFrames},gmax=${res.ghostMax.toFixed(3)})`);
  }

  ok(badSpin.length === 0,
    'rosettes (6• dark/light/riemann, 4•, 8•, *6•) fast touch spin keeps soft-ended tent without ghosting at Pixel 10 dimensions',
    badSpin.length ? badSpin.join(' | ') : spinSummary.join(', '));

  // 2. High-zoom gradual quality transitions (4*2 and peers *532, 3333)
  const tierCases = [
    {
      name: '4*2 ipad z=4.5 t0->t1',
      hash: 'k=4*2&print=jets&z=4.5',
      device: 'ipad-chrome',
      init: { card: 'Apple GPU', ipad: true, alike: true },
      fromTier: 0,
      toTier: 1,
      span: 0.22,
      framesAfter: 4,
    },
    {
      name: '4*2 pixel-10 z=6.0 t0->t1',
      hash: 'k=4*2&print=jets&z=6.0',
      device: 'pixel-10',
      init: { card: 'PowerVR D-Series DXT-48-1536', ipad: false, alike: true },
      fromTier: 0,
      toTier: 1,
      span: 0.18,
      framesAfter: 4,
    },
    {
      name: '*532 globe ipad z=3.5 t0->t1',
      hash: 'k=*532&chart=globe&print=jets&z=3.5',
      device: 'ipad-chrome',
      init: { card: 'Apple GPU', ipad: true, alike: true },
      fromTier: 0,
      toTier: 1,
      span: 0.20,
      framesAfter: 4,
    },
    {
      name: '3333 uhp pixel-10 z=2.5 t1->t2',
      hash: 'k=3333&chart=uhp&print=jets&tc=t3.1.0.0&v=0_-0.181506_0.068081_-0.320445&z=2.5',
      device: 'pixel-10',
      init: { card: 'PowerVR D-Series DXT-48-1536', ipad: false, alike: true },
      fromTier: 1,
      toTier: 2,
      span: 0.14,
      framesAfter: 40,
    },
  ];

  const badTier = [];
  const tierSummary = [];
  for (const tc of tierCases) {
    const ctx = await browser.newContext(contextOf(pickDevices(tc.device)[0]));
    await ctx.addInitScript(steppedInit, tc.init);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${baseFor({ shipped: true })}?tier=${tc.fromTier}#${tc.hash}`, { waitUntil: 'load' });
    await page.evaluate(async (span) => {
      const S = window.__step;
      await S.frames(180);
      window.orbiflow.fidelity.reset();
      S.hand = S.sway({ period: 160, span });
      await S.frames(20, () => S.hand());
    }, tc.span);

    const readSharp = async () => sharpnessOf(await pictureOf(page, { hand: true })), stepPct = (now, was) => 100 * (now / Math.max(1e-6, was) - 1);
    const before = [await readSharp(), await readSharp(), await readSharp()], swayPct = stepPct(before[2], before[0]) / 2;
    let prevSharp = before[2];
    await page.evaluate((toTier) => { window.orbiflow.perf.tier(toTier); }, tc.toTier);
    let maxJumpPct = 0;
    for (let k = 0; k < tc.framesAfter; k++) {
      const curSharp = await readSharp();
      const pct = Math.abs(stepPct(curSharp, prevSharp) - swayPct);
      if (pct > maxJumpPct) maxJumpPct = pct;
      prevSharp = curSharp;
    }
    const pops = await page.evaluate(() => window.orbiflow.fidelity.get()?.pops ?? 0);
    await ctx.close();

    const good = maxJumpPct <= 4 && pops === 0;
    if (!good) badTier.push(`${tc.name}: maxJumpPct=${maxJumpPct.toFixed(2)}% pops=${pops}`);
    tierSummary.push(`${tc.name}(maxJump=${maxJumpPct.toFixed(2)}%,pops=${pops})`);
  }

  ok(badTier.length === 0,
    'high-zoom 4*2 and peers (*532, 3333 UHP) step quality smoothly without abrupt sharpness cliffs or pops',
    badTier.length ? badTier.join(' | ') : tierSummary.join(', '));
  ok(errors.length === err0, 'no console or page errors during rosette spin and high-zoom quality sweep', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
