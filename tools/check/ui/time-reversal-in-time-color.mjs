import { CLOCK_FAINT } from '../../../src/clocks.js';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, waitFrames, settled, open, errors, inkTo } from '../harness.mjs';
import { scrollsSeen } from '../helpers/scrolls-seen.mjs';

// His ask, typed Sat 19 Dec 2026: "To my color and time controls, also support generic space-time crystal. It's not
// only that I have offsets, but I also can do negation of time (as described in https://arxiv.org/abs/1703.03388).
// Under the color/time control, design a proper UI that lets me all explore time reversal symmetries, and give a
// corresponding solver which works with clocks and jets."
//
// Until his note of Sat 26 Dec 2026, 11:08, a generator's row had one key for this, a switch; since then it has both ways, ▶
// and ◀, one choice of two (both-ways-of-time-stand-in-every-row.mjs). Here they are pressed for what they do.
//
// The list (principle 0): the card's Time tab on surfaces where every generator can turn time round alone (∗642),
// where they must turn together (∗333), where one cannot (3∗3), where none can (333) and where there are many ways
// (oo); under a mouse, the keys and a finger; at his laptop's size, his phones' and his iPad's; an address opened and
// reloaded, and one that fits no group; the Clocks, whose canvas is read, and the Jets.
section('his ask of Sat 19 Dec 2026 ("also support generic space-time crystal ... I also can do negation of time ... design a proper UI that lets me all explore time reversal symmetries, and give a corresponding solver which works with clocks and jets"): a switch on every generator and a row of every reversal in the card, the law with time turned round read off the Clocks, and what the Jets say of it', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);
  const card = (pg) => pg.evaluate(() => {
    const t = window.orbiflow.tc(), c = t.card, pop = document.getElementById('tc-pop'), q = (s) => [...pop.querySelectorAll(s)];
    const gray = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true';
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
    const ck = window.orbiflow.clocks ? window.orbiflow.clocks() : null, strip = pop.querySelector('.tc-turn-strip'), act = document.activeElement;
    return {
      text: t.text, index: t.index, problem: t.info.problem, loop: t.info.loopProblem || '', address: window.orbiflow.state().address,
      rev: c.rev, m: c.m, turnings: c.turnings || [], note: (document.getElementById('tc-note') || {}).textContent || '',
      back: c.gens.map((g) => !!g.back), canTurn: c.gens.map((g) => !!g.canTurn), times: c.gens.map((g) => g.time || 0),
      // (a generator's two ways, told by its way back: whether that is on, or gray; `fore` is the other)
      dirs: q('.tc-ways').map((w) => {
        const [fore, b] = [...w.querySelectorAll('.tc-dir')], lit = (x) => x.getAttribute('aria-checked') === 'true';
        return { gen: Number(b.dataset.gen), on: lit(b), gray: gray(b), dead: b.disabled, role: b.getAttribute('role'), name: b.getAttribute('aria-label') || '', title: b.title, drawn: !!b.querySelector('svg') && !!fore.querySelector('svg'), words: w.textContent.trim(),
          fore: { on: lit(fore), gray: gray(fore), title: fore.title, ...box(fore) }, group: w.getAttribute('role'), ...box(b) };
      }),
      strip: q('.tc-turn-strip [data-act="turn"]').map((b) => ({ val: b.dataset.val, on: b.getAttribute('aria-checked') === 'true', name: b.getAttribute('aria-label') || '', drawn: !!b.querySelector('svg'), ...box(b) })),
      stripBox: strip ? { ...box(strip), group: strip.getAttribute('role'), scroll: strip.scrollWidth, wide: strip.clientWidth } : null,
      counts: q('[data-act="m"]').map((b) => ({ v: Number(b.dataset.val), gray: gray(b), on: b.getAttribute('aria-checked') === 'true', title: b.title })),
      offs: q('.tc-gen').map((r) => [...r.querySelectorAll('[data-act="time"]')].map((b) => Number(b.dataset.val))),
      pop: { ...box(pop), scroll: pop.scrollWidth, wide: pop.clientWidth }, page: { scroll: document.documentElement.scrollWidth, wide: document.documentElement.clientWidth, w: window.innerWidth, h: window.innerHeight },
      focus: act && act.dataset ? { act: act.dataset.act || '', val: act.dataset.val || '', on: act.getAttribute('aria-checked') === 'true' } : null,
      classes: ck && ck.classes ? ck.classes.map((k) => ({ ph: k.phase, back: !!k.back })) : [], clocksIndex: ck ? ck.index || 1 : 0,
    };
  });
  const press = async (pg, sel, n = 8) => { await pg.click(sel); await waitFrames(pg, n); };
  const cardOpen = async (pg) => { await pg.evaluate(() => window.orbiflow.tcCard('time')); await pg.waitForSelector('#tc-pop .tc-gen'); await waitFrames(pg, 8); };
  /** The key of a generator's way: on (0) or back (1). */
  const wayKey = (gen, back) => `.tc-dir[data-gen="${gen}"][data-val="${back}"]`;
  // (of the set's own generators: what the translations of a flat surface have follows from these, n-1231-210050)
  const onSwitch = (c) => c.dirs.slice(0, c.rev.length).map((d) => (d.on === d.fore.on ? '?' : d.gray ? 'x' : d.on ? 'B' : 'F')).join('');
  const until = (pg, f, arg) => pg.waitForFunction(f, arg, { timeout: 8000 }).catch(() => null);
  const shut = async (ctx) => { await ctx.close(); };

  // THE LAW, read off the screen (as the Clocks' own section reads it; here with time turned round): the scrolls'
  // canvas at the time t, carried by the generator whose row the pointer is on (the page's own map of the canvas,
  // tcCarry), against the canvas at the time the law names: t less the generator's part of the period where it keeps
  // time's direction, and that part less t where it turns time round. `fwd`: read as if it kept time's direction;
  // `plain`: both sides at the same moment. (The moment is taken 0.23 of a period after the generator's part, where
  // a scroll is half full: a scroll read backwards from there is half full from its other end.)
  const lawOnScreen = (pg, gen, reach) => pg.evaluate(({ gen, reach, thin }) => {
    const cv = document.getElementById('clocks'), W = cv.clientWidth, H = cv.clientHeight, dpr = cv.width / W;
    const st0 = window.orbiflow.clocks(), cardNow = window.orbiflow.tc().card, row = cardNow.gens[gen], m = cardNow.m, T = st0.period;
    const pts = [];
    for (let y = 12; y < H - 12; y += 6) for (let x = 12; x < W - 12; x += 6) pts.push([x + 0.5, y + 0.5]);
    const to = window.orbiflow.tcCarry(pts, reach);
    if (!to) return null;
    const grab = (t) => { window.orbiflow.clocks(((t % T) + T) % T); return window.__scrollsSeen(); };
    const cat1 = (d, x, y) => {
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null;
      const a = d[4 * (y * cv.width + x) + 3];
      // (nothing; an empty scroll, its copy's ink at CLOCK_FAINT; a full one. Anything between is an outline or a soft edge: not judged)
      return a === 0 ? 'bg' : Math.abs(a - thin) <= 4 ? 'body' : a >= 250 ? 'ink' : null;
    };
    const cat = (d, q) => {
      const x = Math.round(q[0] * dpr), y = Math.round(q[1] * dpr), c = cat1(d, x, y);
      if (c === null) return null;
      return cat1(d, x - 1, y) === c && cat1(d, x + 1, y) === c && cat1(d, x, y - 1) === c && cat1(d, x, y + 1) === c ? c : null;
    };
    const lag = ((row.time || 0) * T) / m, back = !!row.back, t = lag + 0.23 * T;
    const now = grab(t), then = grab(back ? lag - t : t - lag), ahead = grab(t - lag);
    let looked = 0, differ = 0, fwd = 0, plain = 0, full = 0;
    for (let k = 0; k < pts.length; k++) {
      if (!to[k]) continue;
      const a = cat(now, to[k]), b = cat(then, pts[k]), f = cat(ahead, pts[k]), b0 = cat(now, pts[k]);
      if (a === null || b === null || f === null || b0 === null || (a === 'bg' && b === 'bg' && b0 === 'bg' && f === 'bg')) continue;
      looked++;
      if (a !== b) differ++;
      if (a !== f) fwd++;
      if (a !== b0) plain++;
      if (a === 'ink') full++;
    }
    window.orbiflow.clocks(null);
    return { looked, differ, fwd, plain, full, time: row.time || 0, m, back, what: row.what };
  }, { gen, reach, thin: Math.round(255 * CLOCK_FAINT) });
  const lawSaid = (l) => (l ? `${l.what}, ${l.back ? 'time turned round, ' : ''}${l.time}/${l.m} of the period: ${l.looked} places on scrolls, ${l.differ} differ (${l.fwd} read forwards, ${l.plain} at the same moment), ${l.full} full` : 'no map');
  const lawHolds = (l) => !!l && l.looked >= 150 && l.full >= 20 && l.differ <= 0.03 * l.looked;
  const lawAt = async (pg, gen, reach) => { await pg.hover(`.tc-gen[data-gen="${gen}"] .tc-name`); await waitFrames(pg, 6); await pg.evaluate(scrollsSeen); return lawOnScreen(pg, gen, reach); };

  // ---- ∗642: every mirror can turn time round alone. The card's Time tab has both ways on each
  const { ctx, page: D } = await open(desk, 'k=*642&print=clocks', true, true);
  await settled(D);
  await press(D, '#print-tc', 8);
  await press(D, '#tc-tab-time', 6);
  const a = await card(D);
  ok(a.strip.length === 0 && !a.stripBox && a.turnings.length === 8 && a.turnings[0] === '000' && new Set(a.turnings).size === 8,
    'on ∗642 the card\'s Time tab drops the Reversal row (n-1220-090028) while the model still reports all eight ways',
    `(strip=${a.strip.length}; ways=${a.turnings.join(' ')})`);
  ok(a.dirs.length === 3 && a.dirs.every((d) => d.group === 'radiogroup' && d.role === 'radio' && !d.on && !d.gray && d.fore.on && !d.fore.gray && d.drawn && d.words === '' && /time runs backwards$/.test(d.name) && d.title === d.name && /time runs forwards$/.test(d.fore.title)) && a.rev === '000' && a.text === '',
    'and each generator\'s row has both ways that its time can run: two drawings and no words, on and not back as the card opens, named for a reader of the screen',
    `(${onSwitch(a)}; "${(a.dirs[0] || {}).name}", "${(a.dirs[0] || {}).title}")`);

  // a press of the first mirror's way back: that mirror alone runs backwards; the address and the Clocks have it
  await press(D, wayKey(0, 1), 10);
  await until(D, () => window.orbiflow.clocks().index === 2);
  const b = await card(D);
  ok(b.rev === '100' && onSwitch(b) === 'BFF' && b.text === 't2.r0.0.0' && /(^|&)tc=t2\.r0\.0\.0(&|$)/.test(b.address) && b.problem === '' && !b.stripBox
      && b.clocksIndex === 2 && b.classes.length === 2 && b.classes.filter((k) => k.back).length === 1,
    'a press of the first mirror\'s way back turns that mirror\'s time round and no other\'s: the address says tc=t2.r0.0.0, and the Clocks have two kinds of copy, one of them running backwards',
    `(${b.rev}, ${onSwitch(b)}; ${b.text}; ${b.classes.length} kinds, ${b.classes.filter((k) => k.back).length} backwards; ${b.address})`);
  const law0 = await lawAt(D, 0, 2.4), lawFree = await lawAt(D, 1, 2.4);
  ok(lawHolds(law0) && law0.back && law0.plain >= 0.2 * law0.looked && lawHolds(lawFree) && !lawFree.back && lawFree.plain <= 0.03 * lawFree.looked,
    'THE LAW, read off the screen: across the mirror whose time is turned round the scrolls at the time −t are the scrolls here at t (and at the same moment they are not); across a mirror that costs nothing they are the same at the same moment',
    `(a: ${lawSaid(law0)}; b: ${lawSaid(lawFree)})`);

  // a mirror of time may stand at any moment: with the period in quarters, the first mirror takes a quarter
  await press(D, '[data-act="m"][data-val="4"]', 8);
  const q0 = await card(D);
  await press(D, '[data-act="time"][data-gen="0"][data-val="1"]', 10);
  await until(D, () => window.orbiflow.tc().text === 't4.r1.0.0');
  const q1 = await card(D);
  const lawQ = await lawAt(D, 0, 2.4);
  ok(q0.offs[0].join() === '0,1,2,3' && q0.offs[1].join() === '0,2' && q1.text === 't4.r1.0.0' && q1.clocksIndex === 2 && lawHolds(lawQ) && lawQ.back && lawQ.time === 1 && lawQ.fwd >= 0.2 * lawQ.looked && lawQ.plain >= 0.2 * lawQ.looked,
    'with the period in quarters the mirror that turns time round can have any of the four offsets, where a mirror that keeps time\'s direction has a half at the most; with a quarter on it the law holds across it read backwards, and not read forwards',
    `(a may have ${q0.offs[0].join(', ')}; b ${q0.offs[1].join(', ')}; ${q1.text}, ${q1.clocksIndex} kinds; a: ${lawSaid(lawQ)})`);

  // the row of reversals was removed (n-1220-090028); each generator's own ways cover them
  ok(b.strip.length === 0 && !b.stripBox && a.turnings.length === 8,
    'the row of reversals is removed (n-1220-090028) while the model still exposes all eight ways and each generator\'s own keys control them',
    `(strip=${b.strip.length}; ways=${a.turnings.length})`);
  // Clear takes the turnings off with the offsets
  await press(D, wayKey(2, 1), 6);
  const c0 = await card(D);
  await press(D, '#tc-pop [data-act="none"]', 8);
  const c1 = await card(D);
  ok(c0.rev === '101' && c1.rev === '000' && c1.text === '' && onSwitch(c1) === 'FFF' && !/(^|&)tc=/.test(c1.address),
    'Clear, on the Time tab, takes the turnings off with the offsets: nothing is on, and the address says nothing of it',
    `(${c0.rev} → ${c1.rev}; "${c1.text}"; ${c1.address})`);
  await shut(ctx);

  // ---- ∗333: the three mirrors turn together or not at all. A press takes the others with it and says so; and under
  // the reversal the period can be cut in three, which it cannot be without
  const { ctx: c3, page: P } = await open(desk, 'k=*333&print=clocks', true, true);
  await settled(P);
  await cardOpen(P);
  const s0 = await card(P);
  await press(P, wayKey(0, 1), 10);
  const s1 = await card(P);
  const three0 = s0.counts.find((x) => x.v === 3), three1 = s1.counts.find((x) => x.v === 3);
  ok(s0.strip.length === 0 && s0.turnings.join() === '000,111' && onSwitch(s0) === 'FFF' && s1.rev === '111' && onSwitch(s1) === 'BBB' && s1.text === 't2.r0.r0.r0' && /follow, to fit the group/.test(s1.note) && s1.problem === '',
    'on ∗333 the group has two ways, none and all three; a press of one mirror\'s way back turns all three, and the card\'s line says who followed',
    `(${s0.turnings.join(' ')}; ${onSwitch(s0)} → ${onSwitch(s1)}; ${s1.text}; "${s1.note}")`);
  ok(three0 && three0.gray && /^No offsets in thirds of the period on this surface$/.test(three0.title) && three1 && !three1.gray,
    'the period in thirds is gray on ∗333 while no time is turned round, and says why; under the reversal it is a key',
    `(3 before: ${three0 && three0.gray ? 'gray' : 'a key'}, "${three0 && three0.title}"; under the reversal: ${three1 && three1.gray ? 'gray' : 'a key'})`);
  await press(P, '[data-act="m"][data-val="3"]', 8);
  await press(P, '[data-act="time"][data-gen="0"][data-val="1"]', 8);
  await press(P, '[data-act="time"][data-gen="1"][data-val="2"]', 10);
  await until(P, () => window.orbiflow.clocks().index === 6);
  const s2 = await card(P);
  const law3 = await lawAt(P, 1, 9);
  ok(s2.text === 't3.r1.r2.r0' && s2.clocksIndex === 6 && s2.classes.filter((k) => k.back).length === 3 && lawHolds(law3) && law3.back && law3.time === 2 && law3.fwd >= 0.2 * law3.looked,
    'a third of the period on one mirror of time and two thirds on the next: six kinds of copy, three of them running backwards, and the law holds across the second mirror read backwards, and not forwards',
    `(${s2.text}; ${s2.clocksIndex} kinds, ${s2.classes.filter((k) => k.back).length} backwards; b: ${lawSaid(law3)})`);
  // the other way pressed: all three run on again, and the offsets that no longer fit are taken off, which is said
  await press(P, wayKey(1, 0), 10);
  const s3 = await card(P);
  ok(s3.rev === '000' && onSwitch(s3) === 'FFF' && s3.text === '' && /follow, to fit the group/.test(s3.note) && /2 offsets changed to fit the symmetry/.test(s3.note),
    'the way on, pressed, turns all three back, and the two offsets that fit only under the reversal are taken off: the line says both',
    `(${onSwitch(s3)}; "${s3.text}"; "${s3.note}")`);
  await shut(c3);

  // ---- 3∗3 and 333: a way back with nothing to turn is gray, says why, and a press on it is not dead
  const { ctx: c4, page: G } = await open(desk, 'k=3*3&print=clocks', true, true);
  await settled(G);
  await cardOpen(G);
  const g0 = await card(G);
  await G.evaluate(() => { window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ':' + e.detail.reason)); });
  const gd = g0.dirs.find((d) => d.gray) || { x: 0, y: 0, w: 0, h: 0, title: '' };
  await G.mouse.click(gd.x + gd.w / 2, gd.y + gd.h / 2); await waitFrames(G, 8);
  const g1 = await card(G), noops = await G.evaluate(() => window.__noops.slice());
  ok(g0.strip.length === 0 && g0.turnings.join() === '00,10' && onSwitch(g0) === 'Fx' && !gd.dead && /^No time reversal for .+ on this surface$/.test(gd.title)
      && g1.rev === '00' && g1.text === '' && g1.note.replace(/\.$/, '') === gd.title && noops.includes('tc-dir:none') && Math.abs(g1.pop.h - g0.pop.h) < 1.5,
    'on 3∗3 the mirror can turn time round and the turn by a third cannot: its way back is gray and says why; a press on it changes nothing, the card\'s line says why for a moment, the press is in the page\'s record of those that changed nothing, and the card keeps its height',
    `(${g0.turnings.join(' ')}; ${onSwitch(g0)}; "${gd.title}"; the line: "${g1.note}"; recorded: ${noops.join(', ') || 'nothing'}; the card ${Math.round(g0.pop.h)} → ${Math.round(g1.pop.h)} px)`);
  await press(G, wayKey(0, 1), 10);
  const g2 = await card(G);
  ok(g2.rev === '10' && g2.text === 't2.r0.0' && onSwitch(g2) === 'Bx', 'its mirror\'s way back is a key: pressed, the mirror turns time round', `(${onSwitch(g2)}; ${g2.text})`);
  await shut(c4);
  const { ctx: c5, page: N } = await open(desk, 'k=333&print=clocks', true, true);
  await settled(N);
  await cardOpen(N);
  const n0 = await card(N);
  ok(n0.strip.length === 0 && !n0.stripBox && onSwitch(n0) === 'xx' && n0.dirs.every((d) => /^No time reversal for .+ on this surface$/.test(d.title)) && n0.turnings.length === 1,
    'on 333, whose turns by a third can never turn time round, there is no row of reversals, and both ways back are gray and say why',
    `(${n0.strip.length} ways in a row; ${onSwitch(n0)}; "${(n0.dirs[0] || {}).title}")`);
  await shut(c5);

  // ---- an address with turnings in it opens as it says, and reloads so; one whose turnings fit no map says so
  const { ctx: c6, page: A } = await open(desk, 'k=*642&print=clocks&tc=t4.r1.0.r2', true, true);
  await settled(A);
  await until(A, () => window.orbiflow.clocks().index === 8);
  await cardOpen(A);
  const r0 = await card(A);
  await A.reload({ waitUntil: 'load' });
  await A.waitForFunction(() => window.orbiflow && window.orbiflow.state);
  await settled(A);
  await until(A, () => window.orbiflow.clocks().index === 8);
  await cardOpen(A);
  const r1 = await card(A);
  ok(r0.text === 't4.r1.0.r2' && r0.rev === '101' && onSwitch(r0) === 'BFB' && r0.clocksIndex === 8 && r0.classes.filter((k) => k.back).length === 4 && r0.times.join() === '1,0,2' && r0.problem === ''
      && r1.text === r0.text && r1.rev === r0.rev && onSwitch(r1) === 'BFB' && r1.clocksIndex === 8 && /(^|&)tc=t4\.r1\.0\.r2(&|$)/.test(r1.address),
    'the address tc=t4.r1.0.r2 opens with the first and the third mirror turning time round, at a quarter and a half of the period: eight kinds of copy, four of them backwards; and reloaded, the same',
    `(${r0.text}: ${onSwitch(r0)}, ${r0.clocksIndex} kinds, ${r0.classes.filter((k) => k.back).length} backwards; reloaded: ${r1.text}, ${onSwitch(r1)}; ${r1.address})`);
  await shut(c6);
  const { ctx: c7, page: B } = await open(desk, 'k=*632&print=clocks&tc=t2.r1.0.0', true, true);
  await settled(B);
  await cardOpen(B);
  const x0 = await card(B);
  ok(/^This time reversal does not fit the group: .+ would not come back to where it began\.$/.test(x0.problem) && /^No solution found\. This time reversal does not fit the group/.test(x0.loop) && x0.clocksIndex === 1,
    'an address whose turnings are no map of the group (on ∗632 the first mirror alone) is not drawn as if it were: the page says that the reversal does not fit, and which relation fails',
    `("${x0.problem}"; on the picture: "${x0.loop}"; ${x0.clocksIndex} kind)`);
  await shut(c7);

  // ---- the Jets: each copy's nozzles run their round their own way. The fluid itself is run backwards too (his ask of
  // Sat 19 Dec 2026, 22:57, in a section of its own: "the Jets' fluid runs backwards"), and the page has nothing to warn of.
  const jetsSay = (pg) => pg.evaluate(() => {
    const t = window.orbiflow.tc(), s = window.orbiflow.jets(), w = document.getElementById('tc-warning'), key = document.getElementById('print-tc');
    const r = w.getBoundingClientRect();
    return { text: t.text, index: t.index, loop: t.info.loopProblem || '', problem: t.info.problem, jets: s ? s.jets.length : 0, back: s ? s.jets.filter((x) => x.back).length : 0, parts: s ? [...new Set(s.jets.map((x) => Math.round(1000 * (x.part || 0)) / 1000))].sort((p, q) => p - q) : [],
      warn: w.textContent, hidden: !!w.hidden, shown: !w.hidden && r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5, role: w.getAttribute('role'), keyName: key.getAttribute('aria-label') || '' };
  });
  const { ctx: c8, page: J } = await open(desk, 'k=*642&print=jets&tc=t4.r1.0.r2', true, true);
  await settled(J);
  await until(J, () => window.orbiflow.tc().index === 8 && window.orbiflow.jets().jets.length > 0);
  const j0 = await jetsSay(J);
  ok(j0.text === 't4.r1.0.r2' && j0.index === 8 && j0.problem === '' && j0.jets > 0 && j0.jets % 8 === 0 && j0.back === j0.jets / 2 && j0.parts.join() === '0,0.25,0.5,0.75',
    'under the Jets the same address lays the nozzles in eight kinds of copy, a quarter of the period apart, and half of them run their round backwards',
    `(${j0.text}; ${j0.jets} jets, ${j0.back} backwards; parts ${j0.parts.join(', ')})`);
  ok(j0.loop === '' && j0.warn === '' && !j0.shown && !/Only the sources/.test(j0.keyName),
    'and where the fluid itself is run backwards (∗642) the page warns of nothing: no sentence on the picture, and none in the key\'s name',
    `(on the picture: "${j0.warn}"; the key: "${j0.keyName}")`);
  // the card under the Jets is the same card
  await cardOpen(J);
  const j1 = await card(J);
  ok(onSwitch(j1) === 'BFB' && !j1.stripBox && j1.turnings.length === 8 && j1.rev === '101', 'under the Jets the card has the same ways and no reversals row (n-1220-090028)', `(${onSwitch(j1)}; ${j1.turnings.length} ways)`);
  await shut(c8);
  // On a ball, a strip and a rosette the page said until Thu 24 Dec 2026 "Only the sources follow the time reversal. The
  // fluid does not run backwards on this surface yet." (his note of Tue 22 Dec, 20:23, of 432 on the globe: "so it failed to
  // solve it"), and of an offset beside the reversal that a strip's or a rosette's fluid did not follow it until Sun 27 Dec
  // (strips-and-rosettes-are-held-to-their-offsets.mjs).
  const saidBad = [], saidAll = [];
  let off = null;
  for (const [what, hash, switched] of [
    ['his view, 432 with its two colours', 'k=432&print=jets&tc=c2.1.0_t2.r0.0'], ['∗532, every mirror turning time round', 'k=*532&print=jets&tc=t2.r0.r0.r0'],
    ['a strip, ∗∞∞', 'k=*∞∞&print=jets&tc=t2.r0'], ['a rosette, ∗4•', 'k=*4.&print=jets&tc=t2.r0.r0'],
    ['a strip with an offset beside the reversal, 22∞', 'k=22∞&print=jets&tc=t2.r0.1'], ['a rosette with one, ∗4•', 'k=*4.&print=jets&tc=t2.r0.1', true],
  ]) {
    const { ctx, page: P } = await open(desk, hash, true, true);
    await settled(P);
    await until(P, () => window.orbiflow.tc().index > 1 && window.orbiflow.jets().jets.length > 0);
    const say = await jetsSay(P), line = `${what} (${say.text}): ${say.index} kinds, ${say.back} of ${say.jets} jets backwards; "${say.warn}", ${say.shown ? 'in sight' : 'not in sight'}; the key: "${say.keyName}"`;
    saidAll.push(line);
    if (!(say.problem === '' && say.jets > 0 && say.back === say.jets / 2 && say.loop === '' && say.warn === '' && !say.shown && !/Only the sources/.test(say.keyName))) saidBad.push(line);
    // (no surface is left on which the page has such a sentence to say: how it says one, by the hand on the flow switched off)
    if (switched) {
      await P.evaluate(() => window.orbiflow.fluid.hold(0));
      await until(P, () => !!window.orbiflow.tc().info.loopProblem);
      off = await jetsSay(P);
    }
    await shut(ctx);
  }
  ok(saidBad.length === 0,
    'on a ball, a strip and a rosette, where the fluid runs backwards too, half the nozzles run their round backwards and the page warns of nothing, on the picture or in the key\'s name, a strip and a rosette with an offset beside the reversal included',
    saidBad.length ? saidBad.join(' | ') : saidAll.join(' | '));
  ok(off && off.warn === 'Loop feedback is off.' && off.shown && off.role === 'status' && off.keyName.includes(off.warn),
    'and a law that the fluid is not held to is said on the picture, in sight, as a status, and in the key\'s name', `("${off && off.warn}", ${off && off.shown ? 'in sight' : 'not in sight'}; the key: "${off && off.keyName}")`);

  // ---- his touch screens: the card fits each, with the ways in it, and a finger works them
  for (const id of ['pixel-10', 'pixel-9', 'pixel-10-frame', 'ipad-chrome']) {
    const dev = pickDevices(id)[0];
    const { ctx: cf, page: F } = await open(contextOf(dev), 'k=*642&print=clocks&tc=t4.r1.0.r2', true, true);
    await settled(F);
    await cardOpen(F);
    const f0 = await card(F);
    ok(f0.pop.scroll <= f0.pop.wide + 1 && f0.page.scroll <= f0.page.wide + 1 && f0.pop.x >= -0.5 && f0.pop.r <= f0.page.w + 0.5 && f0.pop.b <= f0.page.h + 0.5
        && f0.dirs.length === 3 && f0.dirs.flatMap((d) => [d.fore, d]).every((d) => d.w >= 33.9 && d.h >= 39.9 && d.x >= f0.pop.x && d.r <= f0.pop.r + 0.5)
        && !f0.stripBox,
      `${dev.name}: the card is no wider than the screen and no taller; the ways are in it, each a finger wide; no reversals row is rendered (n-1220-090028)`,
      `(the screen ${f0.page.w}×${f0.page.h}; the card ${Math.round(f0.pop.wide)} px wide, its content ${Math.round(f0.pop.scroll)}, down to ${Math.round(f0.pop.b)}; ways ${f0.dirs.flatMap((d) => [d.fore, d]).map((d) => Math.round(d.w) + '×' + Math.round(d.h)).join(', ')})`);
    await F.tap(wayKey(2, 0)); await waitFrames(F, 10);
    const f1 = await card(F);
    await F.tap(wayKey(0, 0)); await waitFrames(F, 10);
    const f2 = await card(F);
    ok(f1.rev === '100' && onSwitch(f1) === 'BFF' && f1.problem === '' && f2.rev === '000' && onSwitch(f2) === 'FFF' && f2.problem === '' && f2.pop.scroll <= f2.pop.wide + 1,
      `${dev.name}: a finger on each mirror's way on turns its time back`,
      `(${onSwitch(f0)} → ${onSwitch(f1)} (${f1.text}) → ${onSwitch(f2)} ("${f2.text}"))`);
    await shut(cf);
  }
  // a surface with many ways (two handles: sixteen), on the narrowest of them: they fit without widening the card
  {
    const dev = pickDevices('pixel-10-frame')[0];
    const { ctx: cf, page: F } = await open(contextOf(dev), 'k=oo&print=clocks&tc=t2.r0.r0.r0.r0', true, true);
    await settled(F);
    await cardOpen(F);
    const m0 = await card(F);
    ok(m0.turnings.length === 16 && m0.rev === '1111' && m0.problem === '' && m0.clocksIndex === 2 && !m0.stripBox
        && m0.pop.scroll <= m0.pop.wide + 1 && m0.page.scroll <= m0.page.wide + 1 && onSwitch(m0) === 'BBBB',
      `${dev.name}, a surface with two handles: sixteen ways in the model, no reversals strip, card never widens`,
      `(${m0.turnings.length} ways; ${onSwitch(m0)}; "${m0.problem}")`);
    await shut(cf);
  }

  // ---- the same law where another painter draws the Clocks: a flat surface on Riemann's sphere and on the projective
  //      disc is worked out at every pixel by the ball's shader (clocks-ball-gl.js), on a canvas of its own. Read off
  //      the screen itself, which reads whatever painter drew it: the picture at the time t, carried by the generator
  //      the pointer is on, against the picture at the time the law names (and, to show the reading can fail, against
  //      the time it would name if the generator kept time's direction)
  const lawOnShots = async (pg, gen, reach) => {
    await cardOpen(pg);
    await pg.hover(`.tc-gen[data-gen="${gen}"] .tc-name`); await waitFrames(pg, 8);
    const plan = await pg.evaluate(({ gen, reach }) => {
      const cv = document.getElementById('clocks'), r = cv.getBoundingClientRect(), W = cv.clientWidth, H = cv.clientHeight;
      const st0 = window.orbiflow.clocks(), cardNow = window.orbiflow.tc().card, row = cardNow.gens[gen], ball = document.querySelector('canvas.clocks-ball');
      const pts = [];
      for (let y = 12; y < H - 12; y += 8) for (let x = 12; x < W - 12; x += 8) pts.push([x + 0.5, y + 0.5]);
      return { rect: [r.left, r.top, r.width, r.height], pts, to: window.orbiflow.tcCarry(pts, reach), T: st0.period, m: cardNow.m, time: row.time || 0, back: !!row.back, what: row.what,
        ball: !!ball && getComputedStyle(ball).display !== 'none' && ball.getBoundingClientRect().width > 200 };
    }, { gen, reach });
    if (!plan.to) return null;
    await pg.click('#tc-close'); await pg.mouse.move(4, 4); await waitFrames(pg, 6);
    const clip = { x: Math.max(0, plan.rect[0]), y: Math.max(0, plan.rect[1]), width: plan.rect[2], height: plan.rect[3] };
    const T = plan.T, lag = (plan.time * T) / plan.m, t = lag + 0.23 * T;
    const shot = async (tt) => { await pg.evaluate((x) => window.orbiflow.clocks(x), ((tt % T) + T) % T); await waitFrames(pg, 8); return (await pg.screenshot({ clip })).toString('base64'); };
    const now = await shot(t), then = await shot(plan.back ? lag - t : t - lag), ahead = await shot(t - lag);
    await pg.evaluate(() => window.orbiflow.clocks(null));
    const res = await pg.evaluate(async ({ now, then, ahead, pts, to, wide }) => {
      const load = async (b64) => {
        const bin = atob(b64), u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const bmp = await createImageBitmap(new Blob([u8], { type: 'image/png' }));
        const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
        const g = cv.getContext('2d'); g.drawImage(bmp, 0, 0);
        return { w: bmp.width, h: bmp.height, d: g.getImageData(0, 0, bmp.width, bmp.height).data };
      };
      const A = await load(now), B = await load(then), F = await load(ahead), dpr = A.w / wide;
      const px = (im, x, y) => (x < 2 || y < 2 || x >= im.w - 2 || y >= im.h - 2 ? null : [im.d[4 * (y * im.w + x)], im.d[4 * (y * im.w + x) + 1], im.d[4 * (y * im.w + x) + 2]]);
      const near = (a, b, tol) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
      // (a place is judged where the picture is even about it: not on an outline, nor on a soft edge)
      const flat = (im, q) => {
        const x = Math.round(q[0] * dpr), y = Math.round(q[1] * dpr), c = px(im, x, y);
        if (!c) return null;
        for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) { const n = px(im, x + dx, y + dy); if (!n || !near(c, n, 6)) return null; }
        return c;
      };
      // (the ground is the commonest colour of the picture; ink is far more coloured than the ground and than a
      //  scroll's empty body, which are gray)
      const count = new Map();
      for (let i = 0; i < A.d.length; i += 4 * 97) { const k = (A.d[i] >> 2) + ',' + (A.d[i + 1] >> 2) + ',' + (A.d[i + 2] >> 2); count.set(k, (count.get(k) || 0) + 1); }
      const bg = [...count].sort((a, b) => b[1] - a[1])[0][0].split(',').map((x) => Number(x) * 4 + 2);
      const isBg = (c) => near(c, bg, 8), inky = (c) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) > 60;
      let looked = 0, differ = 0, fwd = 0, full = 0;
      for (let k = 0; k < pts.length; k++) {
        if (!to[k]) continue;
        const a = flat(A, to[k]), b = flat(B, pts[k]), f = flat(F, pts[k]), b0 = flat(A, pts[k]);
        if (!a || !b || !f || !b0 || (isBg(a) && isBg(b) && isBg(b0) && isBg(f))) continue;
        looked++;
        if (!near(a, b, 28)) differ++;
        if (!near(a, f, 28)) fwd++;
        if (inky(a)) full++;
      }
      return { looked, differ, fwd, full };
    }, { now, then, ahead, pts: plan.pts, to: plan.to, wide: plan.rect[2] });
    return { ...res, time: plan.time, m: plan.m, back: plan.back, what: plan.what, ball: plan.ball };
  };
  const shotsSaid = (l) => (l ? `${l.what}, ${l.back ? 'time turned round, ' : ''}${l.time}/${l.m} of the period, ${l.ball ? 'the ball\'s painter' : 'NOT the ball\'s painter'}: ${l.looked} places, ${l.differ} differ (${l.fwd} read forwards), ${l.full} on ink` : 'no map');
  const shotsHold = (l) => !!l && l.ball && l.looked >= 1000 && l.full >= 200 && l.differ <= 0.03 * l.looked;
  {
    const { ctx: cb, page: R } = await open(desk, 'k=*2222&chart=riemann&print=clocks&tc=t4.r1.0.r3.0', true, true);
    await settled(R);
    const b0 = await R.evaluate(() => ({ text: window.orbiflow.tc().text, problem: window.orbiflow.tc().info.problem, back: window.orbiflow.clocks().classes.filter((k) => k.back).length, index: window.orbiflow.clocks().index }));
    const r0 = await lawOnShots(R, 0, 9), r2 = await lawOnShots(R, 2, 9), r1 = await lawOnShots(R, 1, 9);
    ok(b0.text === 't4.r1.0.r3.0' && b0.problem === '' && b0.back * 2 === b0.index && shotsHold(r0) && r0.back && r0.fwd >= 0.3 * r0.looked && shotsHold(r2) && r2.back && r2.fwd >= 0.3 * r2.looked && shotsHold(r1) && !r1.back,
      'the same law where the ball\'s painter draws the Clocks, ∗2222 on Riemann\'s sphere with two mirrors turned and a quarter and three quarters on them: read off the screen across each of them, and across a mirror that keeps time\'s direction',
      `(${b0.text}, ${b0.index} kinds, ${b0.back} backwards, "${b0.problem}"; ${shotsSaid(r0)}; ${shotsSaid(r2)}; ${shotsSaid(r1)})`);
    await shut(cb);
    const { ctx: cp, page: Q } = await open(desk, 'k=o&chart=proj&print=clocks&tc=t4.r0.2', true, true);
    await settled(Q);
    const q0 = await lawOnShots(Q, 0, 9), q1 = await lawOnShots(Q, 1, 9);
    ok(shotsHold(q0) && q0.back && q0.fwd >= 0.3 * q0.looked && shotsHold(q1) && !q1.back,
      'and on the projective disc, a torus with one of its two slides turned: read off the screen across the slide that turns time round, and across the other, half a period on',
      `(${shotsSaid(q0)}; ${shotsSaid(q1)})`);
    await shut(cp);
  }

  // ---- the rows of the Time tab, swept (the screens: his laptop, his iPad, his phone, and the phone in Spacesheep's
  //      frame; the generators: mirrors with long names, a rotation, handles, glide reflections, a rotoreflection; the
  //      periods: 4, 5 and 12, which put two to twelve offsets on a row): the ways stand in one column; what a
  //      generator is stands whole between its name and its ways (at ÷ 12 on ∗333 the word "mirror" ran under the
  //      key, and on the iPad "translation" had 56 px of the 68 it needs); offsets that do not fit beside the
  //      ways stand on a line of their own under them, and more than four always do
  const rowsOf = (pg) => pg.evaluate(() => {
    const pop = document.getElementById('tc-pop');
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, r: r.right, y: r.top, b: r.bottom }; };
    return {
      text: window.orbiflow.tc().text, problem: window.orbiflow.tc().info.problem, pop: { wide: pop.clientWidth, scroll: pop.scrollWidth },
      // (a chip in a generator's row is a value on offer, and older checks and tools count them so: a way is none, and
      //  there is no chip of a permutation. The M5's whole run of Sat 19 Dec 2026 found the hover section's
      //  ".tc-gen .tc-chip:first-of-type" on two elements while the key for time's way was a chip.)
      stray: pop.querySelectorAll('.tc-gen .tc-chip').length - pop.querySelectorAll('.tc-gen .tc-chips .tc-chip').length, pchips: pop.querySelectorAll('.tc-pchip').length,
      rows: [...pop.querySelectorAll('.tc-gen-time')].map((row) => {
        const what = row.querySelector('.tc-what'), chips = [...row.querySelectorAll('.tc-chips .tc-chip')].map(box);
        return { what: what.textContent, cut: what.scrollWidth > what.clientWidth + 0.5, whatBox: box(what), name: box(row.querySelector('.tc-name')), dir: box(row.querySelector('.tc-ways')), row: box(row),
          n: chips.length, lines: new Set(chips.map((c) => Math.round(c.y))).size, top: Math.min(...chips.map((c) => c.y)), left: Math.min(...chips.map((c) => c.x)), right: Math.max(...chips.map((c) => c.r)) };
      }),
    };
  });
  const ROWS = [
    ['∗642 ÷ 4', 'k=*642&print=clocks&tc=t4.r1.0.r2', 't4.r1.0.r2'], ['∗642 ÷ 12', 'k=*642&print=clocks&tc=t12.r1.0.r4', 't12.r1.0.r4'],
    ['∗333 ÷ 12', 'k=*333&print=clocks&tc=t12.r1.r5.r9', 't12.r1.r5.r9'], ['∗333 ÷ 5', 'k=*333&print=clocks&tc=t5.r1.r1.r1', 't5.r1.r1.r1'],
    ['3∗3 ÷ 12', 'k=3*3&print=clocks&tc=t12.r5.0', 't12.r5.0'], ['two handles ÷ 4', 'k=oo&print=clocks&tc=t4.r0.r0.r0.r0', 't4.r0.r0.r0.r0'],
    ['×× ÷ 4', 'k=xx&print=clocks&tc=t4.1.1', 't4.1.1'], ['3× ÷ 12', 'k=3x&print=clocks&tc=t12.2', 't12.2'],
  ];
  for (const id of ['laptop', 'ipad-chrome', 'pixel-10', 'pixel-10-frame']) {
    const dev = pickDevices(id)[0];
    const { ctx: cl, page: L } = await open(contextOf(dev), ROWS[0][1], true, true);
    const base = L.url().split('#')[0], bad = [], said = [];
    let rowsSeen = 0, under = 0;
    for (const [name, hash, text] of ROWS) {
      if (hash !== ROWS[0][1]) {
        await L.goto('about:blank');
        await L.goto(base + '#' + hash, { waitUntil: 'load' });
        await L.waitForFunction(() => window.orbiflow && window.orbiflow.state);
      }
      await until(L, (t) => window.orbiflow.tc().text === t, text);
      await cardOpen(L);
      const r = await rowsOf(L);
      const col = r.rows.map((x) => x.dir.x);
      if (r.text !== text || r.problem || !r.rows.length) bad.push(`${name}: the address gave "${r.text}" ("${r.problem}"), ${r.rows.length} rows`);
      if (r.pop.scroll > r.pop.wide + 1) bad.push(`${name}: the card's content is ${r.pop.scroll} px in ${r.pop.wide}`);
      if (r.stray || r.pchips) bad.push(`${name}: ${r.stray} chips in the generators' rows that are no value on offer, ${r.pchips} chips of a permutation on the Time tab`);
      if (col.length && Math.max(...col) - Math.min(...col) > 0.5) bad.push(`${name}: the ways stand at ${col.map((x) => Math.round(x)).join(', ')}`);
      for (const x of r.rows) {
        rowsSeen++;
        const beside = x.top < x.dir.b - 1;
        if (!beside) under++;
        if (x.cut || x.name.r > x.whatBox.x + 0.5 || x.whatBox.r > x.dir.x + 0.5) bad.push(`${name}: "${x.what}" ${x.cut ? 'is cut short' : 'runs into its neighbour'} (${Math.round(x.whatBox.x)}–${Math.round(x.whatBox.r)}, the ways from ${Math.round(x.dir.x)})`);
        if (beside && (x.left < x.dir.r - 0.5 || x.lines !== 1)) bad.push(`${name}: ${x.n} offsets beside the ways on ${x.lines} lines, from ${Math.round(x.left)} (the ways end at ${Math.round(x.dir.r)})`);
        // (three of a translation go under it where the long names above leave "mirror" no room beside three: ∗333 on the iPad. tc-stand.js, giveWordsRoom)
        if ((x.n > 4 && beside) || (x.n < 4 && !beside && !(x.n === 3 && /^translation/.test(x.what)))) bad.push(`${name}: ${x.n} offsets ${beside ? 'beside the ways' : 'under the row'}`);
        if (x.left < x.row.x - 0.5 || x.right > x.row.r + 0.5) bad.push(`${name}: the offsets run from ${Math.round(x.left)} to ${Math.round(x.right)}, the row from ${Math.round(x.row.x)} to ${Math.round(x.row.r)}`);
      }
      said.push(`${name}: ${r.rows.map((x) => x.n + (x.top < x.dir.b - 1 ? '' : '↓')).join(' ')}`);
    }
    ok(!bad.length && rowsSeen >= 20 && under >= 8,
      `${dev.name}: in every row of the Time tab, on ${ROWS.length} surfaces and periods, the ways stand in one column, what the generator is stands whole between its name and its ways, and the offsets stand beside the ways on one line or under them, more than four always under; every chip of a generator's row is an offset on offer`,
      `(${rowsSeen} rows, ${under} with their offsets under; offsets by row, ↓ where under: ${said.join('; ')}${bad.length ? '. NOT SO: ' + bad.slice(0, 6).join('; ') : ''})`);
    await shut(cl);
  }

  // ---- the row of reversals follows the piece, not the surface's name. A way is said by the generators' places, and
  //      a shape slider can change which mirror stands at which place while the name stays: on ∗3232 the four mirrors
  //      stand in another order once its length is past about 3, and the ways are others by place. (A reading of the
  //      change found the row still offering the first shape's ways there: it had kept them by the surface's name.)
  {
    const { ctx: cs, page: S } = await open(desk, 'k=*3232&print=clocks', true, true);
    await cardOpen(S);
    const names = () => S.evaluate(() => [...document.querySelectorAll('#tc-pop .tc-gen-time .tc-name')].map((e) => e.textContent));
    const slide = async (v) => {
      await S.evaluate((v) => { const el = document.querySelector('.card input[type=range]'); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
      await settled(S); await waitFrames(S, 10);
    };
    const a = await card(S), namesA = await names(), rowA = a.turnings;
    await slide(4);
    // (the card follows the shape a moment after the slider: wait for the group's ways to update)
    await until(S, (was) => (window.orbiflow.tc().card.turnings || []).join(' ') !== was, rowA.join(' '));
    await waitFrames(S, 6);
    const b = await card(S), namesB = await names(), rowB = b.turnings;
    const moved = namesA.length === 4 && namesB.length === 4 && namesA.join('|') !== namesB.join('|') && [...namesA].sort().join('|') === [...namesB].sort().join('|');
    const way = rowB.find((p) => /1/.test(p) && /0/.test(p)) || rowB[rowB.length - 1];
    const gIdx = way.indexOf('1');
    if (gIdx >= 0) await press(S, wayKey(gIdx, 1));
    const set = await card(S);
    ok(moved && rowA.length === 4 && rowB.length === 4 && rowA[0] === '0000' && rowB[0] === '0000' && rowA.join(' ') !== rowB.join(' ') && set.rev === way && !set.problem && onSwitch(set) === way.replace(/1/g, 'B').replace(/0/g, 'F'),
      '∗3232 along its shape slider, with nothing set: the mirrors come to stand at other places, the model offers the ways of the places as they are now, and a press on a mirror\'s way back takes the matching one',
      `(the mirrors ${namesA.join(', ')}, then ${namesB.join(', ')}; the ways ${rowA.join(' ')}, then ${rowB.join(' ')}; set ${set.rev} "${set.problem}")`);
    // and with a way set, the slider moved back as a hand moves it, in small steps: the same mirrors go on running
    // backwards, the card says them by the places its generators have, and the Clocks keep the law across every one
    // of them.
    const turnedNames = (c, nm) => nm.filter((_, i) => c.rev[i] === '1').sort().join(' and ');
    const setNames = turnedNames(set, namesB);
    for (let i = 1; i <= 24; i++) {
      await S.evaluate((v) => { const el = document.querySelector('.card input[type=range]'); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, 4 + (1.92 - 4) * i / 24);
      await waitFrames(S, 3);
    }
    await S.evaluate(() => document.querySelector('.card input[type=range]').dispatchEvent(new Event('change', { bubbles: true })));
    await settled(S); await S.waitForTimeout(1200);
    const back = await card(S), namesBack = await names(), backNames = turnedNames(back, namesBack);
    const laws = [];
    for (let g = 0; g < 4; g++) laws.push(await lawAt(S, g, 2.4));
    ok(set.rev === way && !set.problem && !back.problem && /1/.test(back.rev) && onSwitch(back) === back.rev.replace(/1/g, 'B').replace(/0/g, 'F')
      && back.turnings.includes(back.rev) && back.turnings.length === 4 && backNames === setNames
      && back.classes.some((k) => k.back) && back.classes.some((k) => !k.back) && laws.every(lawHolds) && laws.filter((l) => l.back).length === 2,
      '∗3232 with a reversal set, its slider moved back in small steps as a hand moves it: the same two mirrors go on running backwards, the card says them by the places its generators have, among the ways of its group, and the Clocks keep the law across all four mirrors',
      `(set ${way} at a length of 4: ${set.text}, ${setNames}; at 1.92: ${back.text} "${back.problem}", ${backNames}, the mirrors ${namesBack.join(', ')}, the ways ${back.turnings.join(' ')}; ${laws.map(lawSaid).join('; ')})`);
    await shut(cs);
  }

  // ---- the pencil over the Clocks. A stroke's copy across a symmetry that turns time round is laid when its scroll
  //      comes to the part the stroke's own scroll stood at: at the offset less the time, by the scrolls' own clock.
  //      The loop's clock for the Jets is another (it begins with the first stroke), and told by it the copy came off
  //      its scroll by twice what lies between the two. With every mirror of ∗333 turning time round at no offset and
  //      the scrolls stood at t, the copy is due after the period less 2 t, whatever the loop's clock says.
  {
    const { ctx: cq, page: K } = await open(desk, 'k=*333&print=clocks&marks=0&tc=t2.r0.r0.r0', true, true);
    await settled(K);
    await inkTo(K, 'draw');
    await waitFrames(K, 6);
    const echo = () => K.evaluate(() => { const e = window.orbiflow.fluid().echoes, c = window.orbiflow.clocks(); return { at: e.at, clock: e.clock, next: e.next, waiting: e.waiting, laid: e.laid, t: c.t, T: c.period, index: c.index }; });
    const run0 = await echo();
    await K.waitForTimeout(300);
    const run1 = await echo();
    const T = run1.T, round = (x) => ((x % T) + T) % T;
    // (stood at a time that puts the copy's wait well inside the period, and 1.5 s or more from what the loop's own clock would make it)
    const d = [1.5, 0.75, 2.25].find((d) => { const w = round(-2 * (run1.clock + d)); return w >= 1.8 && w <= 5.6; }) || 1.5;
    const tHeld = run1.clock + d;
    await K.evaluate((t) => window.orbiflow.clocks(t), tHeld);
    await waitFrames(K, 3);
    const held = await echo();
    ok(run1.index === 2 && Math.abs(run1.at - run1.t) < 0.25 && run1.at - run0.at > 0.15 && run1.at - run0.at < 2 && Math.abs(held.at - tHeld) < 1e-6,
      'over the Clocks the time a stroke of the pencil is laid at, for its copies that run backwards, is the scrolls\' own: it runs with them, and stands where they are stood',
      `(the scrolls drawn at ${run1.t.toFixed(3)} s, a stroke would be laid at ${run1.at.toFixed(3)} s; 0.3 s before, at ${run0.at.toFixed(3)} s; stood at ${tHeld.toFixed(3)} s: ${held.at.toFixed(3)} s; the loop's own clock says ${held.clock.toFixed(3)} s)`);
    const spot = await K.evaluate(() => {
      const c = window.orbiflow.clocks(), r = document.getElementById('c2').getBoundingClientRect(), mx = r.width / 2, my = r.height / 2;
      let best = null, bd = Infinity;
      for (const it of c.at || []) {
        if (it.x < 120 || it.x > r.width - 120 || it.y < 160 || it.y > r.height - 120) continue;
        const dd = Math.hypot(it.x - mx, it.y - my);
        if (dd < bd) { bd = dd; best = it; }
      }
      return best && { x: r.left + best.x, y: r.top + best.y };
    });
    let after = null;
    if (spot) {
      await K.mouse.move(spot.x, spot.y); await K.mouse.down();
      await K.mouse.move(spot.x + 12, spot.y - 6); await waitFrames(K, 1);
      await K.mouse.move(spot.x + 24, spot.y - 12); await waitFrames(K, 1);
      await K.mouse.up(); await waitFrames(K, 2);
      after = await echo();
    }
    const W = round(-2 * tHeld), span = after ? after.clock - held.clock : NaN, wrong = round(-2 * held.clock);
    ok(!!after && after.waiting > 0 && Number.isFinite(after.next) && after.next <= W + 0.05 && after.next >= W - span - 0.05 && span >= 0 && span < 1.2,
      'with every mirror of ∗333 turning time round and the scrolls stood at a time t, the copy of a stroke of the pencil is due after the period less 2 t, by the scrolls\' time and not by the loop\'s own clock',
      after ? `(stood at ${tHeld.toFixed(3)} s: due after ${W.toFixed(3)} s; ${span.toFixed(3)} s after the stroke began the page has it due in ${after.next === null ? 'none' : after.next.toFixed(3)} s, with ${after.waiting} waiting; told by the loop's clock, ${held.clock.toFixed(3)} s then, it would have been ${wrong.toFixed(3)} s)` : '(no scroll in the middle of the picture to draw on)');
    await K.evaluate(() => window.orbiflow.clocks(null));
    await shut(cq);
  }

  ok(errors.length === err0, 'no page error on the way', `(${errors.slice(err0, err0 + 3).map((e) => (e && e.message) || String(e)).join(' | ')})`);
}, 45);
