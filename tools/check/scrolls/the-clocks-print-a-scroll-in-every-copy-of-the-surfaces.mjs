import { CLOCK_FAINT } from '../../../src/clocks.js';
import { menuIdsOn } from '../helpers/print-menu.mjs';
import { scrollsSeen } from '../helpers/scrolls-seen.mjs';
import { section, ok, waitFrames, settled, open, openPrints } from '../harness.mjs';

section('his note of Fri 11 Dec 2026 ("another pattern in addition to jets which has an animation component ... much simpler animation ... like the bucket slowly filling up, and then emptying from the other side ... add another layer that\'s there specifically to illustrate animation symmetry"): the Clocks print, a scroll in every copy of the surface\'s piece, which has an assignment\'s law exactly', async () => {
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const R = (v) => Math.round(100 * v) / 100;
  // (a scroll is its copy's ink, whole where it is full and this thin, of 255, where it is empty: his note of Tue 22 Dec 2026, 11:56)
  const THIN = Math.round(255 * CLOCK_FAINT);
  const clk = (pg) => pg.evaluate((thin) => {
    const c = window.orbiflow.clocks(), t = window.orbiflow.tc(), s = window.orbiflow.state(), cv = document.getElementById('clocks'), fl = document.querySelector('#stage2 canvas.fluid-gl');
    const shown = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
    let ink = 0, body = 0;
    if (cv && cv.width) { const d = window.__scrollsSeen(); for (let i = 3; i < d.length; i += 16) { if (d[i] > 215) ink++; else if (Math.abs(d[i] - thin) <= 4) body++; } }
    return {
      print: s.print, address: s.address, on: c.on, copies: c.copies || 0, drawn: c.drawn || 0, dots: c.dots || 0, ms: c.ms || 0, t: c.t, period: c.period, index: c.index || 1, n: c.n, m: c.m, problem: c.problem || '',
      classes: (c.classes || []).map((k) => ({ c: k.colour, ph: k.phase })), canvas: shown(cv), fluid: shown(fl), ink, body,
      text: t.text, tcProblem: t.info.problem, note: (document.getElementById('tc-note') || {}).textContent || '', card: t.card,
      key: shown(document.getElementById('print-tc')), listed: [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => b.dataset.print + ':' + b.querySelector('.print-name').textContent.trim()),
      mid: (c.at || []).slice().sort((a, b) => Math.hypot(a.x - cv.clientWidth / 2, a.y - cv.clientHeight / 2) - Math.hypot(b.x - cv.clientWidth / 2, b.y - cv.clientHeight / 2))[0] || null,
    };
  }, THIN);
  const press = async (pg, sel, n = 6) => { await pg.click(sel); await waitFrames(pg, n); };
  // THE LAW, read off the screen: the scrolls' canvas at the time t, carried by the generator whose row the pointer is
  // on (the page's own map of the canvas, fn.tcCarry), against the canvas a part τ of the period earlier, its inks
  // moved on as the generator moves the colours. `plain`: the same with no time and no colours, which must differ.
  const lawOnScreen = (pg, gen, reach) => pg.evaluate(({ gen, reach, thin }) => {
    const cv = document.getElementById('clocks'), W = cv.clientWidth, H = cv.clientHeight, dpr = cv.width / W;
    const st0 = window.orbiflow.clocks(), card = window.orbiflow.tc().card, row = card.gens[gen], n = card.n, m = card.m, T = st0.period;
    const pts = [];
    for (let y = 12; y < H - 12; y += 5) for (let x = 12; x < W - 12; x += 5) pts.push([x + 0.5, y + 0.5]);
    const to = window.orbiflow.tcCarry(pts, reach);
    if (!to) return null;
    const inks = st0.classes.map((k) => ({ c: k.colour, rgb: k.ink }));
    const grab = (t) => { window.orbiflow.clocks(t); return window.__scrollsSeen(); };
    const cat1 = (d, x, y) => {
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null;
      const i = 4 * (y * cv.width + x), a = d[i + 3];
      // (the full part of a scroll, or its empty part, each in the copy's colour; anything between the two strengths is an
      // outline, the soft edge of a shape, or a dot: not judged)
      if (a === 0) return 'bg';
      const part = a >= 250 ? 'ink' : Math.abs(a - thin) <= 4 ? 'thin' : null;
      if (!part) return null;
      let best = null, bd = 1e9;
      for (const k of inks) { const dd = Math.abs(d[i] - k.rgb[0]) + Math.abs(d[i + 1] - k.rgb[1]) + Math.abs(d[i + 2] - k.rgb[2]); if (dd < bd) { bd = dd; best = k.c; } }
      return bd < 60 ? part + best : null;
    };
    // (a place is judged where the pixel and the four beside it say the same: a place carried by a generator falls
    // between pixels, and at the edge of a shape the nearest pixel may be the other side's)
    const cat = (d, q) => {
      const x = Math.round(q[0] * dpr), y = Math.round(q[1] * dpr), c = cat1(d, x, y);
      if (c === null) return null;
      return cat1(d, x - 1, y) === c && cat1(d, x + 1, y) === c && cat1(d, x, y - 1) === c && cat1(d, x, y + 1) === c ? c : null;
    };
    const t = 1.9, time = row.time || 0, col = card.generic ? 0 : (row.col || 0), now = grab(t), then = grab(t - (time * T) / m + T);
    const move = (c) => c.replace(/\d+$/, (k) => (Number(k) + col) % Math.max(1, n));
    let looked = 0, differ = 0, plain = 0, full = 0;
    for (let k = 0; k < pts.length; k++) {
      if (!to[k]) continue;
      const a = cat(now, to[k]), b = cat(then, pts[k]), b0 = cat(now, pts[k]);
      if (a === null || b === null || b0 === null || (a === 'bg' && b === 'bg' && b0 === 'bg')) continue;
      looked++;
      if (a !== move(b)) differ++;
      if (a !== b0) plain++;
      if (a.startsWith('ink')) full++;
    }
    window.orbiflow.clocks(null);
    return { looked, differ, plain, full, time, m, col, n, what: row.what };
  }, { gen, reach, thin: THIN });
  const lawSaid = (l) => (l ? `${l.what} at ${l.time}/${l.m} of the period, colours +${l.col}: ${l.looked} places on scrolls, ${l.differ} differ (${l.plain} with no time and no colours), ${l.full} full` : 'no map');
  const lawHolds = (l, costs = true) => !!l && l.looked >= 150 && l.full >= 20 && l.differ <= 0.03 * l.looked && (!costs || l.plain >= 0.2 * l.looked);

  // -- the list: the Clocks under the Jets; chosen, the page draws scrolls and no fluid
  const { ctx, page: D } = await open(desk, 'k=*632&print=jets', true, true);
  await D.evaluate(scrollsSeen);
  await settled(D);
  await openPrints(D, true); await waitFrames(D, 3);
  const a0 = await clk(D);
  await press(D, '#print-menu .print-opt[data-print="clocks"]', 8);
  await D.waitForFunction(() => window.orbiflow.clocks().on && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
  const a = await clk(D);
  ok(a0.listed[0] === 'jets:Jets' && a0.listed.includes('scrolls:Scrolls') && a0.listed[a0.listed.indexOf('scrolls:Scrolls') + 1] === 'clocks:Swirls' && a0.listed[a0.listed.length - 1] === 'draw:Draw' && a0.listed.length === menuIdsOn(false, true).length && a.print === 'clocks' && /(^|&)print=clocks(&|$)/.test(a.address) && a.on && a.canvas && !a.fluid
      && a.copies > 50 && a.drawn > 40 && a.index === 1 && a.classes.length === 1 && a.problem === '' && a.body > 200,
    'the list of prints has "Swirls", the page\'s name for the Clocks since Mon 28 Dec 2026, paired with "Scrolls"; chosen, the page draws a scroll in every copy of the surface\'s piece on a canvas of its own (no fluid), all of one kind while no assignment is on, and the address says print=clocks',
    `(${a0.listed.slice(-3).join(', ')}; ${a.copies} copies, ${a.drawn} drawn; ${a.classes.length} kind; ${R(a.ms)} ms a frame; ${a.address})`);

  // -- the animation: the bucket fills from nothing in the first half of the period and empties in the second, and it runs
  const fills = [];
  for (const t of [0, 0.75, 1.5, 3, 4.5, 5.25, 6]) { await D.evaluate((t) => { window.orbiflow.clocks(t); }, t); fills.push((await clk(D)).ink); }
  await D.evaluate(() => { window.orbiflow.clocks(null); });
  const r1 = await clk(D); await D.waitForTimeout(700); const r2 = await clk(D);
  ok(fills[0] === 0 && fills[6] === 0 && fills[1] > 0 && fills[2] > fills[1] && fills[3] > fills[2] && fills[4] < fills[3] && fills[5] < fills[4] && fills[5] > 0
      && r2.t > r1.t + 0.4 && r2.t < r1.t + 1.4 && a.period === 6,
    'a scroll is empty at the turn of the period, fills through its first half, is full at the half, and empties through the second (the full part of the picture at 0, ⅛, ¼, ½, ¾, ⅞ and 1 of the period); and the print runs by itself, one period in 6 s',
    `(full: ${fills.join(', ')}; the print's time went from ${R(r1.t)} to ${R(r2.t)} s in 0.7 s)`);

  // -- an assignment: the key Time + Color is there for the Clocks too, and the card sets offsets as for the Jets
  const b0 = await clk(D);
  await press(D, '#print-tc', 8);
  await press(D, '#tc-tab-time', 4);
  await press(D, '[data-act="time"][data-gen="0"][data-val="1"]', 8);
  await D.waitForFunction(() => window.orbiflow.clocks().index === 2, null, { timeout: 6000 }).catch(() => null);
  const b = await clk(D);
  const dph = b.classes.length === 2 ? Math.abs(((b.classes[1].ph - b.classes[0].ph) % 1 + 1) % 1 - 0.5) : 9;
  ok(b0.key && b.text === 't2.1.0.1' && b.index === 2 && b.classes.length === 2 && dph < 1e-6 && /(^|&)tc=t2\.1\.0\.1(&|$)/.test(b.address) && b.note === '' && b.tcProblem === '',
    'the key Time + Color is in the bar under the Clocks as under the Jets; ½ for the mirror a (and c with it) gives two kinds of copy, half a period apart, with no Index footer text',
    `(${b.text}; ${b.classes.length} kinds, ${R(dph + 0.5)} of a period apart; "${b.note}"; ${b.address})`);
  await D.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(D, 6);
  const lawT = await lawOnScreen(D, 0, 9);
  await D.hover('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(D, 6);
  const lawFree = await lawOnScreen(D, 1, 9);
  ok(lawHolds(lawT) && lawHolds(lawFree, false) && lawFree.plain <= 0.03 * lawFree.looked,
    'THE LAW, read off the screen: the scrolls across the mirror a, half a period earlier, are the scrolls here (and at the same moment they are not); across b, which costs nothing, they are the same at the same moment',
    `(a: ${lawSaid(lawT)}; b: ${lawSaid(lawFree)})`);

  // -- colours: b moves every colour one on; the law across b is the other ink
  await press(D, '#tc-tab-color', 4);
  await press(D, '[data-act="col"][data-gen="1"][data-val="1"]', 8);
  await D.waitForFunction(() => window.orbiflow.clocks().index === 4, null, { timeout: 6000 }).catch(() => null);
  const c = await clk(D);
  await D.hover('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(D, 6);
  const lawC = await lawOnScreen(D, 1, 9);
  await D.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(D, 6);
  const lawCT = await lawOnScreen(D, 0, 9);
  ok(c.text === 'c2.0.1.0_t2.1.0.1' && c.index === 4 && new Set(c.classes.map((k) => k.c)).size === 2 && lawHolds(lawC) && lawC.col === 1 && lawHolds(lawCT) && lawCT.col === 0,
    'two colours, b moving each one on: four kinds of copy in two inks; across b a scroll has the other ink at the same moment, and across a the same ink half a period later',
    `(${c.text}; ${c.index} kinds; b: ${lawSaid(lawC)}; a: ${lawSaid(lawCT)})`);

  // -- the Jets and the Clocks count the copies alike: there and back, the copy under the middle keeps its kind
  const m1 = (await clk(D)).mid;
  await D.evaluate(() => window.orbiflow.setPrint('jets')); await D.waitForFunction(() => window.orbiflow.tc().index === 4 && window.orbiflow.jets().jets.length > 0, null, { timeout: 12000 }).catch(() => null);
  const j1 = await D.evaluate(() => ({ print: window.orbiflow.state().print, index: window.orbiflow.tc().index, note: (document.getElementById('tc-note') || {}).textContent || '', clocks: window.orbiflow.clocks().on }));
  await D.evaluate(() => window.orbiflow.setPrint('clocks')); await D.waitForFunction(() => window.orbiflow.clocks().on && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
  const m2 = (await clk(D)).mid;
  ok(j1.print === 'jets' && j1.index === 4 && !j1.clocks && j1.note === '' && m1 && m2 && m1.vi === m2.vi && Math.hypot(m1.x - m2.x, m1.y - m2.y) < 1,
    'the same assignment under the Jets (their fluid runs on four copies; the scrolls are gone) and back under the Clocks: the scroll in the middle is of the kind it was',
    `(under the Jets: index ${j1.index}, "${j1.note}"; the middle scroll's kind ${m1 ? m1.vi : '-'} before and ${m2 ? m2.vi : '-'} after)`);
  await ctx.close();

  // -- the hyperbolic plane and the sphere
  {
    const { ctx: c2, page: H } = await open(desk, 'k=3333&print=clocks&tc=t3.1.0.0', true, true);
    await H.evaluate(scrollsSeen);
    await settled(H);
    await H.waitForFunction(() => window.orbiflow.clocks().index === 3 && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
    const h = await clk(H);
    await H.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(H, 6);
    await H.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(H, 6);
    const lawH = await lawOnScreen(H, 0, 2.4);
    const phs = h.classes.map((k) => k.ph).sort((x, y) => x - y), thirds = phs.length === 3 && Math.abs(phs[1] - phs[0] - 1 / 3) < 1e-6 && Math.abs(phs[2] - phs[1] - 1 / 3) < 1e-6;
    ok(h.on && h.index === 3 && thirds && h.drawn > 30 && h.copies > 100 && h.ms < 25 && lawHolds(lawH),
      'in the disc, 3333 with a third of a turn costing a third of the period: three kinds of copy, a third of the period apart, the far ones as dots; and the law holds on the screen across that turn',
      `(${h.copies} copies: ${h.drawn} scrolls and ${h.dots} dots, ${R(h.ms)} ms a frame; ${lawSaid(lawH)})`);
    await c2.close();
    const { ctx: c3, page: S } = await open(desk, 'k=*532&print=clocks&tc=c2.1.1.1', true, true);
    await S.evaluate(scrollsSeen);
    await settled(S);
    await S.waitForFunction(() => window.orbiflow.clocks().index === 2 && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
    const sp = await clk(S);
    await S.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(S, 6);
    await S.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(S, 6);
    const lawS = await lawOnScreen(S, 0, 0.9);
    ok(sp.on && sp.index === 2 && sp.copies === 120 && sp.drawn > 30 && sp.drawn < 100 && lawHolds(lawS) && lawS.col === 1,
      'on the globe, ∗532 with every mirror moving the colours on: the 120 copies, those of the near side drawn, in two inks; and across a mirror a scroll has the other ink',
      `(${sp.copies} copies, ${sp.drawn} drawn; ${lawSaid(lawS)})`);
    await c3.close();
  }

  // -- a surface with a cusp: the Clocks take an offset, and the Jets take it over from them
  {
    const { ctx: c4, page: K } = await open(desk, 'k=23i&print=clocks', true, true);
    await K.evaluate(scrollsSeen);
    await settled(K);
    await K.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(K, 8);
    const k0 = await clk(K);
    const open1 = await K.evaluate(() => [...document.querySelectorAll('#tc-pop [data-act="time"]')].filter((b) => !b.disabled && b.dataset.val === '1').map((b) => b.dataset.gen));
    if (open1.length) await press(K, `[data-act="time"][data-gen="${open1[0]}"][data-val="1"]`, 8);
    await K.waitForFunction(() => window.orbiflow.clocks().index === 2, null, { timeout: 6000 }).catch(() => null);
    const k1 = await clk(K);
    await K.evaluate(() => window.orbiflow.setPrint('jets')); await K.waitForTimeout(1500);
    await K.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 8000 }).catch(() => null);
    const k2 = await K.evaluate(() => ({ note: (document.getElementById('tc-note') || {}).textContent || '', index: window.orbiflow.tc().index, text: window.orbiflow.tc().text, jets: window.orbiflow.jets().jets.length }));
    // (the Jets ran without it, and the card said "Not yet on a surface with a cusp or a funnel.", until his note of Fri 11 Dec 2026, 22:46)
    ok(k0.on && k0.drawn > 20 && !/cusp/.test(k0.note) && open1.length > 0 && k1.index === 2 && k1.classes.length === 2 && k1.tcProblem === '' && k1.text !== ''
        && k2.note === '' && k2.index === 2 && k2.text === k1.text && k2.jets > 1,
      'on a surface with a cusp (23∞) the Clocks take an offset in time (two kinds of copy), and under the Jets it is on as well: their fluid runs on two copies',
      `(the Clocks: ${k0.drawn} scrolls; offsets open for the generators ${open1.join(' ')}; then ${k1.text}, ${k1.index} kinds; under the Jets: ${k2.text}, index ${k2.index}, "${k2.note}", ${k2.jets} jets)`);
    await c4.close();
  }

  // -- a frieze's ring shows each scroll once; a phone; and a slider, under which the kinds stay
  {
    const { ctx: c5, page: F } = await open(desk, 'k=22i&print=clocks', true, true);
    await F.evaluate(scrollsSeen);
    await settled(F);
    await F.waitForFunction(() => window.orbiflow.clocks().on && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
    const f = await clk(F);
    ok(f.on && f.drawn > 4 && f.copies < 200 && f.ms < 25, 'a frieze (22∞), whose chart winds the plane round a ring: each scroll is drawn once, inside the frieze\'s strip', `(${f.copies} copies, ${f.drawn} drawn, ${R(f.ms)} ms a frame)`);
    await c5.close();
    const { ctx: c6, page: P } = await open(phone, 'k=2223&print=clocks&tc=c2.0.1.0_t2.0.0.1', true, true);
    await P.evaluate(scrollsSeen);
    await settled(P);
    await P.waitForFunction(() => window.orbiflow.clocks().index === 4 && window.orbiflow.clocks().drawn > 0, null, { timeout: 8000 }).catch(() => null);
    const p1 = await clk(P);
    await P.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); window.orbiflow.cut(); });
    await waitFrames(P, 8);
    const swept = await P.evaluate(async () => {
      const len = document.querySelector('input[id^="len"]'), tw = document.querySelector('input[id^="tw"]');
      if (!len) return null;
      const index = new Set(), problems = new Set(); let least = 1e9;
      for (let i = 0; i <= 40; i++) {
        len.value = String(1.0 + 1.6 * i / 40); len.dispatchEvent(new Event('input', { bubbles: true }));
        if (tw) { tw.value = String(-0.4 + 0.8 * i / 40); tw.dispatchEvent(new Event('input', { bubbles: true })); }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const c = window.orbiflow.clocks();
        index.add(c.index); if (c.problem) problems.add(c.problem); if (window.orbiflow.tc().info.problem) problems.add(window.orbiflow.tc().info.problem); least = Math.min(least, c.drawn || 0);
      }
      return { index: [...index], problems: [...problems], least };
    });
    const p2 = await clk(P);
    ok(p1.on && p1.index === 4 && p1.drawn > 10 && !!swept && swept.index.join() === '4' && swept.problems.length === 0 && swept.least > 5 && p2.index === 4,
      'on a phone, 2223 with two colours and a period cut in two: four kinds of copy; and while a cut\'s Length and Twist are drawn along there are four kinds at every step, with nothing refused and scrolls on the picture throughout',
      `(${p1.drawn} scrolls at first; along the sliders: kinds ${swept ? swept.index.join(',') : '-'}, refused ${swept ? swept.problems.length : '-'}, the fewest scrolls ${swept ? swept.least : '-'})`);
    await c6.close();
  }
});
