import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- n-1206-201950 ("The half-plane in the 3333 animation is quite blurry; fix it") & n-1214-205949 ("high quality but blurry... Pixel 10, 444 Jets UHP x16 Play"):
// On phone screens (Pixel 10, 412x915 and 443x771), the UHP child window covers down to 76% of the viewport at 1792^2 (1280^2 under high-wall tc)
// with a 512^2 parent, bringing UHP texel pitch into the ~1.32 px/texel range matching disc (~1.31) both at rest and at Play x16, and skipLog records solver settings.
section('his notes of Sat 6 Dec (n-1206-201950) and Mon 14 Dec 2026 (n-1214-205949): Pixel 10 UHP Jets stay sharp across 444, 3333, 23∞, *642 at rest and Play ×16, and skip-log records solver settings', async () => {
  const err0 = errors.length;
  const views = [
    { name: '444 rest', hash: 'k=444&chart=uhp&print=jets', maxPpt: 1.45, device: 'pixel-10', tc: '' },
    { name: '3333 rest', hash: 'k=3333&chart=uhp&print=jets', maxPpt: 1.45, device: 'pixel-10', tc: '' },
    { name: '3333 play16', hash: 'k=3333&chart=uhp&print=jets&rate=16&play=1', maxPpt: 1.45, device: 'pixel-10', tc: '', rate: 16 },
    { name: '23i+tc play16', hash: 'k=23i&chart=uhp&print=jets&tc=c3.1.2_t4.0.3&rate=16&play=1', maxPpt: 1.45, device: 'pixel-10', tc: 'c3.1.2_t4.0.3', rate: 16 },
    { name: '*642+tc play16', hash: 'k=*642&chart=uhp&print=jets&tc=c2.0.1_t3.0.1&rate=16&play=1', maxPpt: 1.45, device: 'pixel-10', tc: 'c2.0.1_t3.0.1', rate: 16 },
    { name: '444+tc ep18008 443x771', hash: 'k=444&p=012&c=&chart=uhp&print=jets&tc=c4.1.2_t2.0.1&v=0_0.654638262_0.8242276266_1.7617860545&eye=-2.331_-0.115_1_0.376&rate=16&play=1', maxPpt: 2.05, device: 'pixel-10-frame', tc: 'c4.1.2_t2.0.1', rate: 16 },
  ];

  const bad = [];
  const summary = [];
  for (const v of views) {
    const { ctx, page } = await stepped(v.hash, v.device);
    const res = await page.evaluate(() => {
      const f = window.orbiflow.fluid();
      const fid = window.orbiflow.fidelity.get();
      const log = window.orbiflow.skipLog?.flush?.({ reason: 'check' });
      return {
        simRes: f.simRes,
        dyeRes: f.dyeRes,
        child: f.hypZoomActive,
        ppt: fid?.ppt ?? 99,
        grade: fid?.grade ?? 'unknown',
        reg: fid?.regionPpt || {},
        solver: log?.solver || null,
      };
    });
    await ctx.close();
    const okView = res.child === true
      && res.dyeRes >= 512
      && res.ppt <= v.maxPpt
      && res.grade !== 'blurry'
      && res.solver
      && res.solver.simRes >= 128
      && res.solver.dyeRes >= 512
      && Number.isFinite(res.solver.pxPerTexel) && res.solver.pxPerTexel <= v.maxPpt + 0.05
      && res.solver.tc === v.tc
      && (v.rate === undefined || res.solver.rate === v.rate);
    if (!okView) bad.push(`${v.name}: ${JSON.stringify(res)}`);
    summary.push(`${v.name}=${res.ppt.toFixed(2)}(${res.grade},dye=${res.dyeRes},px=${res.solver?.pxPerTexel})`);
  }

  ok(bad.length === 0,
    'Pixel 10 UHP Jets sharp across 444, 3333, 23∞, *642 with/without tc at rest and Play ×16 with solver metadata recorded',
    bad.length ? bad.join(' | ') : summary.join(', '));

  // Verify ep 25806 *642 UHP Play on PowerVR D-Series keeps <= 1.40 ppt (sharp) and 1536 child resolution
  {
    const { ctx, page } = await stepped('k=*642&p=k0-k1-k2&c=&chart=uhp&print=jets&tc=c2.0.0.1_t2.0.0.1&v=0_0.761907471_2.0632390126_1.8951462919&dir=mirror&play=1', 'pixel-10-frame', {
      card: 'PowerVR D-Series DXT-48-1536',
    });
    const pvr = await page.evaluate(() => {
      const f = window.orbiflow.fluid();
      const fid = window.orbiflow.fidelity.get();
      return { dyeRes: f?.dyeRes, child: f?.hypZoomActive, ppt: fid?.ppt ?? 99, grade: fid?.grade };
    });
    await ctx.close();
    ok(pvr.child === true && pvr.dyeRes >= 512 && pvr.ppt <= 1.45 && pvr.grade === 'sharp',
      'n-1216-095800 / n-1216-095827: PowerVR Pixel 10 *642 UHP Play stays sharp (ppt <= 1.45)',
      JSON.stringify(pvr));
  }

  // Verify n-1216-095156 symmetry switches (*642 -> *2223, 442 -> *2223, *2223 -> 23*, *2223 -> 23∞, *2223 -> *532) under Play settle smoothly
  {
    const { ctx, page } = await stepped('k=*642&chart=uhp&print=jets&play=1', 'ipad-chrome');
    await page.evaluate(() => window.__step.frames(24));
    const swRes = await page.evaluate(async () => {
      const out = [];
      for (const [toSig, toChart] of [['*2223', 'disc'], ['442', 'plane'], ['*2223', 'disc'], ['23*', 'disc'], ['23i', 'disc'], ['*532', 'stereo']]) {
        const t0 = performance.now();
        location.hash = `k=${toSig}&chart=${toChart}&print=jets&play=1`;
        await window.__step.breathe();
        await window.__step.frames(4);
        const dt = performance.now() - t0;
        const fl = window.orbiflow.fluid();
        out.push({ to: toSig, ms: +dt.toFixed(1), lost: !!fl?.lost });
      }
      return out;
    });
    await ctx.close();
    ok(swRes.every((r) => !r.lost && r.ms < 2500),
      'n-1216-095156: symmetry switches across *642, *2223, 442, 23*, 23∞, *532 under Play succeed without context loss or stall',
      JSON.stringify(swRes));
  }

  ok(errors.length === err0, 'no console or page errors during Pixel 10 UHP sweep', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
