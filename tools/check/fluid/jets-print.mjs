import { readPace } from '../helpers/play-pace.mjs';
import {
  section, errors, ok, waitFrames, open, state, pickPrint, inkTo, checkedPrint, rest, pick, snap, diff, inked,
  setRange,
} from '../harness.mjs';

// ---- the Jets print
// His ask (Fri 4 Dec 2026): "a few strategically placed Jets which are constantly producing stuff, it's a variation on
// "Fluid" pattern, except I don't have a way of drawing ... and I can use my finger to navigate on the orbifold".
section('Jets print', async () => {
  const err0 = errors.length;
  const jetErrors = [];
  const { ctx: jc, page: J } = await open({ viewport: { width: 1280, height: 900 } }, 'k=3333', true, true);
  J.on('pageerror', (e) => jetErrors.push(e.message));
  await rest(J);
  const lookOf = (pg) => pg.evaluate(() => {
    // (the pencil: `pressed` is what a drag does now, 'draw' while the key is lit and 'pan' while it is not)
    const b = document.getElementById('draw-btn'), st2 = document.getElementById('stage2'), gb = document.getElementById('glow-btn');
    const s = window.orbiflow.state(), fl = window.orbiflow.fluid(), j = window.orbiflow.jets();
    const glC = document.querySelector('.fluid-gl'), gl = glC ? glC.getContext('webgl2') : null;
    const pressed = b && b.getAttribute('aria-pressed') === 'true' ? 'draw' : 'pan';
    return { jetsLook: s.jetsLook, glowKey: gb ? { shown: getComputedStyle(gb).display !== 'none' && !gb.hidden, pressed: gb.getAttribute('aria-pressed'), label: gb.getAttribute('aria-label') || '' } : null, print: s.print, address: s.address, fluidActive: s.fluidActive, fluidMode: s.fluidMode, pressed, barSeen: !!b && b.checkVisibility({ visibilityProperty: true }), barHidden: b ? b.hidden : true, dataPrint: (st2 && st2.dataset.print) || '', ready: fl.ready, active: fl.active, lost: fl.lost, steps: fl.stepCount, dyeRes: fl.dyeRes, gpuClass: fl.gpuClass, frames: fl.frames, shutFrames: fl.shutFrames, shut: fl.shut, apart: window.orbiflow.fluidShutter().apart, glErr: gl ? gl.getError() : -1, jets: j };
  });
  // (how much of the picture is bare ground: on white, a pixel no ink has reached. The Jets come up with no marks on
  // them, so what is counted is the fluid; a hyperbolic or a spherical picture is counted inside its round edge)
  const bareOf = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w;
    // The open panel shifts the disc inside the stage. Use the picture's
    // own centre and radius in shot pixels, leaving the two-pixel rim out.
    const { kind, cx, cy, Rpx, W, H } = window.orbiflow.paintView();
    const dx = W / w, dy = H / h, R = Rpx - 2 * Math.max(dx, dy);
    if (kind !== 'E' && !(R > 0 && Number.isFinite(cx) && Number.isFinite(cy))) return 100;
    let n = 0, bare = 0;
    for (let y = 2; y < h - 2; y += 3) for (let x = 2; x < w - 2; x += 3) {
      if (kind !== 'E' && (x * dx - cx) ** 2 + (y * dy - cy) ** 2 > R * R) continue;
      const i = 4 * (y * w + x);
      n++;
      if (Math.min(d[i], d[i + 1], d[i + 2]) > 205) bare++;
    }
    return n ? (100 * bare) / n : 100;
  });
  // (how much of the picture is coloured, and how much of it by each of four inks: on white a pixel is an ink
  // where the channels the ink lacks are down)
  const inksOf = (pg) => pg.evaluate(() => {
    const d = window.orbiflow.shot().data;
    let n = 0, col = 0, az = 0, ve = 0, em = 0, vi = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      n++;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 24) col++;
      if (b > r + 60 && b > g + 20) az++;
      if (r > b + 70 && r > g + 40) ve++;
      if (g > r + 40 && g > b + 20) em++;
      if (r > g + 40 && b > g + 40) vi++;
    }
    return { col: (100 * col) / n, az: (100 * az) / n, ve: (100 * ve) / n, em: (100 * em) / n, vi: (100 * vi) / n };
  });
  const look = () => lookOf(J), inks = () => inksOf(J);
  const up = (pg, sig) => pg.waitForFunction((sig) => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return (!sig || s.sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/×/g, 'x') === sig) && s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, sig || '');

  await pickPrint(J, 'jets');
  await up(J);
  const j0 = await look(), ink0 = await inks();
  const label = (await J.locator('#print-menu .print-opt[data-print="jets"] .print-name').textContent()).trim();
  ok(j0.print === 'jets' && /&print=jets(&|$)/.test(j0.address) && j0.fluidActive && j0.dataPrint === 'jets' && (await checkedPrint(J)) === 'jets' && label === 'Jets', 'Jets is chosen from the list of prints, where it stands after Fluid, and the address names it', `(${j0.address}; "${label}")`);
  ok(!j0.barHidden && j0.barSeen && j0.fluidMode === 'pan' && j0.pressed === 'pan', 'the Jets open with a finger sliding the picture, and the pencil stands in it, not lit (his note of Fri 4 Dec 2026: "when I have the jets view, I should also have a way to turn on the drawing mode")', `(hidden=${j0.barHidden}, ${j0.barSeen ? 'seen' : 'out of sight'}, mode ${j0.fluidMode}, a drag would ${j0.pressed})`);
  // The Jets open with ink that flashes and fades (his words of Sat 5 Dec 2026: "bright flashes of light, and then it
  // fades out, so I want this kind of contrast"). The look before it, even ink that stays and fills the picture (his
  // ask of Fri 4 Dec 2026: "avoid any black space"), is behind jets=fill in an address (a key beside the pencil went to
  // it for an hour of Sat 5 Dec, until his note of 10:45: "I can get rid of that control and just keep the new
  // setting"). What follows measures that look: the wells, the seep, the ground filled. The flashes have their own
  // section below.
  ok(j0.jetsLook === 'glow' && j0.glowKey === null && !/jets=/.test(j0.address), 'the Jets open with ink that flashes and fades; no key on the picture changes that, and the address says nothing of it', `(${j0.jetsLook})`);
  await J.evaluate(() => window.orbiflow.setJetsLook('fill'));
  await J.waitForFunction(() => window.orbiflow.state().jetsLook === 'fill');
  const jFill = await look();
  ok(jFill.jetsLook === 'fill' && /&print=jets&jets=fill(&|$)/.test(jFill.address) && jFill.jets.clock >= j0.jets.clock, 'the even look asked for (fn.setJetsLook, as an address that says jets=fill asks): the ink is even and stays, the address says jets=fill, and the jets stream on (none starts afresh)', `(${jFill.address})`);
  const tune0 = await J.evaluate(() => window.orbiflow.jetsTune());
  ok(j0.jets.wells && j0.jets.wells.length === 4 && j0.jets.wells.every((x) => x.copies > 0 && !x.deep) && j0.jets.wells.map((x) => x.ink).join() === '0,1,2,3' && tune0.engine.dyeFade === 1 && tune0.engine.seep > 0 && tune0.engine.seepCap > 0.4, 'on each cone point stands a well of that point\'s ink (a stream closes in on a cone point of order 3 slowly, and on one of high order hardly at all), the ink does not fade, and bare ground takes ink by the seep', `(${j0.jets.wells ? j0.jets.wells.map((x) => x.name + ' ink ' + x.ink).join(', ') : 'no wells'}; fade ${tune0.engine.dyeFade}, seep ${tune0.engine.seep} up to ${tune0.engine.seepCap})`);
  ok(j0.jets && j0.jets.on && j0.jets.kind === 'H' && j0.jets.jets.map((x) => x.kind + x.order).join() === 'cone3,cone3,cone3,cone3' && j0.jets.jets.map((x) => x.ink).join() === '0,1,2,3', '3333 has four jets, one at each cone point, each in its point\'s own colour', j0.jets ? `(${j0.jets.jets.map((x) => x.name + ' ink ' + x.ink).join(', ')})` : '(no jets)');
  // (a page that was slow to come round has streamed for a while already: the clock tells)
  ok(j0.jets.clock > 0.6 || (ink0.col < 8 && j0.jets.jets.some((x) => x.live < 1)), 'the print opens on a clean ground, and its jets come up from nothing', `(${j0.jets.clock.toFixed(2)} s in: ${ink0.col.toFixed(1)} % of the picture coloured, the jets at ${j0.jets.jets.map((x) => x.live.toFixed(2)).join(' ')} of their push)`);

  // the jets stream with no hand on the page
  await J.waitForFunction((n) => window.orbiflow.fluid().stepCount > n + 30, j0.steps);
  await snap(J, 'jet0');
  const ran = await J.evaluate(() => window.orbiflow.jetsStep(420));
  await waitFrames(J, 2);
  await snap(J, 'jet1');
  const j1 = await look(), ink1 = await inks(), spread = await diff(J, 'jet0', 'jet1');
  ok(ran === 420 && j1.steps >= j0.steps + 450 && spread > 0.1 && ink1.col > 25 && j1.jets.jets.every((x) => x.live === 1) && j1.glErr === 0 && !j1.lost, 'the jets stream by themselves: with no hand on the page the fluid steps on and the ink spreads over the surface', `(${j1.steps - j0.steps} steps; ${(spread * 100).toFixed(0)} % of the pixels changed; ${ink1.col.toFixed(0)} % of the picture coloured)`);
  ok(Math.min(ink1.az, ink1.ve, ink1.em, ink1.vi) > 0.4, 'each jet shows in its own ink: azure, vermilion, emerald and violet', `(azure ${ink1.az.toFixed(1)} %, vermilion ${ink1.ve.toFixed(1)} %, emerald ${ink1.em.toFixed(1)} %, violet ${ink1.vi.toFixed(1)} %)`);
  // no black space (his ask of Fri 4 Dec 2026: "Redo the jets placement ... to ideally avoid any black space. So they
  // should be aimed so that fluid eventually fills everything")
  const bare7 = await bareOf(J);
  const ran2 = await J.evaluate(() => window.orbiflow.jetsStep(780));
  await waitFrames(J, 2);
  const bare20 = await bareOf(J), ink20 = await inks();
  ok(ran2 === 780 && bare20 < 1 && Math.min(ink20.az, ink20.ve, ink20.em, ink20.vi) > 2, '3333 fills: twenty seconds in, no bare ground is left in the disc, round the cone points or between the streams, and all four inks are still there', `(bare ground: ${bare7.toFixed(1)} % after 7 s, ${bare20.toFixed(2)} % after 20 s; azure ${ink20.az.toFixed(0)} %, vermilion ${ink20.ve.toFixed(0)} %, emerald ${ink20.em.toFixed(0)} %, violet ${ink20.vi.toFixed(0)} %)`);

  // a drag navigates
  const before = await J.evaluate(() => ({ place: window.orbiflow.place(), view: window.orbiflow.model().st.view.slice() }));
  const box = await J.locator('#c2').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const jd0 = await look();
  // (what the shutter did in each frame of the drag is read from inside the page, frame by frame: by the time the
  // drag is over the picture is at rest and drawn sharp)
  await J.evaluate(() => { const w = window; w.__sh = { on: true, taps: 0, open: 0, n: 0 }; const f = () => { const x = w.fn.fluid().shut; if (x) { w.__sh.n++; w.__sh.taps = Math.max(w.__sh.taps, x.taps); w.__sh.open = Math.max(w.__sh.open, x.open); } if (w.__sh.on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await J.mouse.move(cx - 60, cy);
  await J.mouse.down();
  for (let i = 1; i <= 10; i++) { await J.mouse.move(cx - 60 + i * 12, cy + i * 4); await J.waitForTimeout(16); }
  const jd1 = await look(), seen = await J.evaluate(() => { window.__sh.on = false; return window.__sh; });
  await J.mouse.up();
  await rest(J);
  await J.waitForTimeout(150);
  const after = await J.evaluate(() => ({ place: window.orbiflow.place(), view: window.orbiflow.model().st.view.slice() }));
  const j2 = await look();
  const dPlace = Math.max(...before.place.map((v, i) => Math.abs(v - after.place[i]))), dView = Math.max(...before.view.map((v, i) => Math.abs(v - after.view[i])));
  ok(dPlace > 0.1 && dView > 0.1 && j2.jets.on && j2.active && !j2.lost && j2.steps > j1.steps && j2.jets.jets.every((x) => x.live === 1), 'a drag on the pattern pans it, as in every print but Fluid, and the jets go on streaming', `(the place moved ${dPlace.toFixed(3)}, the view ${dView.toFixed(3)}; ${j2.steps - j1.steps} steps meanwhile)`);
  // the shutter (his note of Fri 4 Dec 2026, of 3333 in the Jets: "there is no blurring on scroll. So the motion blur
  // needs to be present there")
  ok(jd1.shutFrames - jd0.shutFrames >= 5 && seen.taps >= 3 && seen.taps <= 8 && seen.open > 0 && seen.open <= 2.5 && j2.apart === jd0.apart && j2.shut === null && j2.glErr === 0, 'while the picture is dragged the fluid is drawn with its shutter open, three to eight exposures between the last frame\'s place and this one\'s; no frame is found set down apart from the one before; and at rest it is sharp again', `(${jd1.shutFrames - jd0.shutFrames} of ${jd1.frames - jd0.frames} frames exposed, up to ${seen.taps} exposures over ${seen.open.toFixed(2)} of the way; apart ${j2.apart - jd0.apart}; at rest ${JSON.stringify(j2.shut)})`);
  // (with the shutter turned off in the address, mblur=0, no frame is exposed: looked at below, with the charts)

  // Draw, in the Jets (his note of Fri 4 Dec 2026, 14:49)
  await inkTo(J, 'draw');
  await waitFrames(J, 2);
  const jw0 = await look(), wBefore = await J.evaluate(() => ({ place: window.orbiflow.place(), cur: getComputedStyle(document.getElementById('c2')).cursor, painted: window.orbiflow.painted() }));
  await snap(J, 'jw0');
  await J.mouse.move(cx - 90, cy - 70);
  await J.mouse.down();
  for (let i = 1; i <= 12; i++) { await J.mouse.move(cx - 90 + i * 15, cy - 70 + i * 11); await J.waitForTimeout(16); }
  await J.mouse.up();
  await waitFrames(J, 3);
  await snap(J, 'jw1');
  const wAfter = await J.evaluate(() => window.orbiflow.place()), drawn = await diff(J, 'jw0', 'jw1'), jw1 = await look(), laid = await J.evaluate(() => window.orbiflow.painted());
  const wMoved = Math.max(...wBefore.place.map((v, i) => Math.abs(v - wAfter[i])));
  await inkTo(J, 'pan');
  await waitFrames(J, 2);
  await J.mouse.move(cx - 40, cy + 30);
  await J.mouse.down();
  for (let i = 1; i <= 8; i++) { await J.mouse.move(cx - 40 + i * 10, cy + 30 - i * 3); await J.waitForTimeout(16); }
  await J.mouse.up();
  await rest(J);
  const pAfter = await J.evaluate(() => window.orbiflow.place()), jw2 = await look(), laid2 = await J.evaluate(() => window.orbiflow.painted());
  const pMoved = Math.max(...wAfter.map((v, i) => Math.abs(v - pAfter[i])));
  ok(jw0.fluidMode === 'draw' && jw0.pressed === 'draw' && wBefore.cur === 'crosshair' && wMoved < 1e-9 && laid.strokes === wBefore.painted.strokes + 1 && laid.splats - wBefore.painted.splats >= 8 && drawn > 0.02 && jw1.jets.on && jw2.fluidMode === 'pan' && jw2.pressed === 'pan' && pMoved > 0.05 && laid2.splats === laid.splats, 'the pencil lit, a drag lays ink on the Jets and the picture stays where it is, the jets streaming on; let go, a drag slides it again and lays none', `(Draw: the place moved ${wMoved.toExponential(1)}, one stroke of ${laid.splats - wBefore.painted.splats} splats of ink, ${(100 * drawn).toFixed(0)} % of the pixels changed; Pan: the place moved ${pMoved.toFixed(3)}, ${laid2.splats - laid.splats} splats)`);

  // the sliders: the jets follow, none is laid anew, no width changes at a stroke
  await J.evaluate(() => { window.orbiflow.setDecompose(true); window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 3 }); window.orbiflow.cut(); });
  await rest(J);
  const ranges = await J.locator('.card input[type=range]').count();
  // (those at the features: the ones between them come by degrees where the slider makes room, src/jet-between.js, and test/jets.test.js holds how. As they come the others grow narrower, by up to 3.5 % in a step
  // of these, and where the machine is busy the jets are laid anew once in several of them: a jet takes a third of a second to follow, carryJets, and how wide it streams just now is what is asked)
  const atFeatures = async () => (await look()).jets.jets.filter((x) => !['cut', 'middle', 'flare'].includes(x.kind));
  const sweep = async (idx, from, to, n) => {
    let pops = 0, reborn = 0, renamed = 0, worst = 0, prev = await atFeatures();
    const t0 = Date.now();
    for (let k = 1; k <= n; k++) {
      await setRange(J, idx, from + ((to - from) * k) / n);
      await waitFrames(J, 1);
      const now = await atFeatures();
      if (now.map((x) => x.name).join() !== prev.map((x) => x.name).join()) renamed++;
      else now.forEach((x, i) => { const d = Math.abs(x.wide - prev[i].wide) / prev[i].wide; worst = Math.max(worst, d); if (d > 0.08) pops++; if (x.live < 1) reborn++; });
      prev = now;
    }
    return { pops, reborn, renamed, worst, ms: (Date.now() - t0) / n };
  };
  const len0 = await J.evaluate(() => Number(document.querySelectorAll('.card input[type=range]')[0].value));
  const upL = await sweep(0, len0, len0 + 1.4, 35), downL = await sweep(0, len0 + 1.4, Math.max(0.6, len0 - 1), 60), tw = await sweep(1, 0, 0.4, 25);
  await rest(J);
  const j3 = await look(), ink3 = await inks();
  ok(ranges === 2 && [upL, downL, tw].every((r) => r.pops === 0 && r.reborn === 0 && r.renamed === 0) && j3.jets.on && !j3.lost && j3.glErr === 0 && ink3.col > 20, 'under the Length and the Twist sliders the jets follow their features: none is laid anew, none changes its width at a stroke, and the ink stays', `(the widest change of a width in one step: ${(100 * Math.max(upL.worst, downL.worst, tw.worst)).toFixed(1)} %; ${Math.round(Math.max(upL.ms, downL.ms, tw.ms))} ms a step with its frame; ${ink3.col.toFixed(0)} % coloured after)`);

  // Fluid and back: the bar comes and goes, and the jets start afresh
  await pickPrint(J, 'fluid');
  await J.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready);
  await waitFrames(J, 2);
  const jf = await look();
  await pickPrint(J, 'jets');
  await up(J);
  const jb = await look();
  await pickPrint(J, 'chain');
  await J.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(J, 2);
  const jch = await look();
  ok(jf.print === 'fluid' && !jf.barHidden && jf.barSeen && jf.fluidMode === 'draw' && jf.pressed === 'draw' && !jf.jets && jb.jetsLook === 'fill' && jb.print === 'jets' && !jb.barHidden && jb.fluidMode === 'pan' && jb.pressed === 'pan' && jb.jets && jb.jets.on && jb.jets.clock < j3.jets.clock && jch.print === 'chain' && !jch.barSeen && !jch.jets && !jch.fluidActive && (await inked(J, 'c2')) > 12, 'from Jets to Fluid the pencil is lit and the jets stop; back in Jets they start afresh with the pencil not lit; and the chainmail after it is the chainmail, with no pencil', `(fluid: ${jf.pressed}, jets ${jf.jets ? 'on' : 'off'}; back: ${jb.pressed}, clock ${jb.jets ? jb.jets.clock.toFixed(2) : '-'} s; chainmail: the pencil ${jch.barSeen ? 'seen' : 'out of sight'})`);

  // the three geometries, the charts, and the kinds of feature
  // (of: a funnel that has a body carries two jets since Fri 4 Dec 2026, one into the surface and one out along its
  // flare. The second number is how many there are between the features, where these leave room, since Sun 27 Dec 2026:
  // src/jet-between.js. The last one is how many wells: one on each cone point and corner, and none up a cusp, which had four
  // until Wed 9 Dec 2026: they flooded it with ink out to infinity, jet-look.js)
  let bad = '', listed = '', grids = '';
  for (const [sig, ch, own, between, wells, wide] of [['3333', 'klein', 4, 0, 4], ['23i', 'uhp', 4, 0, 2], ['333*', 'disc', 4, 3, 3], ['22*i', 'disc', 4, 0, 2], ['oo', 'disc', 4, 6, 0, true], ['of', 'disc', 4, 8, 0, true], ['2222', '', 4, 0, 4], ['*632', '', 3, 1, 3], ['ii', '', 2, 2, 0], ['532', '', 3, 0, 3], ['1', '', 4, 8, 0]]) {
    const n = own + between;
    await J.evaluate(([h]) => { location.hash = h; }, [`k=${sig}${ch ? '&chart=' + ch : ''}&print=jets&jets=fill`]);
    await up(J, sig);
    const k = await J.evaluate(() => window.orbiflow.jetsStep(200));
    await waitFrames(J, 2);
    const r = await look(), c = await inks(), kind = (await state(J)).kind;
    listed += ` ${sig}:${r.jets ? r.jets.jets.length : 0}+${r.jets && r.jets.wells ? r.jets.wells.length : 0}`;
    grids += ` ${sig}:${r.dyeRes}`;
    // (a sphere's ink and Klein's 2x magnified chart have twice the grid: his notes of 2*2 and 222∞/o2 Klein blurriness.
    // And so has a piece that fills the disc, since his note of Sun 6 Dec 2026, 13:24, of oof: oo is 0.93 of the disc's
    // radius wide and of 0.88, where 0.85 is the least for it. That is the least they may have. On a strong card some have
    // more: 2222 and ∗632 1024 and a ball 1536, and since his ask of Sat 19 Dec 2026, "Look for holes in rendering quality",
    // a frieze and the ball with no symmetry too. How much by which card, the unit tests hold: test/plan-fluid.test.js)
    const leastDye = (kind === 'S' || ch === 'klein' || wide) ? 1024 : 512;
    if (!(k === 200 && r.jets && r.jets.on && r.jets.jets.length === n && r.jets.wells.length === wells && !r.lost && r.glErr === 0 && c.col > 8 && !r.barHidden && r.pressed === 'pan' && r.dyeRes >= leastDye && r.dyeRes <= 1.5 * 1024)) bad += ` ${sig}${ch ? '/' + ch : ''}: jets ${r.jets ? r.jets.jets.length : 0} (${n} expected), wells ${r.jets && r.jets.wells ? r.jets.wells.length : 0} (${wells}), ran ${k}, lost ${r.lost}, glErr ${r.glErr}, ${c.col.toFixed(1)} % coloured, grid ${r.dyeRes}, pressed ${r.pressed}`;
  }
  ok(!bad, 'Jets streams on the hyperbolic plane in each chart (3333 in Klein\'s, 23∞ in the half-plane), over a mirror, a corner at infinity, handles and a funnel, on the flat 2222, ∗632 and the frieze ∞∞, and on the spheres 532 and 1; every cone point and corner has its well, a cusp none; a sphere\'s and Klein\'s ink have a grid of 1024 at least, and so has a piece that fills the disc (oo, of); the others of 512 at least', bad || `(jets+wells:${listed}; grids:${grids})`);
  // no black space on the kinds of surface that had the most of it: a funnel, a cusp, mirrors that meet, a sphere
  let bareBad = '', bareList = '';
  for (const [sig, lim] of [['23f', 2], ['23i', 2], ['*632', 1], ['2*2', 1]]) {
    await J.evaluate(([h]) => { location.hash = h; }, [`k=${sig}&print=jets&jets=fill`]);
    await up(J, sig);
    const k = await J.evaluate(() => window.orbiflow.jetsStep(1500));
    await waitFrames(J, 2);
    const b = await bareOf(J), r = await look();
    bareList += ` ${sig}: ${b.toFixed(2)} %`;
    if (!(k === 1500 && b < lim && !r.lost && r.glErr === 0)) bareBad += ` ${sig}: ${b.toFixed(2)} % bare after ${k} steps (under ${lim} % asked), lost ${r.lost}, glErr ${r.glErr}`;
  }
  ok(!bareBad, 'twenty-five seconds in, no bare ground is left on a funnel\'s far side (23f), up a cusp (23∞), in the corners of a kaleidoscope (∗632), or on a sphere (2∗2)', bareBad || `(bare ground:${bareList})`);
  // the shutter on each kind of picture, on a surface whose domain is small (237: a fast drag leaves it over two
  // walls in a frame), and not at all when the shutter is turned off (mblur=0 in the address does that as the page
  // loads; here it is set on the open page)
  const dragShut = async (hash, shutter) => {
    await J.evaluate(([h]) => { location.hash = h; }, [hash]);
    await J.waitForFunction((h) => { const s = window.orbiflow.state(), want = decodeURIComponent(h.split('&')[0].slice(2)); return s.print === 'jets' && s.address.includes(want) && !s.moving && window.orbiflow.fluid().active; }, hash);
    await J.evaluate((v) => window.orbiflow.motion.set({ shutter: v }), shutter);
    await waitFrames(J, 4);
    const b = await J.locator('#c2').boundingBox(), x0 = b.x + b.width / 2, y0 = b.y + b.height / 2;
    const a0 = await look();
    await J.mouse.move(x0 - 80, y0 - 20);
    await J.mouse.down();
    for (let i = 1; i <= 14; i++) { await J.mouse.move(x0 - 80 + i * 13, y0 - 20 + i * 5); await J.waitForTimeout(16); }
    const a1 = await look();
    await J.mouse.up();
    await rest(J);
    const out = { shut: a1.shutFrames - a0.shutFrames, frames: a1.frames - a0.frames, apart: (await look()).apart - a0.apart, glErr: a1.glErr };
    await J.evaluate(() => window.orbiflow.motion.set({ shutter: 2 }));
    return out;
  };
  let shutBad = '', shutList = '';
  for (const [hash, shutter] of [['k=3333&chart=uhp&print=jets', 2], ['k=237&print=jets', 2], ['k=*732&print=jets', 2], ['k=2222&print=jets', 2], ['k=532&print=jets', 2], ['k=3333&print=jets', 0]]) {
    const r = await dragShut(hash, shutter);
    shutList += ` ${hash.replace(/&print=jets/, '').slice(2)}${shutter ? '' : ', shutter off'}: ${r.shut} of ${r.frames}`;
    if (!((shutter ? r.shut >= 5 : r.shut === 0) && r.apart === 0 && r.glErr === 0)) shutBad += ` ${hash}: ${r.shut} of ${r.frames} frames exposed (${shutter ? 'five or more' : 'none'} asked), ${r.apart} apart, glErr ${r.glErr}`;
  }
  ok(!shutBad, 'a drag is drawn with the shutter open in the half-plane, on the small domains of 237 and ∗732, on the flat 2222 and on the sphere 532, with no frame set down apart from the one before; and with the shutter turned off no frame is exposed', shutBad || `(frames exposed:${shutList})`);
  // The earlier twofold boost on the torus was in model units. Since
  // n-1214-204449 compare both prints in screen pixels, as on the disc.
  const speeds = [];
  for (const [sig, print] of [['o', 'jets'], ['o', 'chain'], ['3333', 'jets']]) {
    await J.evaluate(h => { location.hash = h; }, 'k=' + sig + '&print=' + print);
    await J.waitForFunction(([k, kind]) => {
      const s = window.orbiflow.state();
      return s.sig === k && s.print === kind && !s.moving;
    }, [sig, print]);
    await waitFrames(J, 3);
    speeds.push(await readPace(J));
  }
  ok(speeds.every(p => Math.abs(p.pxPerSec - 100) < 1.5),
    'Play starts at 100 CSS px/s on the torus o in Jets and chainmail, and on the disc in 3333 Jets',
    speeds.map(p => p.sig + ' ' + p.print + ' ' + p.pxPerSec.toFixed(1) + ' px/s').join(', '));
  await J.evaluate(() => { location.hash = 'k=3333&print=jets&jets=fill'; });
  await up(J, '3333');
  // a frieze typed into the field opens in the commas when the print he wants cannot show a strip truly (his note of
  // the same day); the Jets can, so out of the Jets it stays in the Jets
  await pick(J, 'ii');
  await up(J, 'ii');
  const kF = await J.evaluate(() => window.orbiflow.jetsStep(200));
  await waitFrames(J, 2);
  const jF = await look(), cF = await inks();
  ok(kF === 200 && jF.print === 'jets' && jF.jets && jF.jets.on && jF.jets.jets.length === 4 && cF.col > 8 && (await checkedPrint(J)) === 'jets', 'a frieze typed into the field while the Jets are up stays in the Jets: it goes to the commas only out of a print that cannot show a strip', `(∞∞: ${jF.print}, ${jF.jets ? jF.jets.jets.length : 0} jets, ${cF.col.toFixed(0)} % coloured)`);
  // a bad orbifold has no pattern, so nothing to stream on: nothing breaks
  await J.evaluate(() => { location.hash = 'k=23&print=jets'; });
  await J.waitForFunction(() => window.orbiflow.state().kind === 'B');
  await waitFrames(J, 3);
  const jB = await look();
  ok((!jB.jets || !jB.jets.on) && jetErrors.length === 0 && errors.length === err0, 'on a bad orbifold, which has no pattern, there are no jets, and nothing is thrown anywhere above', jetErrors.join(' | ') || errors.slice(err0).join(' | '));
  await jc.close();

  // a phone: nothing of the Fluid print's bar, no strip to scroll by, and a finger pans
  {
    const { ctx: mc, page: M } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333&print=jets&jets=fill', true, true);
    await up(M, '3333');
    await M.evaluate(() => window.orbiflow.jetsStep(240));
    await waitFrames(M, 2);
    const m0 = await lookOf(M), c0 = await inksOf(M);
    const fit = await M.evaluate(() => ({ over: document.documentElement.scrollWidth - window.innerWidth, st2: document.getElementById('stage2').getBoundingClientRect().width }));
    const place0 = await M.evaluate(() => window.orbiflow.place());
    const b = await M.locator('#c2').boundingBox(), x0 = b.x + b.width / 2 - 50, y0 = b.y + b.height / 2;
    const cdp = await mc.newCDPSession(M);
    const pt = (i) => [{ x: x0 + 10 * i, y: y0 + 3 * i, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
    await waitFrames(M, 2);
    for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(i) }); await waitFrames(M, 1); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await rest(M);
    const place1 = await M.evaluate(() => window.orbiflow.place()), m1 = await lookOf(M);
    const went = Math.max(...place0.map((v, i) => Math.abs(v - place1[i])));
    // (the pencil, and the key of the two looks beside it, stand at the foot of the picture, clear of the keys at its head and of each other, and wholly inside it)
    const barFit = await M.evaluate(() => { const b = document.getElementById('draw-btn').getBoundingClientRect(), st = document.getElementById('stage2').getBoundingClientRect(); const others = [...document.querySelectorAll('#stage2 .on-stage, #stage2 #chart-btn')].filter((e) => e.id !== 'draw-btn' && e.offsetParent !== null).map((e) => e.getBoundingClientRect()); const hits = others.filter((r) => !(r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom)).length; return { inside: b.left >= st.left - 0.5 && b.right <= st.right + 0.5 && b.top >= st.top - 0.5 && b.bottom <= st.bottom + 0.5, hits, w: b.width, h: b.height }; });
    ok(m0.jets && m0.jets.on && m0.jets.jets.length === 4 && !m0.barHidden && m0.pressed === 'pan' && barFit.inside && barFit.hits === 0 && barFit.h >= 28 && fit.over <= 0 && c0.col > 15 && m0.dyeRes === 256 && went > 0.05 && m1.jets.on && !m1.lost && m1.steps > m0.steps, 'on a phone (390 wide) Jets fills the pattern with no strip to scroll by, the pencil stands inside the picture clear of its other keys, not lit, and a finger on the picture pans while the jets stream', `(${c0.col.toFixed(0)} % coloured; the page ${fit.over} px wider than the screen; the pencil ${Math.round(barFit.w)} x ${Math.round(barFit.h)}, over ${barFit.hits} keys; the finger moved the place ${went.toFixed(3)}; dye ${m0.dyeRes})`);
    await mc.close();
  }
}, 30);
