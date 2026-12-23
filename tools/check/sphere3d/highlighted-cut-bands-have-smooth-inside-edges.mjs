import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest } from '../harness.mjs';

// ---- n-1214-131537: highlighted ball/end cut bands have smooth inside edges ----
// Every ball/end join (ports, necks, mirrors, open funnels, crowns, spikes, cusp horns,
// crosscaps) seats its overlap skirt strictly behind the convex icosphere faces and
// anti-aliases the inner band edge symmetrically in FS_BALL so polygonal sector chords
// never sawtooth across the yellow ring.
section('his note of Mon 14 Dec 2026, 13:15 (n-1214-131537): highlighted cut bands have smooth inside edges across every ball-end join', async () => {
  const err0 = errors.length;
  const ready3 = (P) => P.waitForFunction(() => {
    const s = window.orbiflow?.state?.();
    return !!(s && s.sig && !s.moving && !s.settling && window.orbiflow?.stage?.pose);
  }, null, { timeout: 15000 });

  const HASH_MAIN = 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_-0.226_4&print=chain&marks=0&v=0_0.3863447319_0.5149846874_1.746038839&eye=-0.288_0.341_1_0.108&s=aA&tab=surface&coat=plane';
  const HASH_ZOOM = HASH_MAIN.replace('eye=-0.288_0.341_1_0.108', 'eye=-0.288_0.341_2.5_0.108');

  // 1. Exact reported o** view (1x, 2.5x, coarse slider LOD) in both dark & light themes,
  //    plus pixel-level 48-sector sawtooth & zero-crack probe at 2.5x zoom.
  const themeChecks = [];
  for (const scheme of ['dark', 'light']) {
    const hash = scheme === 'light' ? `${HASH_MAIN}&theme=light` : HASH_MAIN;
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0], { colorScheme: scheme }), hash);
    await ready3(P);
    await rest(P);
    await P.waitForTimeout(250);
    const main = await P.evaluate(() => ({
      cutBand: window.orbiflow.stage.cutBandInfo(),
      reported: window.orbiflow.skipLog.flush('marker')?.diagnostics.cutBands,
      jagged: window.orbiflow.fidelity.get().anomalies.filter((a) => a.kind === 'cut-band-jagged').length,
      mesh: window.orbiflow.stage.meshStats(),
    }));
    await ctx.close();

    const zHash = scheme === 'light' ? `${HASH_ZOOM}&theme=light` : HASH_ZOOM;
    const { ctx: zCtx, page: Z } = await openBare(contextOf(pickDevices('laptop')[0], { colorScheme: scheme }), zHash);
    await ready3(Z);
    await rest(Z);
    await Z.waitForTimeout(250);
    const zoomed = await Z.evaluate(() => {
      const S = window.orbiflow.stage, c = S.canvas;
      const o = document.createElement('canvas');
      o.width = c.width; o.height = c.height;
      const g = o.getContext('2d', { willReadFrequently: true });
      S.expose({ ...S.view });
      g.drawImage(c, 0, 0);
      const img = g.getImageData(0, 0, o.width, o.height).data;
      const dpr = c.width / c.getBoundingClientRect().width;
      const sampleRGBA = (x, y) => {
        const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        if (x0 < 0 || y0 < 0 || x0 + 1 >= o.width || y0 + 1 >= o.height) return [0, 0, 0, 0];
        const out = [0, 0, 0, 0];
        for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
          const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
          const idx = 4 * ((y0 + dy) * o.width + (x0 + dx));
          for (let k = 0; k < 4; k++) out[k] += img[idx + k] * w;
        }
        return out;
      };
      const piece = S.pose.pieces.find((q) => q.ends?.some((e) => e.kind === 'port' && S.deco.selected?.has(e.key)));
      let best = { edges: 0, bare: 0, nTooth: 0, maxToothPx: 0, rmsToothPx: 0 };
      for (const end of piece.ends.filter((e) => e.kind === 'port' && S.deco.selected?.has(e.key))) {
        const [ax, ay, az] = end.dir;
        let e1x = Math.abs(az) < 0.9 ? ay : 0, e1y = Math.abs(az) < 0.9 ? -ax : az, e1z = Math.abs(az) < 0.9 ? 0 : -ay;
        const e1l = Math.hypot(e1x, e1y, e1z); e1x /= e1l; e1y /= e1l; e1z /= e1l;
        const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
        const edges = [];
        let bare = 0;
        const N = 192;
        for (let j = 0; j < N; j++) {
          const ph = (2 * Math.PI * j) / N, cs = Math.cos(ph), sn = Math.sin(ph);
          const ux = e1x * cs + e2x * sn, uy = e1y * cs + e2y * sn, uz = e1z * cs + e2z * sn;
          const pt = (th) => {
            const ca = Math.cos(th), sa = Math.sin(th);
            return [piece.c[0] + piece.R * (ax * ca + ux * sa), piece.c[1] + piece.R * (ay * ca + uy * sa), piece.c[2] + piece.R * (az * ca + uz * sa)];
          };
          const p0 = S.project(pt(end.thB)), p1 = S.project(pt(end.thB + 0.06));
          if (!p0 || !p1) continue;
          const x0 = p0.x * dpr, y0 = p0.y * dpr, x1 = p1.x * dpr, y1 = p1.y * dpr;
          const len = Math.hypot(x1 - x0, y1 - y0);
          if (len < 10 || x0 < 40 || y0 < 40 || x0 > o.width - 40 || y0 > o.height - 40) continue;
          const dx = (x1 - x0) / len, dy = (y1 - y0) / len;
          const pre = sampleRGBA(x0 - dx * 6, y0 - dy * 6), post = sampleRGBA(x1 + dx * 6, y1 + dy * 6);
          if (pre[3] < 250 || post[3] < 250 || pre[0] - pre[2] > -20 || post[0] - post[2] > -20) continue;
          let peakY = -999, rayBare = 0;
          const samples = [];
          for (let s = -6; s <= len + 6; s += 0.25) {
            const px = sampleRGBA(x0 + dx * s, y0 + dy * s);
            if (px[3] < 245) rayBare++;
            const yv = px[0] - px[2];
            if (yv > peakY) peakY = yv;
            samples.push([s, yv]);
          }
          if (peakY < 100) continue;
          bare += rayBare;
          const thr = (pre[0] - pre[2] + peakY) * 0.5;
          let innerPos = null;
          for (let i = 1; i < samples.length; i++) {
            if (samples[i - 1][1] < thr && samples[i][1] >= thr) {
              const [s0, y0v] = samples[i - 1], [s1, y1v] = samples[i];
              innerPos = s0 + (s1 - s0) * (thr - y0v) / (y1v - y0v);
              break;
            }
          }
          if (innerPos !== null) edges.push({ j, innerPos });
        }
        let maxTooth = 0, sumSq = 0, nTooth = 0;
        const byJ = new Map(edges.map((e) => [e.j, e.innerPos]));
        for (const { j, innerPos } of edges) {
          if (j % 4 !== 2) continue;
          const L = byJ.get((j - 2 + N) % N), R = byJ.get((j + 2) % N);
          if (L === undefined || R === undefined) continue;
          const tooth = Math.abs(0.5 * (L + R) - innerPos);
          if (tooth > maxTooth) maxTooth = tooth;
          sumSq += tooth * tooth; nTooth++;
        }
        if (nTooth > best.nTooth) {
          best = { edges: edges.length, bare, nTooth, maxToothPx: +maxTooth.toFixed(3), rmsToothPx: +Math.sqrt(sumSq / Math.max(1, nTooth)).toFixed(3) };
        }
      }
      return {
        cutBand: S.cutBandInfo(),
        jagged: window.orbiflow.fidelity.get().anomalies.filter((a) => a.kind === 'cut-band-jagged').length,
        best,
      };
    });
    await zCtx.close();
    themeChecks.push({ scheme, main, zoomed });
  }

  ok(
    themeChecks.every((t) => t.main.cutBand?.handleEnds === 2 && t.main.cutBand.jagged === 0 && t.main.jagged === 0
      && t.main.reported?.handleEnds === 2 && t.main.reported.jagged === 0 && t.main.reported.selection === 'aA'
      && t.zoomed.cutBand?.handleEnds > 0 && t.zoomed.cutBand.jagged === 0 && t.zoomed.jagged === 0
      && t.main.mesh.nonFiniteVerts === 0 && t.main.mesh.glErr === 0),
    'o** cut handle highlighted (1x and 2.5x, dark and light) reports zero cut-band-jagged anomalies',
    `(${themeChecks.map((t) => `${t.scheme}: measured ends ${t.main.cutBand?.handleEnds}, reported ${t.main.reported?.handleEnds}, zoom ${t.zoomed.cutBand?.handleEnds}`).join('; ')})`,
  );
  ok(
    themeChecks.every((t) => t.zoomed.best.nTooth >= 6 && t.zoomed.best.bare === 0
      && t.zoomed.best.rmsToothPx < 0.5 && t.zoomed.best.maxToothPx < 0.9),
    'rendered inner yellow edge at 2.5x zoom has zero hairline cracks and smooth sub-pixel contour in both themes',
    `(${themeChecks.map((t) => `${t.scheme}: n=${t.zoomed.best.nTooth}, bare=${t.zoomed.best.bare}, rms=${t.zoomed.best.rmsToothPx}px, max=${t.zoomed.best.maxToothPx}px`).join('; ')})`,
  );

  // 2. Principle 0 sweep across all ball-end kinds and cut-highlighted 3D surfaces.
  const SWEEP = [
    ['o** mirror', 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_-0.226_4&tab=surface&coat=plane', 'mirror'],
    ['o port', 'k=o&p=aA.bc&c=2.4_0_1_o0&tab=surface&coat=plane', 'port'],
    ['oo port', 'k=oo&p=aAd.dbc.eEf&c=2_0_1_o0/2.4_0_2_o1&tab=surface&coat=plane', 'port'],
    ['oxx crosscap', 'k=oxx&tab=surface&coat=plane', 'cross'],
    ['3333 spike', 'k=3333&tab=surface&coat=plane', 'spike'],
    ['222i cusp', 'k=222i&tab=surface&coat=plane', 'spike'],
    ['222f funnel', 'k=222f&tab=surface&coat=plane', 'mirror'],
    ['234567 cut', 'k=234567&p=01a.a2b.b3c.c45&c=2.4_0_1/2.4_0_2/2.4_0_3&tab=surface&coat=plane', 'cut'],
  ];
  const sweepOut = [];
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), SWEEP[0][1]);
    for (const [label, hash, kind] of SWEEP) {
      await P.evaluate((h) => { location.hash = h; }, hash);
      await P.waitForTimeout(200);
      await ready3(P);
      const r = await P.evaluate((wantKind) => {
        const S = window.orbiflow.stage;
        let end = null;
        for (const p of S.pose.pieces) {
          for (const e of p.ends || []) {
            if (wantKind === 'cut' ? (e.kind !== 'spike' && e.kind !== 'cross') : e.kind === wantKind) { end = e; break; }
          }
          if (end) break;
        }
        if (end) {
          S.setPose(S.pose, { ...S.deco, selected: new Set([end.key]) });
          const [dx, dy, dz] = end.dir;
          S.view = { az: Math.atan2(dx, dz) + 0.55, el: Math.asin(Math.max(-0.85, Math.min(0.85, dy))) + 0.25, zoom: 1.8, roll: 0 };
          S.render(performance.now());
        }
        return {
          found: !!end,
          cutBand: S.cutBandInfo(),
          mesh: S.meshStats(),
        };
      }, kind);
      await P.waitForTimeout(200);
      const jagged = await P.evaluate(() => window.orbiflow.fidelity.get().anomalies.filter((a) => a.kind === 'cut-band-jagged').length);
      sweepOut.push({ label, ...r, jagged });
    }
    await ctx.close();
  }
  ok(
    sweepOut.every((s) => s.found && (s.cutBand?.jagged ?? 0) === 0 && s.jagged === 0 && s.mesh.nonFiniteVerts === 0 && s.mesh.glErr === 0),
    'every highlighted ball-end kind across orbifold families stays smooth with zero cut-band-jagged hits',
    `(${sweepOut.map((s) => `${s.label}: jagged=${s.jagged}`).join('; ')})`,
  );

  // 3. Multi-device screen sweep (laptop, ipad-chrome, pixel-10) on o** at 1x & 1.8x zoom.
  const devOut = [];
  for (const dev of pickDevices('laptop,ipad-chrome,pixel-10')) {
    const { ctx, page: P } = await openBare(contextOf(dev), HASH_MAIN.replace('eye=-0.288_0.341_1_0.108', 'eye=-0.288_0.341_1.8_0.108'));
    await ready3(P);
    await rest(P);
    await P.waitForTimeout(250);
    const r = await P.evaluate(() => ({
      cutBand: window.orbiflow.stage.cutBandInfo(),
      jagged: window.orbiflow.fidelity.get().anomalies.filter((a) => a.kind === 'cut-band-jagged').length,
      mesh: window.orbiflow.stage.meshStats(),
    }));
    devOut.push({ id: dev.id, ...r });
    await ctx.close();
  }
  ok(
    devOut.every((d) => d.cutBand?.handleEnds > 0 && d.cutBand.jagged === 0 && d.jagged === 0 && d.mesh.nonFiniteVerts === 0 && d.mesh.glErr === 0),
    'multi-device sweep (laptop, ipad-chrome, pixel-10) stays smooth with zero cut-band-jagged hits',
    `(${devOut.map((d) => `${d.id}: measured ends ${d.cutBand?.handleEnds}, jagged=${d.jagged}`).join('; ')})`,
  );
  ok(errors.length === err0, 'no page or console errors across the cut-band sweep', `(${errors.length - err0} new errors)`);
}, 5);
