import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his notes on Clocks shutter black level (*532, n-1212-194952), × Clocks pops (n-1213-090452), and 3333 UHP Scrolls Play x16 (n-1213-085638)', async () => {
  const err0 = errors.length;

  // Measure modal ground sRGB [r,g,b] inside the central 60% of the viewport via __ink.grab (linear -> sRGB).
  const measureGround = (isLight) => {
    const g = window.__ink.grab(1), { w, h, o } = g;
    const srgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.max(0, v), 1 / 2.4) - 0.055);
    const ls = [];
    const y0 = Math.floor(h * 0.2), y1 = Math.floor(h * 0.8), x0 = Math.floor(w * 0.2), x1 = Math.floor(w * 0.8);
    for (let y = y0; y < y1; y += 3) {
      for (let x = x0; x < x1; x += 3) {
        const j = 3 * (y * w + x);
        const r = srgb(o[j]), gr = srgb(o[j + 1]), b = srgb(o[j + 2]);
        ls.push([0.2126 * r + 0.7152 * gr + 0.0722 * b, r, gr, b]);
      }
    }
    ls.sort((a, b) => a[0] - b[0]);
    const idx = Math.floor(ls.length * (isLight ? 0.95 : 0.05));
    const pick = ls[Math.min(ls.length - 1, Math.max(0, idx))] || [0, 0, 0, 0];
    return [Math.round(pick[1]), Math.round(pick[2]), Math.round(pick[3])];
  };

  // -- 1) n-1212-194952: Clocks dark & light ground holds exact black/white across rest <-> moving shutter turns
  {
    const cases = [
      ['*532 globe dark (2-pass)', 'k=*532&print=clocks&marks=0&v=0.0608448_-0.9867136_-0.1414111_0.0519332&z=0.92&rate=8&paused=1', 'laptop', false],
      ['*532 globe light (2-pass)', 'k=*532&print=clocks&marks=0&v=0.0608448_-0.9867136_-0.1414111_0.0519332&z=0.92&rate=8&theme=light&paused=1', 'laptop', true],
      ['*532 stereo dark (1-pass)', 'k=*532&print=clocks&marks=0&chart=stereo&rate=8&paused=1', 'laptop', false],
      ['*532 projdisc dark (1-pass)', 'k=*532&print=clocks&marks=0&chart=projdisc&rate=8&paused=1', 'laptop', false],
      ['*532 lambert dark', 'k=*532&print=clocks&marks=0&chart=lambert&rate=8&paused=1', 'laptop', false],
      ['*642 disc dark', 'k=*642&print=clocks&marks=0&rate=8&paused=1', 'ipad-chrome', false],
      ['*642 klein dark', 'k=*642&print=clocks&marks=0&chart=klein&rate=8&paused=1', 'ipad-chrome', false],
      ['3333 uhp dark', 'k=3333&print=clocks&marks=0&chart=uhp&rate=8&paused=1', 'ipad-chrome', false],
      ['4*2 plane dark', 'k=4*2&print=clocks&marks=0&rate=8&paused=1', 'ipad-chrome', false],
    ];
    const bad = [];
    for (const [label, hash, dev, isLight] of cases) {
      const { ctx, page } = await stepped(hash, dev);
      const res = await page.evaluate(async ({ light, fnSrc }) => {
        const f = window.orbiflow, S = window.__step;
        const measure = eval('(' + fnSrc + ')');
        f.clocks(3.0);
        await S.frames(6);
        const rest = measure(light);
        const btn = document.getElementById('go2');
        if (btn) btn.click();
        await S.frames(28);
        const move = measure(light);
        const cl = f.clocks();
        if (btn) btn.click();
        await S.frames(26);      // (a look at a picture that moves is judged with the looks after it, or 400 ms later)
        const fid = f.fidelity.get();
        const maxD = Math.max(Math.abs(move[0] - rest[0]), Math.abs(move[1] - rest[1]), Math.abs(move[2] - rest[2]));
        return { rest, move, maxD, shutter: cl.shutter, pops: fid.pops };
      }, { light: isLight, fnSrc: measureGround.toString() });
      await ctx.close();
      if (!(res.shutter && res.maxD <= 1 && res.pops === 0)) {
        bad.push(`${label}: rest=${res.rest} move=${res.move} maxD=${res.maxD} shutter=${res.shutter} pops=${res.pops}`);
      }
    }
    ok(bad.length === 0, 'Clocks rest and moving shutter draw identical dark/light ground with 0 pops across globe, stereo, projdisc, lambert, disc, klein, uhp and plane (n-1212-194952)', bad.length ? bad.join('; ') : `(${cases.length} views all maxD<=1, pops=0)`);
  }

  // -- 2) n-1213-090452: × Clocks default globe view on laptop renders fast without pops during fast wheel/Play turns
  {
    const { ctx, page } = await stepped('k=x&print=clocks&marks=0&v=0.3367076_0.0440218_-0.1702123_0.9250502', 'laptop');
    const res = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step, cv = document.getElementById('c2'), r = cv.getBoundingClientRect();
      const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
      await S.frames(10);
      f.fidelity.reset?.();
      let shutterSeen = false;
      for (let burst = 0; burst < 3; burst++) {
        for (let i = 0; i < 24; i++) {
          cv.dispatchEvent(new WheelEvent('wheel', { clientX: cx, clientY: cy, deltaX: 80 * (burst % 2 ? 1 : -1), deltaY: 30, bubbles: true, cancelable: true }));
          await S.frames(1);
          if (f.clocks().shutter === 'own') shutterSeen = true;
        }
        await S.frames(14);
      }
      const fid = f.fidelity.get(), cl = f.clocks();
      return { shutterSeen, copyPops: cl.pops, fidPops: fid.pops, events: fid.events.map((e) => e.kind) };
    });
    await ctx.close();
    ok(res.shutterSeen && res.copyPops === 0 && res.fidPops === 0, '× Clocks globe on laptop runs on sphere shutter with 0 copy pops and 0 fidelity pops under fast wheel rotation (n-1213-090452)', `shutter=${res.shutterSeen} copyPops=${res.copyPops} fidPops=${res.fidPops} events=${res.events.join(',')}`);
  }

  // -- 3) n-1213-085638: 3333 UHP Scrolls Play x16 stays on GPU mesh with reduced rewalks, 0 copy pops, 0 lost walks, 0 mid-Play false pops
  {
    const { ctx, page } = await stepped('k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=scrolls&marks=0&v=1_3.1263878672_1.782230099_0.6662809863&rate=16&play=1', 'ipad-chrome');
    const res = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step;
      await S.frames(30);
      f.fidelity.reset?.();
      const start = f.fidelity.get();
      let meshFrames = 0, copiesSum = 0;
      for (let i = 0; i < 90; i++) {
        await S.frames(1);
        const c = f.clocks();
        if (c.mesh) meshFrames++;
        copiesSum += c.copies;
      }
      const cl = f.clocks(), fid = f.fidelity.get();
      const rewalks = fid.copyChecks - start.copyChecks;
      const aligned = rewalks - (fid.unalignedChecks - start.unalignedChecks);
      const visible = fid.visibleCopyChecks - start.visibleCopyChecks;
      return {
        meshFrames, rewalks, aligned, visible, avgCopies: Math.round(copiesSum / 90), fold: !!cl.fold,
        copyPops: cl.pops, lost: cl.lost, fidPops: fid.pops,
      };
    });
    await ctx.close();
    // (since his notes of Sat 19 Dec 2026, 13:05 and 14:42, Hub #532, the copies are worked out at every pixel and none is walked to:
    // there is no walk to lay over the one before it. A card that cannot do so walks them still)
    ok(res.fold ? res.rewalks === 0 : res.visible > 0 && res.visible <= res.aligned,
      '3333 UHP Scrolls Play x16 compares visible figures on aligned rewalks, where it walks',
      `at every pixel=${res.fold} visible=${res.visible} aligned=${res.aligned}`);
    ok(res.meshFrames >= 85 && (res.fold || (res.rewalks >= 5 && res.rewalks <= 24)) && res.copyPops === 0 && res.lost === 0 && res.fidPops === 0,
      '3333 UHP Scrolls Play x16 stays on WebGL mesh with reduced rewalks, 0 copy pops, 0 lost audits and 0 false Play pops (n-1213-085638)',
      `mesh=${res.meshFrames}/90 rewalks=${res.rewalks}/90 copies=${res.avgCopies} copyPops=${res.copyPops} lost=${res.lost} fidPops=${res.fidPops}`);
  }

  ok(errors.length === err0, 'no page or script errors during Wave 2 Clocks/Scrolls checks', errors.slice(err0).join('; '));
});
