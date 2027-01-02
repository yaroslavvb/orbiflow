import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { menuIdsOn } from '../helpers/print-menu.mjs';
import { section, errors, ok, waitFrames, settled, open, openBare, openPrints, snap, diff } from '../harness.mjs';

// ---- his ask of Thu 10 Dec 2026: "I want a new selector for Jets called Time ... add a new controlled to select
// colors for the colorings for their color groups. I want you to replace multiscale checkbox ... by new control which
// allows me to specify coloring of the group ... I want to see the list of generators, and then for each generator, I
// specify an offset ... When I click Time + Color, I have a dialog with two tabs: Type, Time, and another one called
// Color ... there is a checkbox which unlocks generic color permutations and the dialog there lets me select a
// permutation for each generator ... I should have a selector which lets me select the minimal generator set. For
// instance *632 has a regular set of three mirrors, but there is also another generator set. Hovering over the
// generator should help me visualize what the generator is doing geometrically." And, the same hour: "Note that it's
// both time and color. The time should specify an offset". The key stands where the Multiscale box stood; the card is
// tc-ui.js, the drawing over the picture tc-over.js, what an assignment means for the fluid tc-kernel.js. (Since Sat
// 12 Dec 2026 the key is in the bar, at the left of the list's own: a section of its own, near the end.)
section('his ask of Thu 10 Dec 2026: "Time + Color" of the Jets opens a card with two tabs, Time and Color: each generator of the surface\'s group is given an offset in time and an offset (or a permutation) of the colours, a smaller set of generators can be chosen, and a generator under the pointer is drawn over the picture', async () => {
  const err0 = errors.length;
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
  const JETS = 'k=*632&print=jets';
  const R = (v) => Math.round(v);
  const look = (pg) => pg.evaluate(() => {
    const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom, seen: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
    const s = window.orbiflow.state(), t = window.orbiflow.tc(), j = window.orbiflow.jets(), menu = document.getElementById('print-menu'), pop = document.getElementById('tc-pop'), ae = document.activeElement;
    const hues = {}; for (const x of (j && j.jets) || []) hues[x.hue || '-'] = (hues[x.hue || '-'] || 0) + 1;
    const over = document.getElementById('tc-over');
    let ink = 0;
    if (over && !over.hidden && over.width) { const d = over.getContext('2d').getImageData(0, 0, over.width, over.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) ink++; }
    return {
      print: s.print, address: s.address, text: t.text, index: t.index, problem: t.info.problem, jets: j ? j.jets.length : 0, hues, card: t.card, over: t.over, ink,
      open: !!menu && !menu.hidden, menu: box(menu), scrolls: !!menu && menu.scrollHeight > menu.clientHeight + 1,
      rows: [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => ({ k: b.dataset.print, ...box(b) })),
      key: box(document.getElementById('print-tc')), pick: box(document.getElementById('print-pick')), views: box(document.getElementById('views-key')), info: box(document.getElementById('info-btn')), name: document.getElementById('print-tc').getAttribute('aria-label') || '',
      line: box(document.getElementById('print-visc')), pop: box(pop), role: pop ? pop.getAttribute('role') : '', label: pop ? pop.getAttribute('aria-label') : '',
      tabs: [...document.querySelectorAll('#tc-pop [role="tab"]')].map((b) => ({ t: b.textContent.trim(), on: b.getAttribute('aria-selected') === 'true', ...box(b) })),
      chips: [...document.querySelectorAll('#tc-pop .tc-gen .tc-chip')].map((b) => ({ ...box(b), off: b.disabled })),
      strips: document.querySelectorAll('#tc-pop .tc-perm-strip').length, note: (document.getElementById('tc-note') || {}).textContent || '',
      focus: ae ? (ae.id || (ae.dataset && (ae.dataset.print || ae.dataset.act)) || ae.tagName) : null, vw: window.innerWidth, vh: window.innerHeight,
      stage: box(document.getElementById('stage2')),
    };
  });
  const hasTc = (L, text) => new RegExp('(^|&)tc=' + text.replace(/\./g, '\\.') + '(&|$)').test(L.address), noTc = (L) => !/(^|&)tc=/.test(L.address);
  const press = async (pg, sel, wait = 4) => { await pg.click(sel); await waitFrames(pg, wait); };

  // -- a desk: the key in the bar, and the card it opens
  const { ctx, page: D } = await open(desk, JETS, true, true);
  await settled(D);
  await openPrints(D, true); await waitFrames(D, 3);
  const a = await look(D);
  // (∗632 has no pairs of pants, so no line for the Pants)
  ok(a.open && a.rows.length === menuIdsOn(false, true).length && a.line.seen && a.line.y >= a.rows.at(-1).b - 0.5 && a.line.b <= a.menu.b + 0.5 && !a.scrolls
      && a.key.seen && a.name === 'Time + Color' && Math.abs(a.key.y - a.pick.y) < 0.6 && a.pick.r <= a.views.x + 0.5 && a.views.r <= a.key.x + 0.5 && a.key.x - a.views.r < 12 && a.key.r <= a.info.x + 0.5 && a.info.x - a.key.r < 12,
    'on a desk (1280 by 800) a key named Time + Color stands in the bar under the Jets, between the views\' key and the ⓘ; the whole list has all the prints of ∗632 and the Viscosity line under them, and does not scroll',
    `("${a.name}"; the list's key from ${R(a.pick.x)} px, the views' from ${R(a.views.x)}, this one from ${R(a.key.x)} to ${R(a.key.r)}, the ⓘ from ${R(a.info.x)}; the last print to ${R(a.rows.at(-1).b)}, the Viscosity line from ${R(a.line.y)} to ${R(a.line.b)}, the list to ${R(a.menu.b)})`);
  await press(D, '#print-tc', 6);
  const b = await look(D);
  // (the set's own; behind them stand the two translations of the surface, since his note of Thu 31 Dec 2026, 21:00: a section of their own has those, n-1231-210050)
  const gensOf = (L) => (L.card.gens || []).slice(0, (L.card.rev || '').length).map((g) => g.name + ':' + g.what).join(' ');
  ok(!b.open && b.card.open && b.pop.seen && b.role === 'dialog' && b.label === 'Time + Color' && b.tabs.length === 3 && b.tabs[0].t === 'Color' && b.tabs[0].on && b.tabs[1].t === 'Time' && !b.tabs[1].on && b.tabs[2].t === 'Coupled' && !b.tabs[2].on
      && gensOf(b) === 'a:mirror b:mirror c:mirror' && b.card.gens.slice(3).map((g) => g.label).join() === 'Translation 1,Translation 2' && b.card.sets.join(' | ') === '3 mirrors | mirror + 6-fold rotation' && b.card.set === 0
      && b.pop.x >= 0 && b.pop.r <= b.vw + 0.5 && b.pop.y >= 0 && b.pop.b <= b.vh + 0.5 && b.text === '' && noTc(b) && b.note === '',
    'a press on the key closes the list and opens a card, a dialog named Time + Color, with its tabs, Color (in front), Time (his note of Mon 14 Dec, 14:25) and Coupled (his of Mon 28 Dec, 18:27, "a third tab"), and no explanation sentence below (Sun 13 Dec, 12:56); it lists the generators of ∗632, the mirrors a, b and c, and offers two sets of them, "3 mirrors" and "mirror + 6-fold rotation"; the card is whole in the window, and nothing is on yet',
    `(list open ${b.open}; the card ${R(b.pop.w)} by ${R(b.pop.h)} px at ${R(b.pop.x)}, ${R(b.pop.y)}; tabs ${b.tabs.map((t) => t.t + (t.on ? '*' : '')).join(' ')}; generators ${gensOf(b)}; sets ${b.card.sets.join(' | ')}; "${b.note}")`);

  // -- Time: an offset for a generator, and the others follow where the group asks it
  await press(D, '#tc-tab-time', 3);
  await press(D, '[data-act="time"][data-gen="0"][data-val="1"]', 8);
  await D.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 6000 }).catch(() => null);
  const c = await look(D);
  // (∗632 has four jets since Sun 27 Dec 2026: its three corners' and one between them, src/jet-between.js)
  ok(c.text === 't2.1.0.1' && c.index === 2 && c.jets === 8 && !c.problem && hasTc(c, 't2.1.0.1') && c.card.gens.map((g) => g.time).join('') === '10100' && c.note === '',
    'Time: a press on ½ in the row of the mirror a plays the picture half a period later across a, and across c with it, which the corner of order 3 between them asks; the fluid runs on two copies of the surface\'s piece, each jet laid in both, the address says tc=t2.1.0.1, and no "Index N" line clutters the footer (Mon 14 Dec, 21:11)',
    `(${c.text}; index ${c.index}; ${c.jets} jets; offsets in time ${c.card.gens.map((g) => g.time + '/' + c.card.m).join(' ')}; "${c.note}"; ${c.address})`);

  // -- the hand on the flow (fluid-hold-gl.js): on a flat surface whose assignment costs time, the flow is drawn towards
  // what it was one part of the period ago, carried by the generator; its strength can be set, and 0 is no hand
  await D.waitForFunction(() => { const h = window.orbiflow.fluid.hold(); return h.on && h.kept >= 30 && h.weights[0] === 1 && h.pulls > 20; }, null, { timeout: 12000 }).catch(() => null);
  const hd1 = await D.evaluate(() => window.orbiflow.fluid.hold());
  await D.evaluate(() => window.orbiflow.fluid.hold(0)); await waitFrames(D, 6);
  const hd2 = await D.evaluate(() => window.orbiflow.fluid.hold()); await waitFrames(D, 20);
  const hd3 = await D.evaluate(() => window.orbiflow.fluid.hold());
  await D.evaluate(() => window.orbiflow.fluid.hold(null)); await waitFrames(D, 20);
  const hd4 = await D.evaluate(() => window.orbiflow.fluid.hold());
  ok(hd1.on && hd1.rate > 0.05 && hd1.rate <= 2 && hd1.kept >= 30 && hd1.pulls > 20 && hd1.weights[0] === 1 && hd1.weights[1] === 1 && hd1.weights[2] === 0
      && hd2.rate === 0 && hd3.pulls === hd2.pulls && hd4.rate === hd1.rate && hd4.pulls > hd3.pulls,
    'with a timing on ∗632 the flow is held to the law: after one part of the period (3 s) the hand has kept the flow\'s past and pulls at every step, for the two mirrors that cost time; told a strength of 0 it stops pulling, and told nothing it pulls again as it opened',
    `(strength ${hd1.rate} a second; ${hd1.kept} pictures of the flow kept at ${hd1.res} px; ${hd1.pulls} pulls; the generators held ${hd1.weights.join(' ')}; at strength 0: ${hd3.pulls - hd2.pulls} pulls in 20 frames; again: ${hd4.pulls - hd3.pulls})`);

  // -- Color: an offset of the colours
  await press(D, '#tc-tab-color', 3);
  await press(D, '[data-act="col"][data-gen="1"][data-val="1"]', 8);
  await D.waitForFunction(() => window.orbiflow.tc().index === 4, null, { timeout: 6000 }).catch(() => null);
  const d = await look(D);
  ok(d.card.tab === 'color' && d.text === 'c2.0.1.0_t2.1.0.1' && d.index === 4 && d.jets === 16 && d.hues.azure === 8 && d.hues.vermilion === 8 && hasTc(d, 'c2.0.1.0_t2.1.0.1') && !d.problem,
    'Color: a press on +1 in the row of b swaps two colours across b; with the timing that makes four copies, sixteen jets, eight in each colour, and the address says both',
    `(${d.text}; index ${d.index}; ${d.jets} jets ${JSON.stringify(d.hues)}; ${d.address})`);

  // -- what a generator does, drawn over the picture while the pointer is on its row
  await D.hover('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(D, 6);
  const e = await look(D);
  await D.mouse.move(40, 400); await waitFrames(D, 6);
  const e2 = await look(D);
  const inStage = (p, L) => !!p && p[0] > 0 && p[1] > 0 && p[0] < L.stage.w && p[1] < L.stage.h;
  ok(e.over.on && e.over.type === 'mirror' && inStage(e.over.at, e) && inStage(e.over.to, e) && Math.hypot(e.over.at[0] - e.over.to[0], e.over.at[1] - e.over.to[1]) > 8 && e.ink > 20 && !e2.over.on && e2.ink === 0,
    'with the pointer on the row of b the mirror is drawn over the picture, as its own line (his note of Fri 11 Dec: "just highlight the mirror or the rotation generator"), the piece\'s own point and its copy both in the picture; with the pointer off the card nothing is drawn',
    `(drawn ${e.over.on}, a ${e.over.type}; the piece's point at ${e.over.at ? e.over.at.map(R).join(',') : '-'}, its copy at ${e.over.to ? e.over.to.map(R).join(',') : '-'}; ${e.ink} inked px of the canvas; then drawn ${e2.over.on}, ${e2.ink} inked)`);

  // -- the smaller set of generators: the same map of the group, said in a mirror and a sixth of a turn
  await press(D, '[data-act="set"][data-val="1"]', 8);
  const f = await look(D);
  ok(f.card.set === 1 && gensOf(f) === 'c:mirror ab:6-fold rotation' && f.text === 'g1_c2.0.1_t2.1.1' && f.index === 4 && f.jets === 16 && f.hues.azure === 8 && hasTc(f, 'g1_c2.0.1_t2.1.1'),
    'the other set, "mirror + 6-fold rotation": two rows, the mirror c and the turn ab; the picture is the same one (four copies, sixteen jets), and its offsets are said for these two: the turn ab swaps the colours and costs half a period',
    `(${gensOf(f)}; ${f.text}; index ${f.index}; ${f.jets} jets ${JSON.stringify(f.hues)})`);
  await D.hover('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(D, 6);
  const f2 = await look(D);
  ok(f2.over.on && f2.over.type === 'turn' && f2.ink > 20, 'with the pointer on the row of ab the sixth of a turn is drawn, as its centre', `(a ${f2.over.type}; ${f2.ink} inked px)`);
  await D.mouse.move(40, 400); await waitFrames(D, 3);
  await press(D, '[data-act="set"][data-val="0"]', 8);
  const f3 = await look(D);
  ok(f3.card.set === 0 && f3.text === 'c2.0.1.0_t2.1.0.1' && f3.index === 4, 'back at the three mirrors the offsets are as they were given', `(${f3.text})`);

  // -- any permutation: three colours, a mirror that swaps two of them. Until his note of Fri 11 Dec 2026, 21:55, a
  // set that did not fit the group waited in the card ("Not on the picture yet") until the other generators were
  // set by hand. Now they follow by the least change that fits ("do the simplest modification of the other
  // permutation"), and a permutation that no coloring has is not taken.
  await press(D, '#tc-generic', 6);
  await press(D, '[data-act="n"][data-val="3"]', 6);
  const g = await look(D);
  const bVals = await D.evaluate(() => [...document.querySelectorAll('.tc-perm-strip[data-gen="1"] .tc-pchip')].map((x) => ({ val: x.dataset.val, text: x.textContent.trim() })));
  await press(D, '.tc-perm-strip[data-gen="0"] [data-act="perm"][data-val="1.0.2"]', 8);
  await D.waitForFunction(() => /^p3\./.test(window.orbiflow.tc().text), null, { timeout: 6000 }).catch(() => null);
  const g2 = await look(D);
  // (the card says which generator followed by the name it has in every list, the mirror's two corners: since Thu 17 Dec
  //  2026 no letter, p-1921d119-1217-1148)
  const third = (g2.card.gens[2] || {}).label || '';
  ok(g.card.generic && g.strips === 5 && g.card.n === 3 && !g2.card.draft && /^∗\d–∗\d$/.test(third) && g2.note.startsWith(third + ' follows, to fit the group')
      && g2.text === 'p3.102.012.102_t2.1.0.1' && g2.index === 2 && !g2.problem && g2.card.gens.map((x) => x.perm).join(' ') === '(1 2) e (1 2) e e'
      && bVals.length === 4 && !bVals.some((x) => x.val === '1.2.0') && bVals.every((x) => !/\d/.test(x.text)),
    'with "Any permutation" ticked each generator has a compact horizontal strip of valid permutations written in coloured cycles with no numbers (Mon 14 Dec, 15:11 & 20:56); clicking (1 2) for the first mirror makes the third follow with the same swap onto the picture at once, said by its name, and impossible 3-cycles are excluded from the second mirror upfront',
    `(strips ${g.strips}; the second mirror's chips ${bVals.length}; after the first: "${g2.note}", ${g2.text}, index ${g2.index}, permutations ${g2.card.gens.map((x) => x.perm).join(' ')})`);

  // -- Clear puts one half down; Escape closes the card
  await press(D, '[data-act="none"]', 8);
  const h = await look(D);
  await press(D, '#tc-tab-time', 3);
  await press(D, '[data-act="none"]', 8);
  const h2 = await look(D);
  await D.keyboard.press('Escape'); await waitFrames(D, 3);
  const h3 = await look(D);
  ok(h.text === 't2.1.0.1' && h2.text === '' && noTc(h2) && h2.index === 1 && h2.jets === 4 && h2.card.open && !h3.card.open && h3.focus === 'print-tc',
    'Clear on the Color tab puts the colouring down and keeps the timing; Clear on the Time tab puts that down too, and the Jets are as the surface has them, the address without tc; Escape closes the card and the keyboard is back on its key',
    `(after the first Clear ${h.text}; after the second "${h2.text}", ${h2.jets} jets, ${h2.address}; after Escape open ${h3.card.open}, the keyboard on ${h3.focus})`);

  // -- an address: what the page writes, a page opened on it reads; another print has no key; a cusp is as any other surface
  await D.goto(D.url().split('#')[0] + '#k=*632&print=jets&tc=g1_c2.0.1_t2.1.1'); await D.reload(); await settled(D);
  await D.waitForFunction(() => window.orbiflow.tc().index === 4, null, { timeout: 8000 }).catch(() => null);
  const i1 = await look(D);
  await D.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(D, 4);
  await D.evaluate(() => window.orbiflow.setPrint('chain')); await waitFrames(D, 4);
  await press(D, '#print-pick', 3);
  const i2 = await look(D);
  await D.keyboard.press('Escape'); await waitFrames(D, 2);
  await D.evaluate(() => window.orbiflow.setPrint('jets')); await waitFrames(D, 6);
  await D.waitForFunction(() => window.orbiflow.tc().index === 4, null, { timeout: 8000 }).catch(() => null);
  await press(D, '#print-pick', 3);
  const i3 = await look(D);
  await D.keyboard.press('Escape'); await waitFrames(D, 2);
  ok(i1.text === 'g1_c2.0.1_t2.1.1' && i1.index === 4 && i1.jets === 16 && i1.hues.azure === 8 && i2.print === 'chain' && !i2.key.seen && !i2.card.open && noTc(i2) && i2.index === 1
      && i3.print === 'jets' && i3.key.seen && i3.name === 'Time + Color: 2 colors · period ÷ 2' && i3.index === 4 && hasTc(i3, 'g1_c2.0.1_t2.1.1'),
    'a page opened on an address that says tc=g1_c2.0.1_t2.1.1 has that assignment on; in the Voronoi print there is no key, an open card closes, and the address says nothing of it; the Jets again have the key, whose name says "2 colors · period ÷ 2", and the assignment as it was',
    `(opened: ${i1.text}, index ${i1.index}, ${i1.jets} jets; Voronoi: the key in sight ${i2.key.seen}, card open ${i2.card.open}, ${i2.address}; the Jets again: "${i3.name}", index ${i3.index})`);
  await D.fill('#custom-in', '23i'); await D.keyboard.press('Enter'); await settled(D);
  await D.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(D, 6);
  const j1 = await look(D);
  // (it said "Not yet on a surface with a cusp or a funnel." until his note of Fri 11 Dec 2026, 22:46: "I'm trying to do
  // the time plus color modifications for the two three infinity, and it says not yet implemented. implement this
  // functionality"; the section on that note has the rest)
  if (j1.chips.some((x) => !x.off)) await press(D, '[data-act="time"][data-gen="1"][data-val="1"]', 8);
  await D.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 8000 }).catch(() => null);
  const j2 = await look(D);
  ok(j1.card.open && !/cusp|yet/.test(j1.note) && j1.text === '' && j2.text === 't2.0.1' && j2.index === 2 && !j2.problem && j2.note === '',
    'on a surface with a cusp (23∞) the card takes an offset as on any other: half a period on the turn of two, and the fluid runs on two copies',
    `("${j1.note}"; ${j1.chips.filter((x) => !x.off).length} of ${j1.chips.length} offsets open; pressed: "${j2.text}", "${j2.note}")`);
  await ctx.close();

  // -- the sphere and the hyperbolic plane; and a slider, under which the assignment stays the same map of the group
  {
    const { ctx: c2, page: S } = await open(desk, 'k=*532&print=jets&tc=c2.1.1.1', true, true);
    await settled(S);
    await S.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 8000 }).catch(() => null);
    const s1 = await look(S);
    await S.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(S, 4);
    await S.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(S, 6);
    const s2 = await look(S);
    await S.waitForFunction(() => { const h = window.orbiflow.fluid.hold(); return h.on && h.kind === 'S' && h.pulls > 10; }, null, { timeout: 8000 }).catch(() => null);
    const sHold = await S.evaluate(() => window.orbiflow.fluid.hold());
    ok(s1.index === 2 && s1.jets === 6 && s1.hues.azure === 3 && s1.hues.vermilion === 3 && s2.over.on && s2.over.type === 'mirror' && s2.ink > 20
        && sHold.on && sHold.kind === 'S' && sHold.pulls > 10 && sHold.weights.join('') === '111' && sHold.rate > 1 && sHold.rate <= 4,
      'on the sphere, ∗532 with every mirror swapping two colours: two copies, six jets, three in each colour; a mirror is drawn over the globe; and the sphere\'s own hand holds the flow to the three mirrors', `(index ${s1.index}; ${s1.jets} jets ${JSON.stringify(s1.hues)}; drawn a ${s2.over.type}, ${s2.ink} inked samples; the hand: on ${sHold.on}, ${sHold.kind}, ${sHold.rate} a second, ${sHold.pulls} pulls, the generators held ${sHold.weights.join(' ')})`);
    await c2.close();
    const { ctx: c3, page: H } = await open(desk, 'k=2223&print=jets', true, true);
    await settled(H);
    await H.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(H, 6);
    await press(H, '[data-act="col"][data-gen="1"][data-val="1"]', 6);
    await press(H, '#tc-tab-time', 3);
    await press(H, '[data-act="time"][data-gen="2"][data-val="1"]', 8);
    await H.waitForFunction(() => window.orbiflow.tc().index === 4, null, { timeout: 8000 }).catch(() => null);
    const h1 = await look(H);
    // (the hand on the hyperbolic plane: a table baked for each generator that costs something, and the pull)
    await H.waitForFunction(() => { const h = window.orbiflow.fluid.hold(); return h.on && h.kind === 'H' && h.tables >= 1 && h.pulls > 10; }, null, { timeout: 8000 }).catch(() => null);
    const hHold = await H.evaluate(() => window.orbiflow.fluid.hold());
    await H.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(H, 6);
    const h1o = await look(H);
    await H.mouse.move(40, 400);
    await H.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); window.orbiflow.cut(); });
    await waitFrames(H, 8);
    const cutAt = await look(H);
    const swept = await H.evaluate(async () => {
      const len = document.querySelector('input[id^="len"]'), tw = document.querySelector('input[id^="tw"]');
      if (!len) return null;
      const texts = new Set(), index = new Set(), problems = new Set();
      for (let i = 0; i <= 90; i++) {
        len.value = String(1.0 + 1.6 * i / 90); len.dispatchEvent(new Event('input', { bubbles: true }));
        if (tw) { tw.value = String(-0.4 + 0.8 * i / 90); tw.dispatchEvent(new Event('input', { bubbles: true })); }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const t = window.orbiflow.tc();
        texts.add(t.text); index.add(t.index); if (t.info.problem) problems.add(t.info.problem);
      }
      return { texts: [...texts], index: [...index], problems: [...problems] };
    });
    await waitFrames(H, 10);
    const h2b = await look(H);
    await H.waitForFunction((n) => { const h = window.orbiflow.fluid.hold(); return h.on && h.kind === 'H' && h.tables > n; }, hHold.tables || 0, { timeout: 8000 }).catch(() => null);
    const hHold2 = await H.evaluate(() => window.orbiflow.fluid.hold());
    ok(h1.index === 4 && h1.jets === 16 && h1.hues.azure === 8 && h1.hues.vermilion === 8 && h1o.over.on && h1o.over.type === 'turn' && h1o.ink > 20
        && cutAt.index === 4 && cutAt.jets === 16 && !!swept && swept.index.join() === '4' && swept.problems.length === 0 && swept.texts.length >= 2 && h2b.index === 4 && h2b.jets === 16 && h2b.hues.azure === 8,
      'on the hyperbolic plane, 2223 with two colours and a period cut in two: four copies, sixteen jets; a turn is drawn in the disc; a Cut keeps the assignment; and while the cut\'s Length and Twist are drawn along, the fluid\'s piece is four copies at every step, with nothing refused, the offsets said anew for the generators of the reshaped surface',
      `(index ${h1.index}, ${h1.jets} jets ${JSON.stringify(h1.hues)}; drawn a ${h1o.over.type}; after the Cut index ${cutAt.index}; along the sliders: index ${swept ? swept.index.join(',') : '-'}, refused ${swept ? swept.problems.length : '-'}, said in ${swept ? swept.texts.length : 0} ways (${swept ? swept.texts.join(' ') : ''}); at the end ${h2b.jets} jets ${JSON.stringify(h2b.hues)})`);
    ok(hHold.on && hHold.kind === 'H' && hHold.tables >= 1 && hHold.pulls > 10 && hHold.rate > 1.2 && hHold.rate <= 4 && hHold.weights[0] === 1
        && hHold2.on && hHold2.kind === 'H' && hHold2.tables > hHold.tables && hHold2.pulls > hHold.pulls,
      'and there the flow is held to the law too: a table is baked for each generator that costs something, the hand pulls at every step, and for the surface reshaped by the sliders the tables are baked anew',
      `(${hHold.kind}, ${hHold.rate} a second; ${hHold.tables} baking, ${hHold.pulls} pulls, the generators held ${hHold.weights.join(' ')}; after the sliders ${hHold2.tables} bakings, ${hHold2.pulls} pulls)`);
    await c3.close();
  }

  // The two mirror swaps generate all six permutations. A slide advances time by one sixth.
  {
    const text = 'p3.021.102.012_t6.0.0.1';
    const { ctx, page: P } = await openBare(contextOf(pickDevices('pixel-10')[0]), 'k=**&e=2&print=clocks&tc=' + text);
    await P.waitForFunction(() => window.orbiflow.clocks().index === 36);
    const before = await look(P);
    await P.tap('#print-pick');
    await P.tap('#print-menu .print-opt[data-print="jets"]');
    await P.waitForFunction(() => window.orbiflow.jets()?.clock > 0.5);
    const first = await snap(P, 'orbitStart'), step = await P.evaluate(() => window.orbiflow.fluid().stepCount);
    await P.waitForFunction(n => window.orbiflow.fluid().stepCount >= n + 20, step);
    const last = await snap(P, 'orbitEnd'), moved = await diff(P, 'orbitStart', 'orbitEnd');
    const after = await look(P), parts = await P.evaluate(() => new Set(window.orbiflow.jets().jets.map(j => j.part)).size);
    ok(before.print === 'clocks' && before.text === text && after.print === 'jets' && after.text === text && hasTc(after, text)
        && !after.problem && after.index === 36 && after.jets === 108 && Object.keys(after.hues).length === 3 && parts === 6
        && first > 0 && first === last && moved > 0.001,
      'switching from Clocks to Jets on ** keeps all 36 copies streaming in three colours at six times',
      `(${after.text}, ${after.problem || after.index + ' copies'}, ${after.jets} jets, ${JSON.stringify(after.hues)}, ${parts} phases, ${(100 * moved).toFixed(2)}% changed)`);
    await ctx.close();
  }

  // -- a phone: the key as large as the bar's others; the card is a sheet at the foot; a tap on a generator's name keeps its drawing
  {
    const { ctx: c4, page: P } = await open(phone, JETS, true, true);
    await settled(P);
    const p0 = await look(P);
    await P.tap('#print-tc'); await waitFrames(P, 6);
    const p1 = await look(P);
    await P.tap('#tc-tab-color'); await waitFrames(P, 3);
    await P.tap('[data-act="col"][data-gen="0"][data-val="1"]'); await waitFrames(P, 8);
    await P.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 6000 }).catch(() => null);
    await P.tap('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(P, 6);
    const p2 = await look(P);
    await P.tap('.tc-gen[data-gen="1"] .tc-name'); await waitFrames(P, 6);
    const p3 = await look(P);
    ok(!p0.open && p0.key.seen && p0.key.h >= 37.5 && p0.key.w >= 37.5 && Math.abs(p0.key.h - p0.pick.h) < 0.6 && p0.key.x >= p0.pick.r - 0.5 && p0.key.r <= p1.vw + 0.5
        && p1.card.open && p1.pop.x >= 0 && p1.pop.r <= p1.vw + 0.5 && p1.pop.b <= p1.vh + 0.5 && p1.pop.y >= p1.stage.y + 0.5 * p1.stage.h && p1.tabs.every((t) => t.h >= 39.5) && p1.chips.every((x) => x.h >= 39.5)
        && p2.text === 'c2.1.0.1' && p2.index === 2 && p2.card.pinned === 1 && p2.over.on && p2.ink > 10 && p3.card.pinned === -1 && !p3.over.on,
      'on a phone (390 by 844) the key is in the bar, as large as its other keys (38 px); the card is a sheet at the foot of the screen, under the upper half of the picture, its tabs and offsets 40 px high or more; a finger on +1 colours the picture; a finger on a generator\'s name draws it and keeps it drawn, and a second one puts it away',
      `(the key ${R(p0.key.w)} by ${R(p0.key.h)} px; the sheet from ${R(p1.pop.y)} to ${R(p1.pop.b)} of ${p1.vh}, the picture from ${R(p1.stage.y)} to ${R(p1.stage.b)}; tabs ${R(Math.min(...p1.tabs.map((t) => t.h)))} px, offsets ${R(Math.min(...p1.chips.map((x) => x.h)))} px; ${p2.text}, index ${p2.index}; drawn ${p2.over.on} with ${p2.ink} inked samples, then ${p3.over.on})`);
    await c4.close();
  }

  // -- n-1213-100718: generator-set selector fits on one compact line with diagrams across devices and themes
  {
    const MULTI_SIGS = ['*23i', '*632', '2223', '*2223', '23*', '2*32'];
    const CASES = [
      { id: 'pixel-10', theme: 'dark', sigs: MULTI_SIGS },
      { id: 'pixel-10', theme: 'light', sigs: ['*23i', '2223'] },
      { id: 'pixel-9', theme: 'dark', sigs: ['*23i', '2223', '23*'] },
      { id: 'ipad-chrome', theme: 'dark', sigs: MULTI_SIGS },
      { id: 'laptop', theme: 'dark', sigs: MULTI_SIGS },
      { id: 'laptop', theme: 'light', sigs: ['*23i', '2223'] },
    ];
    const bad = [];
    for (const c of CASES) {
      const dev = pickDevices(c.id)[0];
      const { ctx, page } = await openBare(contextOf(dev, { colorScheme: c.theme }), `k=*23i&print=jets${c.theme === 'light' ? '&theme=light' : ''}`);
      try {
        for (const sig of c.sigs) {
          await page.evaluate(() => window.orbiflow.tcCard(false));
          await page.fill('#custom-in', sig);
          await page.keyboard.press('Enter');
          await settled(page);
          await page.evaluate(() => window.orbiflow.tcCard('color'));
          await page.waitForFunction(() => {
            const t = window.orbiflow.tc();
            return !t.info.wait && t.card.open && document.querySelectorAll('#tc-pop .tc-setchip').length > 1;
          });
          await waitFrames(page, 3);
          const m = await page.evaluate(() => {
            const pop = document.getElementById('tc-pop');
            const row = pop.querySelector('.tc-sets');
            const wrap = row.querySelector('.tc-chips');
            const chips = [...row.querySelectorAll('.tc-setchip')];
            const tops = new Set(chips.map((b) => Math.round(b.getBoundingClientRect().top)));
            const maxH = Math.max(...chips.map((b) => b.getBoundingClientRect().height));
            const svgs = chips.map((b) => b.querySelectorAll('svg.tc-gdiag').length);
            const genCount = window.orbiflow.tc().card.rev.length;   // (the set's own: the translations of ∗632 stand under either set)
            return {
              chipCount: chips.length,
              rows: tops.size,
              maxH,
              svgs,
              genCount,
              popOver: pop.scrollWidth > pop.clientWidth + 1,
              rowOver: row.scrollWidth > row.clientWidth + 1,
              wrapOver: wrap.scrollWidth > wrap.clientWidth + 1,
            };
          });
          const limitH = dev.touch ? 41 : 31;
          if (m.chipCount < 2 || m.rows !== 1 || m.maxH > limitH || m.popOver || m.rowOver || m.wrapOver || m.svgs[0] !== m.genCount || m.svgs.some((n) => n < 1)) {
            bad.push(`${c.id}/${c.theme}/${sig}: ${JSON.stringify(m)}`);
          }
        }
        // Switch generator set via the compact chip on *23i and confirm row count updates to match the diagram
        await page.evaluate(() => window.orbiflow.tcCard(false));
        await page.fill('#custom-in', '*23i');
        await page.keyboard.press('Enter');
        await settled(page);
        await page.evaluate(() => window.orbiflow.tcCard('color'));
        await page.waitForFunction(() => document.querySelectorAll('#tc-pop .tc-setchip').length === 2);
        await page.click('#tc-pop .tc-setchip[data-val="1"]');
        await waitFrames(page, 4);
        const switched = await page.evaluate(() => ({
          set: window.orbiflow.tc().card.set,
          gens: document.querySelectorAll('#tc-pop .tc-gen').length,
          svgs: document.querySelectorAll('#tc-pop .tc-setchip[data-val="1"] svg.tc-gdiag').length,
        }));
        if (switched.set !== 1 || switched.gens !== 2 || switched.svgs !== 2) {
          bad.push(`${c.id}/${c.theme}/*23i switch: ${JSON.stringify(switched)}`);
        }
      } finally {
        await ctx.close();
      }
    }
    ok(bad.length === 0,
      'generator-set selector renders compact SVG diagrams on a single line without wrapping or horizontal overflow across pixel-10, pixel-9, ipad-chrome, and laptop in both themes (n-1213-100718)',
      bad.join('; '));
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
