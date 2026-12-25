import { section, errors, ok, waitFrames, open, openPrints, rest, inked } from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 16:22: "I need better support for, um, rectangular layouts ... maybe there is a way
// to move, uh, the controls to the side so that the surface visualization maximizes the area. Right now, things don't
// fit in. On the bottom, uh, looking at two two two F on my iPad, the bottom controls don't fit, so I need to scroll to
// get to them. So some extra work needs to be done to improve user interface for horizontal layout." On a touch screen
// on its side (a tablet; a phone turned over) the picture stands at the left over the whole height of the screen, and
// everything else is one column at its right. A screen nearer to square than five to four, and the toy keep the layouts
// they had. Since Sat 12 Dec 2026 a tablet's picture is the whole window and the column lies over its right side, until
// the scissors want that side for themselves (his notes of Fri 11 Dec, 16:38: "use the whole space", and 18:24), and a
// screen under a mouse has the same; a phone on its side keeps the column beside the picture.
section('his note of Sat 5 Dec 2026, 16:22: a touch screen on its side has the picture over its whole height, and everything else in a column at its right (over the picture on a tablet, since his notes of Fri 11 Dec, 16:38 and 18:24)', async () => {
  const err0 = errors.length;
  const R = (v) => Math.round(v);
  const lay = (pg) => pg.evaluate(() => {
    const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom, shown: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
    const q = (s) => box(document.querySelector(s));
    const s = window.orbiflow.state();
    const cards = [...document.querySelectorAll('#cards .card')], ranges = [...document.querySelectorAll('#cards .card input[type=range]')];
    const app = document.querySelector('main.app'), work = document.getElementById('work'), slot = document.getElementById('slot-main');
    return { vw: innerWidth, vh: innerHeight, dw: document.documentElement.scrollWidth, dh: document.documentElement.scrollHeight, y: scrollY,
      sig: s.sig, main: s.main, dec: s.dec, print: s.print, full: s.full, cuts: s.cuts.length, toy: s.toy,
      slot: q('#slot-main'), fps: q('.fps-row'), top: q('.app > .top'), row: q('#ctrl-bar .seg'), foot: q('.win-foot'), bar: q('.win-bar'), bench: q('#bench'), feats: q('#feats'), status: q('#status'), small: q('#slot-small'), cards: q('#cards'),
      card: cards.length ? box(cards[cards.length - 1]) : null, range: ranges.length ? box(ranges[ranges.length - 1]) : null, menu: q('#print-menu'), opt: box([...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).pop()), visc: q('#print-visc'), cut: q('#cut'), keyFull: q('#full-btn'), keys: q('#ctrl-bar .bar-keys'), pick: q('#print-pick'), scis: q('#dec'),
      c2: { ...q('#c2'), px: [document.getElementById('c2').width, document.getElementById('c2').height] }, c3: { ...q('#c3'), px: [document.getElementById('c3').width, document.getElementById('c3').height] }, app: app ? getComputedStyle(app).display : null, wide: !!slot && !s.full && getComputedStyle(slot).position === 'fixed', side: app ? box(app).x : 0, work: work ? getComputedStyle(work).display : null, frame: slot ? getComputedStyle(slot).borderTopWidth + ' ' + getComputedStyle(slot).position : null };
  });
  // (in the column: at the picture's right, or on a tablet over its right side, inside the screen's width. In sight: inside the screen's height)
  const inCol = (L, b) => !!b && b.shown && b.x >= (L.wide ? L.side : L.slot.r) + 4 && b.r <= L.vw - 4;
  const inSight = (L, b) => !!b && b.shown && b.y >= -0.5 && b.b <= L.vh + 0.5;
  // (the Viscosity line, the list's last since Mon 7 Dec 2026 where the print is the Jets: in sight with the prints)
  const viscIn = (L) => !L.visc || !L.visc.shown || inSight(L, L.visc);
  const same = (p, q) => Math.abs(p.x - q.x) < 0.6 && Math.abs(p.y - q.y) < 0.6 && Math.abs(p.w - q.w) < 0.6 && Math.abs(p.h - q.h) < 0.6;
  // (the picture's own canvas fills the picture's frame, which is a hairline, or none where the picture is the window;
  // and the pixels it holds have the shape of its box: it was drawn for this size, not stretched from another)
  const fills = (L, c) => !!c && c.shown && Math.abs(c.w - (L.slot.w - 2 * parseFloat(L.frame))) <= 1.5 && Math.abs(c.h - (L.slot.h - 2 * parseFloat(L.frame))) <= 1.5 && c.px[1] > 0 && Math.abs(c.px[0] / c.px[1] - c.w / c.h) < 0.03;
  const isWindow = (L) => L.wide && Math.abs(L.slot.x) <= 1 && Math.abs(L.slot.y) <= 1 && Math.abs(L.slot.r - L.vw) <= 1 && Math.abs(L.slot.b - L.vh) <= 1;
  // (the picture from the top of the screen to its foot, at the left)
  const tall = (L) => L.slot.x <= 16 && L.slot.y <= 10 && L.vh - L.slot.b <= 10;
  const toSurface = async (pg) => { await pg.tap('#tab-surface'); await pg.waitForFunction(() => window.orbiflow.state().main === 'surface', null, { timeout: 8000 }).catch(() => null); await rest(pg); };
  const toPattern = async (pg) => { await pg.tap('#tab-pattern'); await pg.waitForFunction(() => window.orbiflow.state().main === 'pattern', null, { timeout: 8000 }).catch(() => null); await rest(pg); };
  const scissorsOn = async (pg) => { await pg.tap('#dec'); await pg.waitForFunction(() => window.orbiflow.state().dec === true, null, { timeout: 8000 }).catch(() => null); await rest(pg); await waitFrames(pg, 3); };
  const listUp = async (pg) => { await openPrints(pg, true); await pg.waitForFunction(() => !document.getElementById('print-menu').hidden, null, { timeout: 8000 }).catch(() => null); await waitFrames(pg, 2); };
  const choose = async (pg, k) => { await pg.tap(`#print-menu .print-opt[data-print="${k}"]`); await pg.waitForFunction((k) => window.orbiflow.state().print === k, k, { timeout: 8000 }).catch(() => null); await rest(pg); };
  const tab = { viewport: { width: 1194, height: 760 }, hasTouch: true, colorScheme: 'dark' };
  const phone = (w, h) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });

  // -- a tablet on its side, his surface: as it opens, and his case (the Surface in front, the scissors on)
  const { ctx, page: P } = await open(tab, 'k=222f&print=jets', true, true);
  await rest(P);
  const a = await lay(P);
  const col = [a.fps, a.top, a.row, a.foot];
  ok(isWindow(a) && fills(a, a.c2) && col.every((b) => inCol(a, b) && inSight(a, b)) && col.every((b, i) => !i || b.y >= col[i - 1].b - 0.5) && inCol(a, a.keyFull) && a.dh <= a.vh + 0.5 && a.dw <= a.vw + 0.5,
    'on a tablet on its side (1194 × 760, touch) 222f opens with the picture over the whole screen, and the line of the rate, the title, the field\'s row and the bar in one column over its right side, in that order; the page is as tall as the screen and as wide',
    `(the picture ${R(a.slot.w)} × ${R(a.slot.h)} px at ${R(a.slot.x)}, ${R(a.slot.y)}; the column from ${R(a.fps.x)} to ${R(a.fps.r)} px; the page ${a.dw} × ${a.dh})`);

  // (in Spacesheep's viewer a band lies over the foot of the framed page: the picture ends above it)
  await P.evaluate(() => document.documentElement.style.setProperty('--host-foot', '48px')); await waitFrames(P, 4);
  const hf = await lay(P);
  await P.evaluate(() => document.documentElement.style.removeProperty('--host-foot')); await waitFrames(P, 4);
  const hf2 = await lay(P);
  ok(Math.abs(hf.vh - 48 - hf.slot.b) <= 1 && hf.slot.y <= 1 && hf.dh <= hf.vh + 0.5 && same(hf2.slot, a.slot),
    'under a band of 48 px over the foot of the page (Spacesheep\'s viewer has one) the picture ends where the band begins, the page still as tall as the screen; without the band it is as it was',
    `(the picture to ${R(hf.slot.b)} of ${hf.vh} px under the band, the page ${hf.dh} px tall; to ${R(hf2.slot.b)} without)`);

  await toSurface(P); await scissorsOn(P);
  const b = await lay(P);
  const parts = [b.feats, b.status, b.small, b.card, b.range];
  ok(b.main === 'surface' && b.dec && parts.every((x) => inCol(b, x) && inSight(b, x)) && b.cut && b.cut.shown && inSight(b, b.cut) && b.cut.r <= b.slot.r && b.dh <= b.vh + 0.5 && b.y === 0 && tall(b) && Math.abs(b.slot.r - b.side) <= 1 && b.slot.w >= 0.62 * b.vw && fills(b, b.c3) && b.c2.shown && b.c2.x >= b.slot.r,
    'his case, 222f with the Surface in front and the scissors on: the picture ends where the column begins, and the features, what the page says, the other picture, and the card with its Length are all in the column and all in sight, with Cut on the picture; nothing stands under the picture, and nothing is to be scrolled to',
    `(the features at ${R(b.feats.y)} px, the page's line to ${R(b.status.b)}, the other picture ${R(b.small.w)} × ${R(b.small.h)} to ${R(b.small.b)}, the card to ${R(b.card.b)} of ${b.vh}; the page ${b.dh} px tall)`);

  // -- the same screen under a mouse has the same layout (it kept the picture over the bar until his notes of Fri 11 Dec)
  {
    const { ctx: cm, page: M } = await open({ viewport: { width: 1194, height: 760 }, colorScheme: 'dark' }, 'k=222f&print=jets', true, true);
    await rest(M);
    const m = await lay(M);
    ok(isWindow(m) && fills(m, m.c2) && [m.fps, m.top, m.row, m.foot].every((b) => inCol(m, b) && inSight(m, b)) && m.dh <= m.vh + 0.5 && m.dw <= m.vw + 0.5,
      'the same screen under a mouse has the same: the picture over all of it, the title, the field\'s row and the bar over its right side',
      `(the picture ${R(m.slot.w)} × ${R(m.slot.h)} px at ${R(m.slot.x)}, ${R(m.slot.y)}; the bar at ${R(m.foot.x)}, ${R(m.foot.y)})`);
    await cm.close();
  }

  // -- the list of prints on the tablet: downwards from the bar
  await toPattern(P);
  await listUp(P);
  const e = await lay(P);
  await choose(P, 'pebbles');
  const e2 = await lay(P);
  // (the scissors are on here, and the column is full of what is pressed; without them the list opens under the bar:
  // the section of the cards and the lists at his wide screens)
  ok(e.dec && e.menu.shown && Math.abs(e.menu.y - e.bar.y) < 1.5 && e.menu.r <= e.slot.r + 0.5 && e.menu.r >= e.slot.r - 16 && inSight(e, e.menu) && inSight(e, e.opt) && viscIn(e) && e2.print === 'pebbles' && !e2.menu.shown,
    'on the tablet with the scissors on the list of prints stands beside the column, over the picture\'s right edge, from the bar down and inside the screen, all its prints in sight; a tap on Pebbles chooses them and the list closes',
    `(the list at ${R(e.menu.x)}, ${R(e.menu.y)}, ${R(e.menu.w)} × ${R(e.menu.h)} px; the bar from ${R(e.bar.y)} to ${R(e.bar.b)}; its last print to ${e.opt ? R(e.opt.b) : '?'}${e.visc && e.visc.shown ? ', the Viscosity line to ' + R(e.visc.b) : ''})`);

  // -- the whole screen, and back
  const f0 = await lay(P);
  await P.tap('#full-btn'); await P.waitForFunction(() => window.orbiflow.state().full === true, null, { timeout: 8000 }).catch(() => null); await rest(P); await waitFrames(P, 3);
  const f1 = await lay(P);
  await P.keyboard.press('Escape'); await P.waitForFunction(() => window.orbiflow.state().full === false, null, { timeout: 8000 }).catch(() => null); await rest(P); await waitFrames(P, 3);
  const f2 = await lay(P);
  ok(f1.full && Math.abs(f1.slot.x) < 0.6 && Math.abs(f1.slot.y) < 0.6 && Math.abs(f1.slot.w - f1.vw) < 0.6 && Math.abs(f1.slot.h - f1.vh) < 0.6 && f1.frame === '0px fixed' && f1.fps.x <= 20 && f1.fps.y <= 2 && !f2.full && Math.abs(f2.slot.r - f2.side) <= 1 && same(f2.slot, f0.slot) && same(f2.foot, f0.foot) && fills(f2, f2.c2),
    'the whole screen\'s key puts the keys away and leaves the picture alone on the screen, edge to edge and without a frame, the line of the rate at its top left; Esc brings the layout back as it was, the picture in its place at its size',
    `(over the whole screen ${R(f1.slot.w)} × ${R(f1.slot.h)} px at ${R(f1.slot.x)}, ${R(f1.slot.y)}; back: ${R(f2.slot.w)} × ${R(f2.slot.h)} px at ${R(f2.slot.x)}, ${R(f2.slot.y)})`);

  // -- turned upright, and on its side again
  await P.setViewportSize({ width: 760, height: 1194 }); await waitFrames(P, 4); await rest(P);
  const u = await lay(P);
  await P.setViewportSize({ width: 1194, height: 760 }); await waitFrames(P, 4); await rest(P);
  const v = await lay(P);
  const ink = await inked(P, 'c2');
  ok(u.app !== 'grid' && !u.wide && u.foot.y >= u.slot.b - 1 && u.slot.w >= 0.9 * u.vw && u.row.b <= u.slot.y + 0.5 && Math.abs(v.slot.r - v.side) <= 1 && same(v.slot, f0.slot) && fills(v, v.c2) && ink > 4,
    'turned upright (760 × 1194) the page is as it was there, the field\'s row over the picture and the bar under it; on its side again the picture is back over the whole height, as far as the column (the scissors are on), and drawn at its size',
    `(upright: the picture ${R(u.slot.w)} × ${R(u.slot.h)} px at ${R(u.slot.x)}, ${R(u.slot.y)}, the bar at ${R(u.foot.y)}; on its side: ${R(v.slot.w)} × ${R(v.slot.h)} px, ${ink} colours in it)`);

  // -- a window nearer to square than five to four (a tablet beside another app) keeps the upright layout
  await P.setViewportSize({ width: 800, height: 760 }); await waitFrames(P, 4); await rest(P);
  const sq = await lay(P);
  await P.setViewportSize({ width: 1194, height: 760 }); await waitFrames(P, 4); await rest(P);
  ok(sq.app !== 'grid' && !sq.wide && sq.foot.y >= sq.slot.b - 1 && sq.slot.w >= 0.9 * sq.vw,
    'a touch screen nearer to square than five to four (800 × 760: a tablet\'s window beside another app\'s) keeps the upright layout, where the picture is wider than the strip it would be',
    `(the picture ${R(sq.slot.w)} × ${R(sq.slot.h)} px, the bar under it at ${R(sq.foot.y)})`);
  await ctx.close();

  // -- three cuts: one card of three tabs, on the screen. (They were three cards, more than the screen is tall, and the
  // page was scrolled for them: his note of Fri 11 Dec 2026, 18:15: "I have to scroll to select the cuts. I want the tabbed interface like it's done on the phone".)
  {
    const { ctx: cg, page: G } = await open(tab, 'k=222222&print=jets', true, true);
    await rest(G);
    await toSurface(G); await scissorsOn(G);
    const grew = [];
    for (const [x, y] of [['f0', 'f1'], ['f2', 'f3'], ['f4', 'f5']]) {
      await G.tap(`.feat[data-key="${x}"]`); await G.tap(`.feat[data-key="${y}"]`);
      await G.waitForFunction(() => window.orbiflow.state().canCut, null, { timeout: 8000 }).catch(() => null);
      // (a finger on Cut, where it is: Cut pulses while it can be pressed, and a tap that waits for it to stand still
      // tries again with the page scrolled, which no finger does)
      const cb = await G.locator('#cut').boundingBox();
      await G.touchscreen.tap(cb.x + cb.width / 2, cb.y + cb.height / 2);
      await G.waitForFunction((n) => window.orbiflow.state().cuts.length === n, grew.length + 1, { timeout: 15000 }).catch(() => null);
      await rest(G); await waitFrames(G, 3);
      grew.push((await lay(G)).dh);
    }
    const g0 = await lay(G);
    await G.evaluate(() => window.scrollTo(0, 1e6)); await waitFrames(G, 4);
    const g1 = await lay(G);
    const gNot = [['three cuts', g0.cuts === 3], ['at the top', g0.y === 0], ['no taller than the screen', g0.dh <= g0.vh + 1], ['nothing to scroll', g1.y <= 1], ['the picture stays', same(g1.slot, g0.slot)], ['the cards in the column', inCol(g1, g1.cards)], ['the cards in sight', inSight(g1, g1.cards)], ['the open card\'s slider in sight', inSight(g1, g1.range)], ['the rate at the top', g1.fps.y >= -0.5 && g1.fps.y <= 16]].filter(([, c]) => !c).map(([n]) => n);
    ok(!gNot.length,
      'a sphere of six cone points cut three times has one card of three tabs: the page is no taller than the screen for them, with nothing to scroll, the picture stays where it is, and the open card with its sliders is in sight, the line of the rate at the top',
      `(the page ${grew.join(', then ')} px tall after the cuts, on a screen of ${g0.vh}; scrolled ${R(g1.y)} px, the picture at ${R(g1.slot.x)}, ${R(g1.slot.y)}, the cards to ${g1.cards ? R(g1.cards.b) : 'none'}${gNot.length ? '; not so: ' + gNot.join(', ') + `; the rate at ${R(g1.fps.y)}, the slider ${g1.range ? R(g1.range.y) + ' to ' + R(g1.range.b) : 'none'}` : ''})`);
    await cg.close();
  }

  // -- a phone on its side
  {
    const { ctx: cp, page: Q } = await open(phone(844, 390), 'k=222f&print=jets', true, true);
    await rest(Q);
    const p = await lay(Q);
    const colp = [p.fps, p.top, p.row, p.foot];
    ok(tall(p) && p.slot.w >= 0.55 * p.vw && fills(p, p.c2) && colp.every((x) => inCol(p, x) && inSight(p, x)) && p.row.h < 50 && inCol(p, p.keyFull) && p.dh <= p.vh + 0.5 && p.dw <= p.vw + 0.5,
      'a phone on its side (844 × 390) opens the same way: the picture over the whole height at the left, the rate, the title, the field\'s row in one line with its four keys, and the bar beside it; one screen, nothing to scroll',
      `(the picture ${R(p.slot.w)} × ${R(p.slot.h)} px; the column ${R(p.fps.w)} px wide; the page ${p.dw} × ${p.dh})`);
    await Q.setViewportSize({ width: 390, height: 844 }); await waitFrames(Q, 4); await rest(Q);
    const pu = await lay(Q);
    await Q.setViewportSize({ width: 844, height: 390 }); await waitFrames(Q, 4); await rest(Q);
    const pv = await lay(Q);
    const pink = await inked(Q, 'c2');
    ok(pu.app !== 'grid' && pu.foot.y >= pu.slot.b - 1 && pu.slot.w >= 0.9 * pu.vw && pv.app === 'grid' && same(pv.slot, p.slot) && fills(pv, pv.c2) && pink > 4,
      'the phone turned upright (390 × 844) has the page as it was there, the bar under the picture; turned on its side again, the picture is back over the whole height and drawn at its size',
      `(upright: the picture ${R(pu.slot.w)} × ${R(pu.slot.h)} px, the bar at ${R(pu.foot.y)}; on its side: ${R(pv.slot.w)} × ${R(pv.slot.h)} px, its canvas ${pv.c2.px.join(' × ')}, ${pink} colours in it)`);
    await listUp(Q);
    const pm = await lay(Q);
    await choose(Q, 'chain');
    const pc = await lay(Q);
    ok(pm.menu.shown && pm.menu.x >= pm.slot.x && pm.menu.r <= pm.foot.x && inSight(pm, pm.menu) && inSight(pm, pm.opt) && viscIn(pm) && pc.print === 'chain' && !pc.menu.shown,
      'there the list of prints stands beside the column, over the picture\'s right edge, from the top of the screen down, all its prints in sight; a tap on Voronoi chooses it and the list closes',
      `(the list at ${R(pm.menu.x)}, ${R(pm.menu.y)}, ${R(pm.menu.w)} × ${R(pm.menu.h)} px; the column begins at ${R(pm.foot.x)}; its last print to ${pm.opt ? R(pm.opt.b) : '?'}${pm.visc && pm.visc.shown ? ', the Viscosity line to ' + R(pm.visc.b) : ''})`);
    await toSurface(Q); await scissorsOn(Q);
    const ps = await lay(Q);
    await Q.evaluate(() => window.scrollTo(0, 1e6)); await waitFrames(Q, 4);
    const pe = await lay(Q);
    ok(ps.dec && [ps.feats, ps.status].every((x) => inCol(ps, x) && inSight(ps, x)) && inCol(ps, ps.card) && ps.dh - ps.vh < 80 && same(pe.slot, ps.slot) && inSight(pe, pe.card) && inSight(pe, pe.range),
      'with the scissors on, the phone has the features and what the page says in sight beside the picture, and the card a short scroll under them: scrolled to, the picture has not moved',
      `(the page ${ps.dh} px tall on a screen of ${ps.vh}; scrolled ${R(pe.y)} px, the card to ${R(pe.card.b)})`);
    await cp.close();
  }
  // (a phone that is 900 px wide on its side, as his is: one picture at a time there too, and what is the pattern's alone is put away with the pattern. The key of the prints was away as well until
  // Thu 24 Dec 2026: the scissors showed a bare figure)
  {
    const { ctx: cw, page: W } = await open(phone(932, 430), 'k=222f&print=jets', true, true);
    await rest(W);
    await toSurface(W); await scissorsOn(W);
    const w1 = await lay(W);
    await toPattern(W);
    const w2 = await lay(W);
    // (the shape wears its print while it is cut: the Pattern is painted for it, beside the screen)
    const away = (b) => !b.shown || b.r <= 0;
    ok(tall(w1) && w1.dec && fills(w1, w1.c3) && away(w1.small) && away(w1.c2) && !(w1.keys && w1.keys.shown) && w1.pick && w1.pick.shown && [w1.feats, w1.status, w1.card, w1.range].every((x) => inCol(w1, x) && inSight(w1, x)) && w1.dh <= w1.vh + 0.5
      && w2.main === 'pattern' && fills(w2, w2.c2) && !w2.c3.shown && w2.keys.shown && w2.pick.shown && w2.scis.shown,
      'a phone 932 px wide on its side has one picture at a time, as it has upright: with the scissors on and the Surface in front the pattern is not on the screen, nor are its keys (the list of prints is: the shape wears one while it is cut), and the features, the page\'s line and the card with its Length are all in sight; a tap on the Pattern\'s tab brings the pattern and its keys, the scissors still in the bar',
      `(the picture ${R(w1.slot.w)} × ${R(w1.slot.h)} px; the card to ${R(w1.card.b)} of ${w1.vh}; the page ${w1.dh} px tall)`);
    await cw.close();
  }

  // -- a larger tablet
  {
    const { ctx: ck, page: K } = await open({ viewport: { width: 1366, height: 954 }, hasTouch: true, colorScheme: 'dark' }, 'k=222f&print=jets', true, true);
    await rest(K);
    const k0 = await lay(K);
    await toSurface(K); await scissorsOn(K);
    const k1 = await lay(K);
    ok(isWindow(k0) && Math.abs(k0.vw - k0.side - 360) < 1 && [k1.feats, k1.status, k1.small, k1.card, k1.range].every((x) => inCol(k1, x) && inSight(k1, x)) && k1.dh <= k1.vh + 0.5 && tall(k1) && Math.abs(k1.slot.r - k1.side) <= 1,
      'on a larger tablet (1366 × 954) the same, the column at its widest, 360 px; with the Surface in front and the scissors on everything is in sight',
      `(the picture ${R(k0.slot.w)} × ${R(k0.slot.h)} px; the card to ${R(k1.card.b)} of ${k1.vh})`);
    await ck.close();
  }

  // -- the toy keeps its own layout
  {
    const { ctx: ct, page: T } = await open(phone(844, 390), 'k=3333&toy=1', true, true);
    await rest(T);
    const t = await lay(T);
    ok(t.toy && t.app === 'flex' && t.work === 'flex' && t.row.b <= t.slot.y + 0.5 && t.slot.h < t.vh - 100,
      'the toy on a phone on its side keeps the toy\'s layout: the field\'s row over its picture',
      `(the picture ${R(t.slot.w)} × ${R(t.slot.h)} px at ${R(t.slot.x)}, ${R(t.slot.y)})`);
    await ct.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0).join(' | '));
}, 9);
