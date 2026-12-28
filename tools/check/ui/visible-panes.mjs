import { contextOf, pick } from '../../lib/devices.mjs';
import { base, errors, ok, openBare, programsMade, rest, section, waitFrames } from '../harness.mjs';
import { shapeOf } from '../helpers/cut-shape.mjs';
import { linesAt, sidesOf } from '../helpers/open-seams.mjs';

// n-1214-091733 / n-1214-131537. The same Cut can expose one or both
// canvases. The fullscreen class can cover a pane that is still drawing.
section('Visible panes in visual telemetry across Cut, fullscreen and the catalog', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const err0 = errors.length;
  const scrolls = 'k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&print=scrolls&marks=0&v=3_-0.8243916748_0.7416255448_-2.9318342775&eye=3.113_0.282_0.91_1.063';
  for (const device of pick('pixel-10,ipad-chrome')) {
    const { ctx, page } = await openBare(contextOf(device), scrolls + '&dec=1', true, { shipped: true });
    try {
      const split = device.id === 'ipad-chrome';
      const check = async (label, panes) => {
        await waitFrames(page, 3);
        // Separate the transition from the new layout's own observation.
        await page.evaluate(() => {
          const log = window.orbiflow.skipLog;
          if (log.getEndpoint() !== '') throw new Error('Expected local telemetry only');
          log.flush('marker');
        });
        await waitFrames(page, 3);
        const seen = await page.evaluate(() => {
          const e = window.orbiflow.skipLog.flush('marker');
          return { panes: e.diagnostics.visiblePanes, cut: e.decomposing,
            vp: e.device.vp, actual: innerWidth + 'x' + innerHeight };
        });
        ok(seen.panes === panes && seen.vp === seen.actual && seen.cut,
          device.id + ' ' + label + ' shows ' + panes, JSON.stringify(seen));
      };
      await check('Scrolls', split ? 'both' : 'pattern');
      await page.tap('#full-btn');
      await page.waitForSelector('html.full');
      await check('fullscreen Scrolls', 'pattern');
      await page.tap('#full-exit');
      await page.tap('#tab-surface');
      await check('Surface', split ? 'both' : 'surface');
      await page.tap('#full-btn');
      await page.waitForSelector('html.full');
      await check('fullscreen Surface', 'surface');
      await page.tap('#full-exit');
      await page.tap('#famous-key');
      await page.waitForSelector('#famous[open]');
      await check('catalog', 'covered');
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'pane recording produces no browser errors', errors.slice(err0).join(' '));
});

section('Visible panes in a settled Cut recording', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const handle = 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_0_0&print=chain&marks=0&v=0_0.3863447319_0.5149846874_1.746038839&eye=-0.288_0.341_1_0.108&s=aA&tab=surface';
  // The link saved with the note, and the second cut used for the
  // mesh regression.
  // Until Thu 24 Dec 2026 the bare figure stood there, a ball with necks,
  // and the record told how many ends of the chosen handle the meter of
  // jagged bands had measured on it: 1 and 2. The page's own shape is cut
  // now. It is one mesh with no such join, and the meter goes along the
  // inside edges of its bands (src/cut-band-edge.js). What the record says
  // of bands has to be what the stage measured, and of the handle that is
  // chosen; and the stage has the handle's two ends and the cut that is
  // made in sight.
  for (const [label, hash, cuts] of [
    ['reported', handle, 'c1'], ['comparison', handle.replace('3.6_0_0', '3.6_-0.226_4'), 'c1,c4'],
  ]) {
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), hash, true, { shipped: true });
    try {
      await rest(page);
      // The page looks at the bands 100 ms after its last picture, and the
      // stage has no answer while a picture is due. One more is when the
      // sharp pictures of the print that the shape wears are ready
      // (src/fine-coat.js): 292 to 347 ms after the rest in ten openings.
      // Until Sun 27 Dec 2026 both were read at 300. Now at one moment
      // that has them both.
      const result = await page.evaluate(async () => {
        const o = window.orbiflow, until = performance.now() + 15000;
        while (!(o.fidelity.get().cutBands && o.stage.cutBandInfo()) && performance.now() < until) await new Promise((r) => requestAnimationFrame(r));
        const sampled = o.stage.cutBandInfo()?.handleEnds, e = o.skipLog.flush('marker'), d = e.diagnostics;
        return { cut: e.decomposing, panes: d.visiblePanes, ends: d.cutBands?.handleEnds,
          selection: d.cutBands?.selection, sampled,
          chosen: [...o.stage.deco.selected].sort().join() };
      });
      const shape = await shapeOf(page);
      result.numbers = shape && Object.keys(shape.numbers).sort().join();
      ok(result.cut && result.panes === 'both' && result.ends === result.sampled &&
        result.ends > 0 && result.selection === 'aA' &&
        result.chosen === 'c1+,c1-' && !!shape?.names['c1-'] && !!shape?.names['c1+'] && result.numbers === cuts,
        label + ' Cut records both panes, and ties the sampled ends to the visible handle', JSON.stringify(result));
      if (process.env.ORBIFLOW_CUT_SHOTS) await page.locator('#slot-main').screenshot({
        path: process.env.ORBIFLOW_CUT_SHOTS + '/' + label + '.png', scale: 'css' });
    } finally { await ctx.close(); }
  }
});

// n-1215-172220-1. Read the actual sealed record. A grade from a
// different chart or the configured step budget alone is insufficient.
section('Upper half-plane edge fold telemetry for Jets and Fluid', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  for (const device of pick('pixel-10,laptop')) {
    const print = device.id === 'pixel-10' ? 'jets' : 'fluid';
    const hash = 'k=*iii&p=k0-k1-k2&c=&chart=uhp&print=' + print + '&tc=p3.012.021.102_t2.0.0.1&v=0_-1.6072524974_3.2640773756_0.0013939535';
    const { ctx, page } = await openBare(contextOf(device), hash, true, { shipped: true });
    try {
      await page.waitForFunction(() => window.orbiflow?.fidelity.get().uhpFold?.views > 0);
      await waitFrames(page, 3);
      const state = await page.evaluate(() => {
        const log = window.orbiflow.skipLog;
        if (log.getEndpoint() !== '') throw new Error('Expected local telemetry only');
        const e = log.flush('marker');
        return [e.chart, e.print, e.diagnostics.visiblePanes, e.frames, e.fidelity.uhpFold];
      });
      const [chart, kind, panes, frames, m] = state;
      ok(chart === 'uhp' && kind === print && ['both', 'pattern'].includes(panes) && frames > 0 &&
        m?.periodPx > 0 && m.limit > 0 && m.n === 10 && m.left + m.right + m.unknown === 0,
        device.id + ' records the reduced period and checks both edges on ' + print, JSON.stringify(state));
    } finally { await ctx.close(); }
  }
});

// n-1215-171013. Every conformal ring chooses a whole-period copy count around the ring so both
// plain and Time+Color friezes close seamlessly at theta = +-pi with zero color or seam jump.
section('Conformal ring join telemetry for Jets and Fluid', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const pose = 'k=i*&chart=ring&print=jets&v=1.6264367_0_0&z=1.077&tc=';
  for (const [device, hash, period, copies] of [
    ['laptop', pose + 'c3.0.1_t5.0.1', 15, 15],
    ['laptop', pose + 'c4.0.1_t4.0.1', 4, 8],
    ['pixel-10', 'k=*22i&chart=ring&print=jets&tc=p3.021.102.012_t2.0.0.1&v=0.2508167_0_0&z=1.037', 3, 9],
    ['pixel-10', 'k=i*&chart=ring&print=fluid', 1, 8],
  ]) {
    const { ctx, page } = await openBare(contextOf(pick(device)[0]), hash, true, { shipped: true });
    try {
      await page.waitForTimeout(5600);
      const records = await page.evaluate(() => {
        const log = window.orbiflow.skipLog;
        if (log.getEndpoint()) throw new Error('Expected local telemetry only');
        log.flush('marker');
        return log.list().filter(r => r.chart === 'ring' && r.frames > 0 &&
          ['both', 'pattern'].includes(r.diagnostics?.visiblePanes)).map(r => r.diagnostics.ringWrap).filter(Boolean);
      });
      ok(records.some(m => m.period === period && m.shift === 0 && m.copies === copies && m.probes >= 2),
        device + ' records a closed ring with repeat length ' + period + ' across ' + copies + ' copies', JSON.stringify(records));
      ok(records.every(m => m.hits === 0),
        'no repeated color/seam jump on conformal ring for period ' + period, JSON.stringify(records));
    } finally { await ctx.close(); }
  }
});

// n-1215-095544, his note of Tue 15 Dec 2026, 09:55, on ∞∞∞ in the Jets: "some of the seams are not visible, so I think maybe I
// need to improve my rendering so that the seams are always visible when unfolding".
// (Until Thu 24 Dec 2026 a sheet of paper opened, on a canvas of its own, and what was asked was the reading that the page's meter
// took of its lines: none missing, none faint, some looked at. The page's own figure opens now, and the card draws its edges
// (src/open-edges.js). So the same is asked of the picture: every side of the tile, and of the copies beside it, has a line that is
// told from what lies on either side of it. And one check asks for the reading itself, in an episode of a still too, for the daily
// page looks for a faint seam there: tools/jerk-daily, unfold-seams)
section('Unfold seams: every side of the open tile and of the copies beside it has a line that is seen, and an episode has a reading of them', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const err0 = errors.length, read = [];
  for (const [device, sig, start] of [
    ['laptop', 'iii', 'k=iii&p=012&c=&print=jets&eye=-0.234_0.127_1_0.014'],
    ['pixel-10', '*iii', 'k=*iii&p=k0-k1-k2&c=&print=jets'],
    ['pixel-9', '2222', 'k=2222&print=chain&sv=figure'],
    ['ipad-chrome', '532', 'k=532&print=chain'],
  ]) {
    const { ctx, page } = await openBare(contextOf(pick(device)[0]), start + '&tab=surface&unf=1', true, { shipped: true });
    try {
      await page.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.drawn && !u.holding; }, null, { timeout: 60000 });
      const tile = await page.evaluate(() => window.orbiflow.unfold.state().a);
      for (const [j, phase] of [[null, 3], [tile, 2], [1, 3]]) {
        if (j !== null) await page.evaluate(pos => window.orbiflow.unfold.to(pos), j);
        await waitFrames(page, 14);
        // (the tile's own sides are 2.8 px wide, in the colours of the seams; those of the copies are of 1.1 px, gray, and go over the print as it comes: on a band that is as light as they are a place of one is weak)
        const { own, copies } = await sidesOf(sig, phase === 3 ? 1 : 0), all = [...own, ...copies], weak = ({ on }) => on.filter((v) => v < 18).length;
        const its = await linesAt(page, own, all), next = phase === 3 ? await linesAt(page, copies, all) : { sides: 0, places: 0, on: [] };
        const told = (what, l, n) => `${what}: on ${l.sides} sides of ${n}, at ${l.on.length} places of ${l.places}, ${weak(l)} weak, the least ${l.on[0]} of 255`;
        ok(its.sides === own.length && weak(its) === 0 && (phase === 2 || (next.on.length >= next.places / 3 && weak(next) <= 0.05 * next.on.length)),
          device + ' checks the ' + (j === null ? 'initial pattern' : phase === 2 ? 'domain' : 'retiled pattern') + ': the sides of the tile' + (phase === 3 ? ', and of its neighbours,' : '') + ' are seen',
          told('the tile', its, own.length) + (phase === 3 ? '; ' + told('its neighbours', next, copies.length) : ''));
        const reading = await page.evaluate(() => {
          const log = window.orbiflow.skipLog;
          if (log.getEndpoint()) throw new Error('Expected local telemetry only');
          log.flush('marker');
          return log.list().filter(e => e.mode === 'unfold' && e.diagnostics?.unfoldSeams).at(-1)?.diagnostics.unfoldSeams;
        });
        if (!(reading && reading.phase === phase && reading.at === Math.round((j ?? 1) * 1000) && reading.expected > 0 && !reading.missing && !reading.faint && reading.sampled > 0)) read.push(`${device} at ${j ?? 'its address'}: ${JSON.stringify(reading) || 'none'}`);
      }
      const after = await page.evaluate(() => {
        const o = window.orbiflow;
        o.unfold.close();
        const entry = o.skipLog.flush('marker');
        return [entry.mode, !!entry.diagnostics?.unfoldSeams];
      });
      ok(after[0] !== 'unfold' && !after[1], device + ' leaves seam readings with the outgoing guest', JSON.stringify(after));
    } finally { await ctx.close(); }
  }
  ok(read.length === 0, 'an episode of an unfolding has a reading of its seams, of the place where it stands, with none missing and none faint: at the pattern of an address, on the tile and at the pattern again', read.join('; '));
  ok(errors.length === err0, 'Unfold meter produced no page errors');
});

// The pole is visible in both saved rotations. Jets exposes the former
// flat cap. The still Weave can average to one color at this scale, so
// check how it was drawn even when there were zero animation frames.
section('Riemann pole coverage on Jets and Weave', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const err0 = errors.length;
  for (const [device, sig, print, pose] of [
    ['laptop', '**', 'jets', 'e=2&tc=p3.021.102.012_t6.0.0.1&v=-2.3802383_-5.0716791_0&ball=0.3017614_0.9530986_0.0045817_0.0228509&z=2.018'],
    ['pixel-10', '333', 'weave', 'marks=0&v=-0.5643979_-0.2895844_0&ball=0.8813838_-0.4704707_-0.0415886_0.0095037&z=0.662&eye=-2.331_-0.115_1_0.376&rate=16'],
  ]) {
    const hash = `k=${sig}&chart=riemann&print=${print}&${pose}`;
    const { ctx, page } = await openBare(contextOf(pick(device)[0]), hash, true, { shipped: true });
    try {
      // Let the visit collect successive 500 ms probes before sealing it.
      await page.waitForFunction(() => window.orbiflow.skipLog.list().some(e =>
        e.chart === 'riemann' && e.diagnostics?.riemannPole), null, { polling: 100, timeout: 8000 });
      // No picture waits for a program since Wed 23 Dec 2026. Until the painter
      // that folds the plane has its own, for a fifth of a second here, the
      // Weave is so many bands and no more, and the first look may find those.
      // What is asked of it is what is drawn from then on: put the looks of
      // before away, and draw for as long as it takes to look twice again.
      if (print === 'weave') {
        await programsMade(page);
        await page.evaluate(async () => {
          const { skipLog: log, state, setZoom } = window.orbiflow, zoom = state().zoom, t0 = performance.now();
          log.flush('marker');
          window.__before = new Set(log.list());
          for (let i = 0; performance.now() - t0 < 1400 || i < 60; i++) { setZoom(zoom * (1 + 1e-4 * (i % 2))); await new Promise(requestAnimationFrame); }
        });
      }
      const result = await page.evaluate(({ sig, print }) => {
        const { skipLog: log, disc } = window.orbiflow;
        if (log.getEndpoint()) throw new Error('Expected local telemetry only');
        log.flush('marker');
        const readings = log.list().filter(e => !window.__before?.has(e) && e.chart === 'riemann' && e.sig.replace(/∗/g, '*') === sig &&
          e.print === print && ['pattern', 'both'].includes(e.diagnostics?.visiblePanes))
          .map(e => e.diagnostics.riemannPole).filter(Boolean);
        return { path: disc.renderPath(), readings };
      }, { sig, print });
      const { path, readings } = result;
      if (print === 'jets') {
        // A visit and the marker can split one continuous run. An early
        // sample can catch empty dye before the first jet reaches the rim.
        ok(readings.reduce((sum, m) => sum + m.probes, 0) >= 2 &&
          readings.some(m => m.outer >= 32 && m.inner > 5) && readings.every(m => m.holes < 2),
          device + ' Jets retains contrast through infinity', JSON.stringify(result));
      } else {
        ok(path === 'domain-gl' && readings.some(m => m.probes > 0) && readings.every(m => !m.finite),
          device + ' Weave samples the periodic texture at infinity', JSON.stringify(result));
      }
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'Riemann pole checks produced no browser errors');
});

// The recording used a fine window already open on returning from zoom.
// Loading the same hash from rest can legitimately use only the parent.
section('Velocity sampling in time-offset Jets on a sevenfold disc', async () => {
  // Two sevenfold discs. 733 is the view of his note of Tue 15 Dec 2026, 23:08 ("looks extremely blurry"): its nozzles were narrower than two cells of the
  // flow then. Since the plain fluid of Sat 26 Dec the streams about a cone are as wide as any, so the rule for a narrow nozzle (jet-velocity-grid.js) is
  // tried on ∗773, whose corners squeeze theirs to half of that.
  const read = page => page.evaluate(() => {
    const o = window.orbiflow, f = o.fluid(), q = o.fidelity.get();
    return { gpu: f.gpuClass, sim: f.simRes, child: f.hypZoomActive, dye: q.ppt, flow: q.simPpt,
      pulls: o.fluid.hold()?.pulls };
  });
  const see = async (hash, then = null) => {
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), hash, true, { shipped: true });
    try {
      await page.waitForFunction(() => window.orbiflow?.fluid?.()?.ready);
      const full = await read(page);
      await page.evaluate(() => window.orbiflow.setZoom(1.8));
      await waitFrames(page, 60);
      await page.evaluate(() => window.orbiflow.setZoom(1.154));
      await waitFrames(page, 96);
      return { full, back: await read(page), sample: then && await then(page) };
    } finally { await ctx.close(); }
  };
  const strong = r => r.gpu === 'desktop_high';
  const narrow = await see('k=*773&c=&print=jets&tc=t2.1.1.1');
  ok(!strong(narrow.full) || narrow.full.sim === 256,
    'the wide cover resolves narrow nozzles on a high-end desktop', JSON.stringify(narrow.full));
  const his = await see('k=733&p=012&c=&print=jets&tc=c3.0.1_t3.0.1&v=0_-1.9472213641_0.5929975752_0.020598347&z=1.154&eye=-0.256_-0.924_1_0.547', page => page.evaluate(() => {
    // Compare one frozen simulation state. The parent already includes
    // sparks so only count the middle of the active window.
    const o = window.orbiflow;
    const a = o.shot(), w = a.w, h = a.data.length / (4 * w);
    o.jetsTune({ sparks: { show: 0 } });
    let b;
    try { b = o.shot(); } finally { o.jetsTune({ sparks: { show: 1 } }); }
    const r = Math.floor(Math.min(w, h) * 0.18);
    let lit = 0;
    for (let y = (h >> 1) - r; y < (h >> 1) + r; y++) {
      for (let x = (w >> 1) - r; x < (w >> 1) + r; x++) {
        const i = 4 * (y * w + x);
        if (a.data[i] + a.data[i + 1] + a.data[i + 2] >
            b.data[i] + b.data[i + 1] + b.data[i + 2] + 90) lit++;
      }
    }
    return { lit, child: o.fluid().hypZoomActive };
  }));
  // (∗773 has half a period on its mirrors, which is more of the film than it has yet to be pulled by)
  const sharpInk = ({ back }) => !strong(back) || (back.child && back.dye > 0 && back.dye < 1.65);
  ok(his.back.pulls > 0 && sharpInk(his) && sharpInk(narrow) && (!strong(narrow.back) || (narrow.back.flow > 0 && narrow.back.flow < 6)),
    'the fine grid stays sharp on returning to the reported zoom with periodic feedback running', JSON.stringify({ 733: his.back, '∗773': narrow.back }));
  if (strong(his.back)) ok(his.sample.child && his.sample.lit > 5, 'the zoom window keeps the live spark layer', JSON.stringify(his.sample));
});
