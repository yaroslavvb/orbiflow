import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, waitFrames, settled, open, errors, inkTo } from '../harness.mjs';

// His ask, typed Sat 19 Dec 2026: "To my color and time controls, also support generic space-time crystal. It's not
// only that I have offsets, but I also can do negation of time (as described in https://arxiv.org/abs/1703.03388).
// Under the color/time control, design a proper UI that lets me all explore time reversal symmetries, and give a
// corresponding solver which works with clocks and jets."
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
      dirs: q('.tc-dir').map((b) => ({ gen: Number(b.dataset.gen), on: b.getAttribute('aria-checked') === 'true', gray: gray(b), dead: b.disabled, role: b.getAttribute('role'), name: b.getAttribute('aria-label') || '', title: b.title, drawn: !!b.querySelector('svg'), words: b.textContent.trim(), ...box(b) })),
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
  const onSwitch = (c) => c.dirs.map((d) => (d.gray ? 'x' : d.on ? 'B' : 'F')).join('');
  const until = (pg, f, arg) => pg.waitForFunction(f, arg, { timeout: 8000 }).catch(() => null);
  const shut = async (ctx) => { await ctx.close(); };

  // THE LAW, read off the screen (as the Clocks' own section reads it; here with time turned round): the scrolls'
  // canvas at the time t, carried by the generator whose row the pointer is on (the page's own map of the canvas,
  // tcCarry), against the canvas at the time the law names: t less the generator's part of the period where it keeps
  // time's direction, and that part less t where it turns time round. `fwd`: read as if it kept time's direction;
  // `plain`: both sides at the same moment. (The moment is taken 0.23 of a period after the generator's part, where
  // a scroll is half full: a scroll read backwards from there is half full from its other end.)
  const lawOnScreen = (pg, gen, reach) => pg.evaluate(({ gen, reach }) => {
    const cv = document.getElementById('clocks'), W = cv.clientWidth, H = cv.clientHeight, dpr = cv.width / W, g2 = cv.getContext('2d');
    const st0 = window.orbiflow.clocks(), cardNow = window.orbiflow.tc().card, row = cardNow.gens[gen], m = cardNow.m, T = st0.period;
    const pts = [];
    for (let y = 12; y < H - 12; y += 6) for (let x = 12; x < W - 12; x += 6) pts.push([x + 0.5, y + 0.5]);
    const to = window.orbiflow.tcCarry(pts, reach);
    if (!to) return null;
    const grab = (t) => { window.orbiflow.clocks(((t % T) + T) % T); return g2.getImageData(0, 0, cv.width, cv.height).data; };
    const cat1 = (d, x, y) => {
      if (x < 0 || y < 0 || x >= cv.width || y >= cv.height) return null;
      const a = d[4 * (y * cv.width + x) + 3];
      // (nothing; an empty scroll, white at a tenth; a full one. Anything between is an outline or a soft edge: not judged)
      return a === 0 ? 'bg' : a >= 22 && a <= 31 ? 'body' : a >= 250 ? 'ink' : null;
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
  }, { gen, reach });
  const lawSaid = (l) => (l ? `${l.what}, ${l.back ? 'time turned round, ' : ''}${l.time}/${l.m} of the period: ${l.looked} places on scrolls, ${l.differ} differ (${l.fwd} read forwards, ${l.plain} at the same moment), ${l.full} full` : 'no map');
  const lawHolds = (l) => !!l && l.looked >= 150 && l.full >= 20 && l.differ <= 0.03 * l.looked;
  const lawAt = async (pg, gen, reach) => { await pg.hover(`.tc-gen[data-gen="${gen}"] .tc-name`); await waitFrames(pg, 6); return lawOnScreen(pg, gen, reach); };

  // ---- ∗642: every mirror can turn time round alone. The card's Time tab has a switch on each and a row of all eight ways
  const { ctx, page: D } = await open(desk, 'k=*642&print=clocks', true, true);
  await settled(D);
  await press(D, '#print-tc', 8);
  await press(D, '#tc-tab-time', 6);
  const a = await card(D);
  ok(a.strip.length === 8 && a.strip[0].val === '000' && a.strip[0].on && a.strip.filter((s) => s.on).length === 1 && a.stripBox && a.stripBox.group === 'radiogroup'
      && new Set(a.strip.map((s) => s.val)).size === 8 && a.turnings.length === 8 && a.strip.every((s) => s.drawn && s.name) && a.strip[0].name === 'No time reversal',
    'on ∗642 the card\'s Time tab has a row "Reversal" with every way the generators can turn time round, eight of them, the one that turns nothing first and chosen; each is a drawing with a name for a reader of the screen',
    `(${a.strip.map((s) => s.val + (s.on ? '*' : '')).join(' ')}; "${(a.strip[1] || {}).name}")`);
  ok(a.dirs.length === 3 && a.dirs.every((d) => d.role === 'switch' && !d.on && !d.gray && d.drawn && d.words === '' && /^Time reversal of /.test(d.name) && /time runs forwards$/.test(d.title)) && a.rev === '000' && a.text === '',
    'and each generator\'s row has a switch for the way its time runs: a drawing and no words, off as the card opens, named for a reader of the screen',
    `(${onSwitch(a)}; "${(a.dirs[0] || {}).name}", "${(a.dirs[0] || {}).title}")`);

  // a press of the first mirror's switch: that mirror alone runs backwards; the address and the Clocks have it
  await press(D, '.tc-dir[data-gen="0"]', 10);
  await until(D, () => window.orbiflow.clocks().index === 2);
  const b = await card(D);
  ok(b.rev === '100' && onSwitch(b) === 'BFF' && b.text === 't2.r0.0.0' && /(^|&)tc=t2\.r0\.0\.0(&|$)/.test(b.address) && b.problem === '' && (b.strip.find((s) => s.on) || {}).val === '100'
      && b.clocksIndex === 2 && b.classes.length === 2 && b.classes.filter((k) => k.back).length === 1 && /time runs backwards$/.test(b.dirs[0].title),
    'a press of the first mirror\'s switch turns that mirror\'s time round and no other\'s: the row of reversals has it chosen, the address says tc=t2.r0.0.0, and the Clocks have two kinds of copy, one of them running backwards',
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

  // the row of reversals under the keys: the arrows go along it and choose, round the end to the start
  await D.focus('.tc-turn-strip [data-act="turn"][aria-checked="true"]');
  await D.keyboard.press('ArrowRight'); await waitFrames(D, 8);
  const k1 = await card(D), n8 = b.strip.length, at1 = b.strip.findIndex((s) => s.val === '100');
  await D.keyboard.press('ArrowLeft'); await waitFrames(D, 8);
  await D.keyboard.press('ArrowLeft'); await waitFrames(D, 8);
  const k2 = await card(D);
  const next8 = (b.strip[(at1 + 1) % n8] || {}).val, prev8 = (b.strip[(at1 - 1 + n8) % n8] || {}).val;
  ok(at1 >= 0 && k1.rev === next8 && k1.focus && k1.focus.act === 'turn' && k1.focus.val === k1.rev && k1.focus.on && k2.rev === prev8 && k2.focus && k2.focus.val === k2.rev && k2.problem === '' && k1.problem === '',
    'under the keys the row of reversals is one list: the right arrow chooses the next way, the left arrow the one before, and the key stays on the one chosen',
    `(${b.rev} → ${k1.rev} → ${k2.rev}; the key on "${k2.focus && k2.focus.val}")`);
  // every one of the eight, chosen from the row, is an assignment the Clocks take
  const all = [];
  for (const s of a.strip) {
    await press(D, `.tc-turn-strip [data-act="turn"][data-val="${s.val}"]`, 6);
    await until(D, (want) => (window.orbiflow.clocks().classes || []).some((k) => k.back) === want, s.val !== '000');
    const c = await card(D);
    all.push({ val: s.val, rev: c.rev, problem: c.problem, index: c.clocksIndex, back: c.classes.filter((k) => k.back).length, sw: onSwitch(c), text: c.text });
  }
  ok(all.every((x) => x.rev === x.val && x.problem === '' && x.sw === x.val.replace(/1/g, 'B').replace(/0/g, 'F') && (x.val === '000' ? x.back === 0 : x.index >= 2 && x.back === x.index / 2)),
    'each of the eight ways, pressed in the row, is taken: the switches stand as it says, no way is refused, and under each that turns anything half of the Clocks\' kinds of copy run backwards',
    `(${all.map((x) => `${x.val}: ${x.text || 'nothing'} (${x.index} kinds, ${x.back} backwards)`).join('; ')})`);
  // Clear takes the turnings off with the offsets
  await press(D, '.tc-turn-strip [data-act="turn"][data-val="101"]', 6);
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
  await press(P, '.tc-dir[data-gen="0"]', 10);
  const s1 = await card(P);
  const three0 = s0.counts.find((x) => x.v === 3), three1 = s1.counts.find((x) => x.v === 3);
  ok(s0.strip.map((x) => x.val).join() === '000,111' && onSwitch(s0) === 'FFF' && s1.rev === '111' && onSwitch(s1) === 'BBB' && s1.text === 't2.r0.r0.r0' && /follow, to fit the group/.test(s1.note) && s1.problem === '',
    'on ∗333 the row has two ways, none and all three; a press of one mirror\'s switch turns all three, and the card\'s line says who followed',
    `(${s0.strip.map((x) => x.val).join(' ')}; ${onSwitch(s0)} → ${onSwitch(s1)}; ${s1.text}; "${s1.note}")`);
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
  // the switch pressed again: all three run on again, and the offsets that no longer fit are taken off, which is said
  await press(P, '.tc-dir[data-gen="1"]', 10);
  const s3 = await card(P);
  ok(s3.rev === '000' && onSwitch(s3) === 'FFF' && s3.text === '' && /follow, to fit the group/.test(s3.note) && /2 delays changed to fit the symmetry/.test(s3.note),
    'the switch pressed again turns all three back, and the two offsets that fit only under the reversal are taken off: the line says both',
    `(${onSwitch(s3)}; "${s3.text}"; "${s3.note}")`);
  await shut(c3);

  // ---- 3∗3 and 333: a switch with nothing to turn is gray, says why, and a press on it is not dead
  const { ctx: c4, page: G } = await open(desk, 'k=3*3&print=clocks', true, true);
  await settled(G);
  await cardOpen(G);
  const g0 = await card(G);
  await G.evaluate(() => { window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ':' + e.detail.reason)); });
  const gd = g0.dirs.find((d) => d.gray) || { x: 0, y: 0, w: 0, h: 0, title: '' };
  await G.mouse.click(gd.x + gd.w / 2, gd.y + gd.h / 2); await waitFrames(G, 8);
  const g1 = await card(G), noops = await G.evaluate(() => window.__noops.slice());
  ok(g0.strip.map((x) => x.val).join() === '00,10' && onSwitch(g0) === 'Fx' && !gd.dead && /^No time reversal for .+ on this surface$/.test(gd.title)
      && g1.rev === '00' && g1.text === '' && g1.note.replace(/\.$/, '') === gd.title && noops.includes('tc-dir:none') && Math.abs(g1.pop.h - g0.pop.h) < 1.5,
    'on 3∗3 the mirror can turn time round and the turn by a third cannot: its switch is gray and says why; a press on it changes nothing, the card\'s line says why for a moment, the press is in the page\'s record of those that changed nothing, and the card keeps its height',
    `(${g0.strip.map((x) => x.val).join(' ')}; ${onSwitch(g0)}; "${gd.title}"; the line: "${g1.note}"; recorded: ${noops.join(', ') || 'nothing'}; the card ${Math.round(g0.pop.h)} → ${Math.round(g1.pop.h)} px)`);
  await press(G, '.tc-dir[data-gen="0"]', 10);
  const g2 = await card(G);
  ok(g2.rev === '10' && g2.text === 't2.r0.0' && onSwitch(g2) === 'Bx', 'its mirror\'s switch is a key: pressed, the mirror turns time round', `(${onSwitch(g2)}; ${g2.text})`);
  await shut(c4);
  const { ctx: c5, page: N } = await open(desk, 'k=333&print=clocks', true, true);
  await settled(N);
  await cardOpen(N);
  const n0 = await card(N);
  ok(n0.strip.length === 0 && !n0.stripBox && onSwitch(n0) === 'xx' && n0.dirs.every((d) => /^No time reversal for .+ on this surface$/.test(d.title)) && n0.turnings.length === 1,
    'on 333, whose turns by a third can never turn time round, there is no row of reversals, and both switches are gray and say why',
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

  // ---- the Jets: each copy's nozzles run their round their own way. Where the fluid itself is run backwards (his
  // ask of Sat 19 Dec 2026, 22:57, in a section of its own: "the Jets' fluid runs backwards") the page has nothing to warn
  // of; on a surface where it is not yet, a sphere, the page says that only the sources follow the reversal.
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
  ok(onSwitch(j1) === 'BFB' && j1.strip.length === 8 && (j1.strip.find((s) => s.on) || {}).val === '101', 'under the Jets the card has the same switches and the same row', `(${onSwitch(j1)}; ${j1.strip.length} ways)`);
  await shut(c8);
  const { ctx: c8s, page: JS } = await open(desk, 'k=*532&print=jets&tc=t2.r0.r0.r0', true, true);
  await settled(JS);
  await until(JS, () => !!window.orbiflow.tc().info.loopProblem && window.orbiflow.jets().jets.length > 0);
  const sph = await jetsSay(JS);
  const WARN = 'Only the sources follow the time reversal. The fluid does not run backwards on this surface yet.';
  ok(sph.problem === '' && sph.index === 2 && sph.jets > 0 && sph.back === sph.jets / 2 && sph.loop === WARN && sph.warn === WARN && sph.shown && sph.role === 'status' && sph.keyName.includes(WARN),
    'on a sphere (∗532, every mirror turning time round), where the fluid is not run backwards yet, half the nozzles run their round backwards and the page says on the picture that only the sources follow the time reversal; the key\'s name carries the same sentence',
    `(${sph.text}: ${sph.index} kinds, ${sph.back} of ${sph.jets} jets backwards; "${sph.warn}", ${sph.shown ? 'in sight' : 'not in sight'}; the key: "${sph.keyName}")`);
  await shut(c8s);

  // ---- his touch screens: the card fits each, with the row and the switches in it, and a finger works them
  for (const id of ['pixel-10', 'pixel-9', 'pixel-10-frame', 'ipad-chrome']) {
    const dev = pickDevices(id)[0];
    const { ctx: cf, page: F } = await open(contextOf(dev), 'k=*642&print=clocks&tc=t4.r1.0.r2', true, true);
    await settled(F);
    await cardOpen(F);
    const f0 = await card(F);
    const chosen = f0.strip.find((s) => s.on) || { x: -1, r: -1 };
    ok(f0.pop.scroll <= f0.pop.wide + 1 && f0.page.scroll <= f0.page.wide + 1 && f0.pop.x >= -0.5 && f0.pop.r <= f0.page.w + 0.5 && f0.pop.b <= f0.page.h + 0.5
        && f0.dirs.length === 3 && f0.dirs.every((d) => d.w >= 30 && d.h >= 38 && d.x >= f0.pop.x && d.r <= f0.pop.r + 0.5)
        && f0.stripBox && f0.stripBox.x >= f0.pop.x && f0.stripBox.r <= f0.pop.r + 0.5 && chosen.x >= f0.stripBox.x - 1 && chosen.r <= f0.stripBox.r + 1 && f0.strip.every((s) => s.w >= 30 && s.h >= 38),
      `${dev.name}: the card is no wider than the screen and no taller; the switches are in it, a finger wide; the row of reversals is on its own line inside it, with the chosen way in sight`,
      `(the screen ${f0.page.w}×${f0.page.h}; the card ${Math.round(f0.pop.wide)} px wide, its content ${Math.round(f0.pop.scroll)}, down to ${Math.round(f0.pop.b)}; the row ${Math.round(f0.stripBox ? f0.stripBox.wide : 0)} px showing ${Math.round(f0.stripBox ? f0.stripBox.scroll : 0)}; switches ${f0.dirs.map((d) => Math.round(d.w) + '×' + Math.round(d.h)).join(', ')}; the chosen way at ${Math.round(chosen.x)}–${Math.round(chosen.r)})`);
    await F.tap('.tc-dir[data-gen="2"]'); await waitFrames(F, 10);
    const f1 = await card(F);
    await F.tap('.tc-turn-strip [data-act="turn"][data-val="000"]'); await waitFrames(F, 10);
    const f2 = await card(F);
    ok(f1.rev === '100' && onSwitch(f1) === 'BFF' && f1.problem === '' && f2.rev === '000' && onSwitch(f2) === 'FFF' && f2.problem === '' && f2.pop.scroll <= f2.pop.wide + 1,
      `${dev.name}: a finger on a switch turns that mirror's time, and a finger on the row's first way turns none`,
      `(${onSwitch(f0)} → ${onSwitch(f1)} (${f1.text}) → ${onSwitch(f2)} ("${f2.text}"))`);
    await shut(cf);
  }
  // a surface with many ways (two handles: sixteen), on the narrowest of them: the row scrolls inside the card, and the
  // chosen way, the last of the list, is brought into sight
  {
    const dev = pickDevices('pixel-10-frame')[0];
    const { ctx: cf, page: F } = await open(contextOf(dev), 'k=oo&print=clocks&tc=t2.r0.r0.r0.r0', true, true);
    await settled(F);
    await cardOpen(F);
    const m0 = await card(F);
    const chosen = m0.strip.find((s) => s.on) || { x: -1, r: -1, val: '' };
    ok(m0.strip.length === 16 && m0.rev === '1111' && chosen.val === '1111' && m0.problem === '' && m0.clocksIndex === 2 && m0.stripBox && m0.stripBox.scroll > m0.stripBox.wide + 20 && chosen.x >= m0.stripBox.x - 1 && chosen.r <= m0.stripBox.r + 1
        && m0.pop.scroll <= m0.pop.wide + 1 && m0.page.scroll <= m0.page.wide + 1 && onSwitch(m0) === 'BBBB',
      `${dev.name}, a surface with two handles: sixteen ways in the row, which scrolls inside the card and never widens it; the chosen way, all four turned, is in sight`,
      `(${m0.strip.length} ways; chosen ${chosen.val} at ${Math.round(chosen.x)}–${Math.round(chosen.r)} in a row from ${Math.round(m0.stripBox ? m0.stripBox.x : 0)} to ${Math.round(m0.stripBox ? m0.stripBox.r : 0)}, ${Math.round(m0.stripBox ? m0.stripBox.scroll : 0)} px long; ${onSwitch(m0)}; "${m0.problem}")`);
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
  //      periods: 4, 5 and 12, which put two to twelve offsets on a row): the switches stand in one column; what a
  //      generator is stands whole between its name and its switch (at ÷ 12 on ∗333 the word "mirror" ran under the
  //      switch, and on the iPad "translation" had 56 px of the 68 it needs); offsets that do not fit beside the
  //      switch stand on a line of their own under it, and more than four always do
  const rowsOf = (pg) => pg.evaluate(() => {
    const pop = document.getElementById('tc-pop');
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, r: r.right, y: r.top, b: r.bottom }; };
    return {
      text: window.orbiflow.tc().text, problem: window.orbiflow.tc().info.problem, pop: { wide: pop.clientWidth, scroll: pop.scrollWidth },
      // (a chip in a generator's row is a value on offer, and older checks and tools count them so: the switch is none,
      //  and the row of reversals has no chip of a permutation. The M5's whole run of Sat 19 Dec 2026 found the hover
      //  section's ".tc-gen .tc-chip:first-of-type" on two elements while the switch was a chip.)
      stray: pop.querySelectorAll('.tc-gen .tc-chip').length - pop.querySelectorAll('.tc-gen .tc-chips .tc-chip').length, pchips: pop.querySelectorAll('.tc-pchip').length,
      rows: [...pop.querySelectorAll('.tc-gen-time')].map((row) => {
        const what = row.querySelector('.tc-what'), chips = [...row.querySelectorAll('.tc-chips .tc-chip')].map(box);
        return { what: what.textContent, cut: what.scrollWidth > what.clientWidth + 0.5, whatBox: box(what), name: box(row.querySelector('.tc-name')), dir: box(row.querySelector('.tc-dir')), row: box(row),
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
      if (col.length && Math.max(...col) - Math.min(...col) > 0.5) bad.push(`${name}: the switches stand at ${col.map((x) => Math.round(x)).join(', ')}`);
      for (const x of r.rows) {
        rowsSeen++;
        const beside = x.top < x.dir.b - 1;
        if (!beside) under++;
        if (x.cut || x.name.r > x.whatBox.x + 0.5 || x.whatBox.r > x.dir.x + 0.5) bad.push(`${name}: "${x.what}" ${x.cut ? 'is cut short' : 'runs into its neighbour'} (${Math.round(x.whatBox.x)}–${Math.round(x.whatBox.r)}, the switch from ${Math.round(x.dir.x)})`);
        if (beside && (x.left < x.dir.r - 0.5 || x.lines !== 1)) bad.push(`${name}: ${x.n} offsets beside the switch on ${x.lines} lines, from ${Math.round(x.left)} (the switch ends at ${Math.round(x.dir.r)})`);
        if ((x.n > 4 && beside) || (x.n < 4 && !beside)) bad.push(`${name}: ${x.n} offsets ${beside ? 'beside the switch' : 'under the row'}`);
        if (x.left < x.row.x - 0.5 || x.right > x.row.r + 0.5) bad.push(`${name}: the offsets run from ${Math.round(x.left)} to ${Math.round(x.right)}, the row from ${Math.round(x.row.x)} to ${Math.round(x.row.r)}`);
      }
      said.push(`${name}: ${r.rows.map((x) => x.n + (x.top < x.dir.b - 1 ? '' : '↓')).join(' ')}`);
    }
    ok(!bad.length && rowsSeen >= 20 && under >= 8,
      `${dev.name}: in every row of the Time tab, on ${ROWS.length} surfaces and periods, the switches stand in one column, what the generator is stands whole between its name and its switch, and the offsets stand beside the switch on one line or under it, more than four always under; every chip of a generator's row is an offset on offer`,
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
    const a = await card(S), namesA = await names(), rowA = a.strip.map((x) => x.val);
    await slide(4);
    // (the card follows the shape a moment after the slider: wait for the row itself, and go on without it if it never comes)
    await until(S, (was) => [...document.querySelectorAll('#tc-pop .tc-turn-strip [data-act="turn"]')].map((e) => e.dataset.val).join(' ') !== was, rowA.join(' '));
    await waitFrames(S, 6);
    const b = await card(S), namesB = await names(), rowB = b.strip.map((x) => x.val);
    const moved = namesA.length === 4 && namesB.length === 4 && namesA.join('|') !== namesB.join('|') && [...namesA].sort().join('|') === [...namesB].sort().join('|');
    const taken = [];
    for (const p of rowB) {
      const sel = `#tc-pop .tc-turn-strip [data-act="turn"][data-val="${p}"]`;
      if (!(await S.$(sel))) { taken.push({ p, ok: false, said: 'no longer in the row' }); continue; }
      await press(S, sel);
      const c = await card(S);
      taken.push({ p, ok: c.rev === p && !c.problem && onSwitch(c) === p.replace(/1/g, 'B').replace(/0/g, 'F') && c.strip.filter((x) => x.on).map((x) => x.val).join() === p, said: c.problem || onSwitch(c) });
    }
    ok(moved && rowA.length === 4 && rowB.length === 4 && rowA[0] === '0000' && rowB[0] === '0000' && rowA.join(' ') !== rowB.join(' ') && taken.every((x) => x.ok),
      '∗3232 along its shape slider, with nothing set: the mirrors come to stand at other places, the row of reversals offers the ways of the places as they are now, and each of them pressed is taken',
      `(the mirrors ${namesA.join(', ')}, then ${namesB.join(', ')}; the row ${rowA.join(' ')}, then ${rowB.join(' ')}; pressed: ${taken.map((x) => x.p + (x.ok ? '' : ' NOT TAKEN: ' + String(x.said).slice(0, 60))).join(', ')})`);
    // and with a way set, the slider moved back as a hand moves it, in small steps: the same mirrors go on running
    // backwards, the card says them by the places its generators have, and the Clocks keep the law across every one
    // of them. (Under the Clocks the page keeps the generators of the piece the assignment was set in while it is on,
    // as it does on main for offsets alone: the address it then gives may not reopen the view. That is older than
    // this ask and is written in REQUESTS.md; this check holds whichever piece the card goes by.)
    const way = rowB.find((p) => /1/.test(p) && /0/.test(p)) || rowB[rowB.length - 1];
    if (await S.$(`#tc-pop .tc-turn-strip [data-act="turn"][data-val="${way}"]`)) await press(S, `#tc-pop .tc-turn-strip [data-act="turn"][data-val="${way}"]`);
    const set = await card(S), turnedNames = (c, nm) => nm.filter((_, i) => c.rev[i] === '1').sort().join(' and ');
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
      && back.strip.filter((x) => x.on).map((x) => x.val).join() === back.rev && back.strip.length === 4 && backNames === setNames
      && back.classes.some((k) => k.back) && back.classes.some((k) => !k.back) && laws.every(lawHolds) && laws.filter((l) => l.back).length === 2,
      '∗3232 with a reversal set, its slider moved back in small steps as a hand moves it: the same two mirrors go on running backwards, the card says them by the places its generators have, among the ways of its row, and the Clocks keep the law across all four mirrors',
      `(set ${way} at a length of 4: ${set.text}, ${setNames}; at 1.92: ${back.text} "${back.problem}", ${backNames}, the mirrors ${namesBack.join(', ')}, the row ${back.strip.map((x) => x.val + (x.on ? '*' : '')).join(' ')}; ${laws.map(lawSaid).join('; ')})`);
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
