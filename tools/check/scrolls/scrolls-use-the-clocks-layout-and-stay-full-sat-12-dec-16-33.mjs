import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, ok, waitFrames, openBare, pickPrint, rest, snap, diff, inked } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';

section('Scrolls use the Clocks layout and stay full (Sat 12 Dec, 16:33)', async () => {
  const { makeModel } = await import(path.join(here, '..', 'src', 'model.js'));
  const { sphereSubtype, sphereChartsFor } = await import(path.join(here, '..', 'src', 'sphere-chart.js'));
  const { euclidSubtype, euclidChartsFor } = await import(path.join(here, '..', 'src', 'euclid-chart.js'));
  // All charts of each geometry and both spherical families. Compare the whole
  // picture to Clocks at half a period, when its band is full from end to end.
  const charts = m => m.kind === 'S' ? sphereChartsFor(sphereSubtype(m))
    : m.kind === 'E' ? euclidChartsFor(euclidSubtype(m)) : CHART.CHARTS;
  for (const device of pickDevices('ipad-chrome,pixel-10')) {
    const { ctx, page: p } = await openBare(contextOf(device, { colorScheme: device.touch && device.viewport.width < 600 ? 'light' : 'dark' }),
      'k=22&print=clocks&v=-0.1983554_0.1370977_-0.0997313_0.9653564&eye=-0.443_0.316_1_0.468');
    const bad = [];
    let count = 0;
    for (const sig of ['22', '*532', '4*2', 'ii', '*4.', '23i', 'ff', 'o2']) {
      for (const chart of charts(makeModel(sig))) {
        if (count++) {
          await p.evaluate(h => { location.hash = h; }, `k=${sig}&print=clocks&chart=${chart}&marks=0`);
          await p.waitForFunction(c => window.orbiflow.state().chart === c && window.orbiflow.state().print === 'clocks', chart);
        }
        await rest(p);
        // (since Tue 22 Dec 2026 a hyperbolic surface's scrolls are worked out at every pixel, by a program made behind the page's back:
        // its pixels and the older painter's, which draws until it is there, round a dot by the rim differently)
        await p.evaluate(() => window.orbiflow.waitShaders()); await waitFrames(p, 3);
        const full = await p.evaluate(() => {
          const a = window.orbiflow;
          return a.clocks(a.clocks().period / 2);
        });
        await snap(p, 'filled');
        await p.evaluate(() => { window.orbiflow.clocks(null); window.orbiflow.setPrint('scrolls'); });
        await rest(p);
        const now = await p.evaluate(() => ({ s: window.orbiflow.state(), layout: window.orbiflow.clocks() }));
        await snap(p, 'staticScrolls');
        const changed = await diff(p, 'filled', 'staticScrolls');
        await waitFrames(p, 4);
        await snap(p, 'later');
        const drift = await diff(p, 'staticScrolls', 'later');
        // Cached Clocks layers and a single Scrolls pass can round a few edge
        // pixels differently (0.05% on Peirce at phone size). Positions and
        // sizes must match exactly, with zero drift between static frames.
        if (!(now.s.print === 'scrolls' && now.s.chart === chart && now.layout.still && now.layout.on &&
            full.drawn > 0 && now.layout.drawn === full.drawn && JSON.stringify(now.layout.at) === JSON.stringify(full.at) &&
            changed <= 0.001 && drift === 0)) bad.push(`${sig}/${chart}: ${full.drawn}→${now.layout.drawn}, changed ${(100 * changed).toFixed(2)}%, drift ${drift}`);
      }
    }
    ok(!bad.length, `${device.id} – Scrolls match the filled Clocks in place, size and ink across ${count} views and stay still`, bad.join(', '));
    // The Scrolls have an assignment's colours and not its times, which wait for the Clocks (his note of Sat 12 Dec 2026, 22:00).
    const tc = 'c2.0.1.0_t2.1.0.1';
    await p.evaluate(t => { location.hash = 'k=*632&print=clocks&marks=0&tc=' + t; }, tc);
    await p.waitForFunction(() => window.orbiflow.state().print === 'clocks' && window.orbiflow.clocks().index === 4);
    const assignment = () => p.evaluate(() => {
      const f = window.orbiflow, c = f.clocks(), s = f.state();
      return { print: s.print, active: f.tc().text, link: new URLSearchParams(s.address).get('tc'),
        key: !document.getElementById('print-tc').hidden, still: c.still, count: c.classes.length,
        phases: [...new Set(c.classes.map(k => k.phase))], inks: new Set(c.classes.map(k => k.colour)).size };
    });
    const before = await assignment();
    await pickPrint(p, 'scrolls'); await rest(p);
    const plain = await assignment();
    await pickPrint(p, 'clocks'); await rest(p);
    const after = await assignment();
    const assigned = a => a.print === 'clocks' && a.key && !a.still && a.link === tc && a.active === tc &&
      a.count === 4 && a.inks === 2 && a.phases.length === 2 && Math.abs(Math.abs(a.phases[0] - a.phases[1]) - 0.5) < 1e-6;
    ok(assigned(before) && assigned(after) && plain.print === 'scrolls' && plain.still && plain.key &&
      plain.link === tc && plain.active === tc && plain.inks === 2 && plain.phases.length === 1 && plain.phases[0] === 0.5,
      `${device.id} – Scrolls has both inks with every scroll full, and Clocks recovers both inks and half-period offsets`,
      `(${before.count} → ${plain.count} → ${after.count} kinds of copy; in Scrolls ${plain.inks} inks, full at ${plain.phases.join(' ')})`);
    // These rosettes exceed the fluid shader's limit. Scrolls still has one copy per wedge.
    for (const sig of ['*7.', '.14.']) {
      await p.evaluate(h => { location.hash = h; }, 'k=' + sig + '&print=scrolls&marks=0');
      await waitFrames(p, 3);
      await rest(p);
      const a = await p.evaluate(() => window.orbiflow.clocks());
      ok(a.still && a.drawn === 14 && (await inked(p, 'c2')) > 6, `${device.id} – ${sig} has all fourteen scrolls without a fluid domain`, `(${a.drawn} drawn)`);
    }
    // n-1213-082653: 10-cut 2222222222222 and peer multi-pants orbifolds across Cut <-> Surface and drags keep unique non-overlapping Scrolls and clean Surface meshes.
    {
      const n1213Hash = 'k=2222222222222&p=f0-f1-c1.f8-f9-c2.c2-f10-c3.f11-f12-c4.c3-c4-c5.f4-f3-c6.c5-c7-c8.c1-c8-f2.f6-f5-c9.c7-c9-c10.c10-f7-c6&c=3.35609_0.5_0/3.35609_0_0/5.17261_0_0/3.35609_0_0/6.69945_0.5_0/3.35609_-0.009_1/6.69945_0.18933_0/5.17261_0_0/3.35609_0.006_2/8.36479_-0.22498_0&print=scrolls&marks=0&sf=14.0924968347_21.2606713387_-2.5434336086_1&a=0_0_-1.5708_-1.5708_-1.5708_1.5708_-1.5708_0.5527_0_0_0_0_0&v=4_2.9373632859_1.3094741918_0.9119942115&eye=2.966_0.151_1_2.031&g=0127Z89YX';
      const cutBad = [];
      for (const [label, h] of [['2222222222222(n-1213-082653)', n1213Hash], ['222222', 'k=222222&print=scrolls&marks=0'], ['22222', 'k=22222&print=scrolls&marks=0'], ['3333', 'k=3333&print=scrolls&marks=0'], ['oo', 'k=oo&print=scrolls&marks=0']]) {
        await p.evaluate(hash => { location.hash = hash; }, h + '&tab=surface');
        await waitFrames(p, 3);
        await p.evaluate(() => window.orbiflow.setDecompose(true));
        await waitFrames(p, 2);
        await p.evaluate(() => window.orbiflow.setMain('pattern'));
        await waitFrames(p, 2);
        await rest(p);
        const box = await p.locator('#c2').boundingBox();
        if (box && box.width > 20) {
          await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
          await p.mouse.down();
          for (let i = 1; i <= 6; i++) {
            await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * (0.5 + 0.03 * i));
            await waitFrames(p, 1);
          }
          await p.mouse.up();
          await waitFrames(p, 2);
        }
        await p.evaluate(() => window.orbiflow.setDecompose(false));
        await waitFrames(p, 3);
        await rest(p);
        const st = await p.evaluate(() => {
          const cl = window.orbiflow.clocks(), fg = window.orbiflow.fidelity?.get?.(), m3 = window.orbiflow.stage3?.meshStats?.();
          const at = (cl.at || []).filter(v => v.px >= 12);
          let overlap = 0;
          for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) {
            if (Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y) <= 0.55 * Math.sqrt(at[i].px * at[j].px)) overlap++;
          }
          return { drawn: cl.drawn, lost: cl.lost, pops: cl.pops, ghosts: fg?.ghost?.ghostFrames || 0, overlap, m3 };
        });
        if (!(st.drawn > 0 && st.lost === 0 && st.pops === 0 && st.ghosts === 0 && st.overlap === 0 && (!st.m3 || (st.m3.nonFiniteVerts === 0 && st.m3.zeroAreaTris === 0)))) {
          cutBad.push(`${label}: drawn=${st.drawn} lost=${st.lost} pops=${st.pops} ghosts=${st.ghosts} overlap=${st.overlap}`);
        }
      }
      ok(!cutBad.length, `${device.id} – Cut to Surface and drag on 10-cut 2222222222222 and multi-pants peers keep unique non-overlapping Scrolls (n-1213-082653)`, cutBad.join(', '));
    }
    await ctx.close();
  }
}, 20);
