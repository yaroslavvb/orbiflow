import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest } from '../harness.mjs';

// ---- n-1214-131207: fast-spinning 3D surfaces show no sawtooth alias teeth or flank bands ----
// Before per-moment arc-hull gather in blur3.js/gl3.js, a single straight-chord hull from t=0 to t=1
// missed the outward-curved arc of spinning cone tips and let later moments overwrite earlier flanks
// in wayFbo's depth buffer, triggering surfaceAliasRisk (5–6 teeth, 16–30 CSS px period) on 3333.
section('his note of Mon 14 Dec 2026, 13:12 (n-1214-131207): spinning a 3D surface fast shows a smooth arc with no sawtooth teeth or stepped flank bands', async () => {
  const err0 = errors.length;
  // (and the stage's programs are made, and have drawn once: it is up while they still are, and a crop is waited for no longer than 240 ms)
  const ready3 = async (P) => {
    await P.waitForFunction(() => !!(window.orbiflow?.stage?.pose && window.orbiflow?.stage?.blurInfo), null, { timeout: 15000 });
    await P.waitForFunction(() => !window.orbiflow.stage.warm() && !window.orbiflow.stage.firstDraw(), null, { polling: 100, timeout: 60000 });
  };
  // probeAlias returns immediately. Only the callback means that the GPU
  // supplied the crop. Its own deadline is 240 ms, before this safety timer.
  const installReader = P => P.evaluate(() => {
    window.__readAlias = (tick, dark) => new Promise(resolve => {
      const timeout = setTimeout(() => resolve({ completed: false }), 500);
      const finish = result => { clearTimeout(timeout); resolve(result); };
      const queued = window.orbiflow.stage.probeAlias(tick, risk => finish({ completed: true, risk }), dark);
      if (!queued) finish({ completed: false });
    });
  });
  const HASH_3333 = 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets&v=0_2.7682030894_0.6110204499_-2.37970828&eye=2.532_0.748_1_-2.614&tab=surface&coat=plane';

  // 1. Exact reported 3333 view across speeds (0.25..1.00 rad), axes (az, el, diag), dark & light themes,
  //    plus 32-frame ground-truth accuracy check at dAz = 0.65.
  const themeHits = [];
  let truth = null;
  for (const scheme of ['dark', 'light']) {
    const dark = scheme === 'dark';
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0], { colorScheme: scheme }), HASH_3333);
    await ready3(P);
    await rest(P);
    await installReader(P);
    const res = await P.evaluate(async ([isDark, wantTruth]) => {
      const S = window.orbiflow.stage;
      const v0 = { ...S.view };
      let tick = performance.now() + 1000;
      const hits = [];
      let probed = 0;
      for (const dAz of [0.25, 0.45, 0.65, 0.85, 1.00]) {
        for (const [axis, v1] of [
          ['az', { ...v0, az: v0.az + dAz }],
          ['el', { ...v0, el: v0.el + dAz * 0.7 }],
          ['diag', { ...v0, az: v0.az + dAz * 0.7, el: v0.el + dAz * 0.5 }],
        ]) {
          S.expose(v1, v0);
          tick += 500;
          const got = await window.__readAlias(tick, isDark);
          if (got.completed) probed++;
          if (got.risk) hits.push({ dAz, axis, ...got.risk });
        }
      }
      let tr = null;
      if (wantTruth) {
        const A = v0, B = { ...v0, az: v0.az + 0.65 };
        const c = S.canvas, o = document.createElement('canvas');
        o.width = c.width; o.height = c.height;
        const g = o.getContext('2d', { willReadFrequently: true });
        const bg = isDark ? '#131317' : '#ffffff';
        const grab = () => { g.fillStyle = bg; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); return g.getImageData(0, 0, o.width, o.height).data; };
        S.expose(B); const sharp = grab().slice();
        S.expose(B, A); const smear = grab().slice();
        // (added up as light: blur3.js, seen. Until Thu 24 Dec 2026 it was the mean of the screen's own numbers, which is too dark where a bright flank passes over the dark ground)
        const light = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)), shown = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
        const N = 32, acc = new Float32Array(sharp.length);
        for (let k = 0; k < N; k++) { S.expose(S.viewBetween(A, B, (k + 0.5) / N)); const d = grab(); for (let i = 0; i < d.length; i++) acc[i] += light[d[i]]; }
        let eS = 0, eB = 0, n = 0;
        for (let i = 0; i < acc.length; i += 4) {
          let dS = 0, dB = 0;
          for (let j = 0; j < 3; j++) { const t = shown(acc[i + j] / N); dS += Math.abs(sharp[i + j] - t); dB += Math.abs(smear[i + j] - t); }
          if (dS > 6 || dB > 6) { n++; eS += dS / 3; eB += dB / 3; }
        }
        tr = { smearErr: eB / Math.max(1, n), sharpErr: eS / Math.max(1, n), n };
      }
      S.expose(v0);
      return { probed, hits, tr };
    }, [dark, dark]);
    if (dark) truth = res.tr;
    themeHits.push({ scheme, probed: res.probed, hits: res.hits });
    await ctx.close();
  }
  ok(
    themeHits.every((t) => t.probed >= 12 && t.hits.length === 0),
    '3333 fast spins (0.25–1.00 rad across az, el, and diagonal, dark and light) report zero surface-alias teeth',
    `(${themeHits.map((t) => `${t.scheme}: ${t.probed} probed, ${t.hits.length} hits`).join('; ')})`,
  );
  ok(
    truth && truth.n > 50000 && truth.smearErr < 3.5 && truth.smearErr < truth.sharpErr / 8,
    '3333 fast spin (0.65 rad) matches 32-frame ground truth across tips and flanks',
    truth ? `(mean error ${truth.smearErr.toFixed(2)} of 255 vs sharp ${truth.sharpErr.toFixed(2)}, ${truth.n} px)` : '(no truth)',
  );

  // 2. Principle 0 sweep across distinct 3D surface families (cone bowls, handles, mirrors, open funnels, spherical, Euclidean)
  //    Tilt the view (el=0.65, roll=1.2) so the upper outline swings across the screen during fast spins (not pinned on the Y-axis).
  const FAMILIES = [
    ['234567', 'k=234567&p=01a.a2b.b3c.c45&c=3.53323_-0.258_1/4.73155_0_0/4.29601_0_0&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
    ['o**', 'k=o**&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
    ['222i', 'k=222i&p=01a.a23&c=1.76275_0_0&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
    ['*iii', 'k=*iii&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
    ['2222', 'k=2222&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
    ['532', 'k=532&eye=0.4_0.65_1_1.2&tab=surface&coat=plane'],
  ];
  const famResults = [];
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), FAMILIES[0][1]);
    for (const [sig, hash] of FAMILIES) {
      await P.evaluate((h) => { location.hash = h; }, hash);
      await P.waitForTimeout(250);
      await ready3(P);
      await rest(P);
      await installReader(P);
      const r = await P.evaluate(async () => {
        const S = window.orbiflow.stage;
        const v0 = { ...S.view };
        let tick = Math.max(window.__aliasTick || 0, performance.now()) + 1000;
        const hits = [];
        let probed = 0, maxMoments = 0, maxTaps = 0;
        for (const d of [0.45, 0.65, 0.85]) {
          S.expose({ ...v0, az: v0.az + d, el: v0.el + d * 0.35 }, v0);
          const bi = S.blurInfo();
          if (bi.moments > maxMoments) maxMoments = bi.moments;
          if (bi.taps > maxTaps) maxTaps = bi.taps;
          tick += 500;
          const got = await window.__readAlias(tick, true);
          if (got.completed) probed++;
          if (got.risk) hits.push({ d, ...got.risk });
        }
        window.__aliasTick = tick;
        S.expose(v0);
        return { probed, hits, maxMoments, maxTaps };
      });
      famResults.push({ sig, ...r });
    }
    await ctx.close();
  }
  ok(
    famResults.every((r) => r.maxMoments >= 6 && r.hits.length === 0) && famResults.filter((r) => r.probed > 0).length >= 5,
    'fast spins across hyperbolic bowls, handles, open funnels, plates, spherical and Euclidean surfaces show zero alias teeth',
    `(${famResults.map((r) => `${r.sig}: K=${r.maxMoments} taps=${r.maxTaps} probed=${r.probed} hits=${r.hits.length}`).join('; ')})`,
  );

  // 3. Canonical device sweep (ipad-chrome and pixel-10) + real pointer fast fling anomaly check on 3333
  const devResults = [];
  // Keep the horizontal control. On narrow screens its projected tooth
  // spacing can stay below 6 CSS px. Require a completed reading on the
  // steep diagonal as well as on the direct exposure for each size.
  // (on the phone the diagonal has none to give since the pillow is rounder, Tue 22 Dec 2026: its topmost corner goes 1.2 to 4.3 px
  // from one moment to the next, and under 6 the probe does not look, for teeth so close are no teeth: surface-alias.js, MIN_PERIOD)
  for (const devId of ['ipad-chrome', 'pixel-10']) for (const diagonal of [false, true]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices(devId)[0]), HASH_3333);
    await ready3(P);
    await rest(P);
    await installReader(P);
    const r = await P.evaluate(async diagonal => {
      const S = window.orbiflow.stage;
      const v0 = { ...S.view };
      S.expose({ ...v0, az: v0.az + 0.65 }, v0);
      const bi = S.blurInfo();
      const got = await window.__readAlias(performance.now(), true);
      S.expose(v0);
      // Let the direct exposure's 350 ms cooldown expire before the
      // gesture. Use the real clock for both in this browser context.
      await new Promise(resolve => setTimeout(resolve, 370));
      // Real pointer fast drag + fling on #c3
      const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect();
      const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
      window.orbiflow.fidelity.reset();
      const before = window.orbiflow.fidelity.get();
      const steps = diagonal ? 5 : 10;
      const ev = (type, step, ts) => {
        const pos = step - Math.floor(steps / 2);
        const e = new PointerEvent(type, { pointerId: 91, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
          clientX: cx + pos * (diagonal ? 14 : 36), clientY: cy + pos * (diagonal ? 72 : 0) });
        Object.defineProperty(e, 'timeStamp', { value: ts });
        c3.dispatchEvent(e);
      };
      const t0 = performance.now();
      ev('pointerdown', 0, t0);
      let sawSmear = false;
      for (let i = 1; i <= steps; i++) {
        ev('pointermove', i, t0 + i * 16);
        await new Promise((res) => requestAnimationFrame(res));
        if (S.blurInfo().blurActive && S.blurInfo().moments >= 4) sawSmear = true;
      }
      ev('pointerup', steps, t0 + steps * 16 + 5);
      await new Promise((res) => setTimeout(res, 250));
      const after = window.orbiflow.fidelity.get();
      const flingReads = after.surfaceAliasChecks - before.surfaceAliasChecks;
      const flingQueued = after.surfaceAliasQueued - before.surfaceAliasQueued;
      const flingRisks = after.surfaceAliasRisks - before.surfaceAliasRisks;
      const anoms = (after.anomalies || []).filter((a) => a.kind === 'surface-alias-risk');
      return { moments: bi.moments, taps: bi.taps, ...got, sawSmear, flingReads, flingQueued, flingRisks, flingAliasAnoms: anoms.length };
    }, diagonal);
    devResults.push({ devId: devId + (diagonal ? '/diagonal' : '/horizontal'), diagonal, ...r });
    await ctx.close();
  }
  ok(
    devResults.every((r) => r.moments >= 6 && r.completed && r.risk === null && (!r.diagonal || r.devId.startsWith('pixel') || r.flingReads > 0) &&
      r.flingRisks === 0 && r.sawSmear && r.flingAliasAnoms === 0),
    'at iPad and Pixel 10 sizes, direct and diagonal reads complete and neither fling produces a risk alert',
    `(${devResults.map((r) => `${r.devId}: K=${r.moments} taps=${r.taps} completed=${r.completed} flingReads=${r.flingReads}/${r.flingQueued} risk=${r.risk ? 'HIT' : 'null'} flingSmear=${r.sawSmear} anoms=${r.flingAliasAnoms}`).join('; ')})`,
  );

  ok(errors.length === err0, 'no page error through the fast-spin surface sweep', errors.slice(err0).join('; '));
}, 18);
