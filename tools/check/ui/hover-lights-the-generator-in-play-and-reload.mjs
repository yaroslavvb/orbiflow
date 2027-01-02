import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His notes of Wed 16 Dec 2026: 11:05, "in the play dialog, hovering over, like, orbit 3 or orbit 2 should highlight
// which generator I'm going to orbit around"; 16:07, "the long-press on reload button should also … When I hover, it
// should also give a highlight the generator"; 16:10, "on my computer, when I hover, it displays fine … when I'm
// hovering using the pencil, it doesn't display"; and of Thu 17 Dec, 11:51: "hovering over the pencil hover in the pace
// dialog highlights the generators in the trajectory selection, but hovering with a mouse on my computer it does
// nothing. So it needs to be consistent."
// The two of them disagreed about which hand failed, because the fault was the print and not the hand: the overlay
// had no domain to draw in outside the fluid prints. So the class is: every print the menu lists, times every hand
// that can point without pressing (a mouse, a Pencil, the keyboard), times the two lists; and every choice of both
// lists on every kind of surface.
const lit = (P) => P.evaluate(() => {
  const { over } = window.orbiflow.tc(), c = document.getElementById('tc-over');
  let ink = false;
  if (c && !c.hidden && c.width && c.height) {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) { ink = true; break; }
  }
  return { on: !!over.on, type: over.type || '', order: over.mark ? over.mark.order : null, ink, at: [...(over.at || []), ...(over.to || [])].map(Math.round).join() };
});
const alike = (a, b) => a.type === b.type && a.at === b.at;
const point = async (P, cdp, hand, sel) => {
  const b = sel ? await P.locator(sel).boundingBox() : null, was = await lit(P);
  const x = b ? b.x + b.width / 2 : 6, y = b ? b.y + b.height / 2 : 6;
  if (hand === 'pen') await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', pointerType: 'pen', x, y, buttons: 0 });
  else await P.mouse.move(x, y);
  await waitFrames(P, 2);
  // (a row's generator is made and drawn in the first beat that has time for it, and in the seventh picture at the latest: src/tc-over.js, frame. A card that is busy, with the Jets running, may take all of these. Until then the one of the row before stands lit: so another one is waited
  // for, and none where the pointer has left. Two pictures after it the light was told, whatever it was, until Sat 2 Jan 2027, and on a busy machine that was the row's before. Where it goes out on the way from one row to the next, that is told)
  for (let i = 0; i < 12; i++) { const now = await lit(P); if (now.on ? sel && now.type && !alike(now, was) : !sel || was.on) return now; await waitFrames(P, 1); }
  const now = await lit(P);
  if (!sel || !was.on) return now;
  // (the light of the row before is there still. So either both light the same, as the two sides of a handle do in Reload's list, or this row lights nothing, his "it does nothing": pointed at from outside the list it says which. `kept`: the light is not the row's own)
  const off = await point(P, cdp, hand, null), own = off.on ? off : await point(P, cdp, hand, sel);
  return !off.on && alike(own, was) ? own : { ...now, kept: true };
};
const turnOf = (r, order) => r.on && r.ink && r.type === 'turn' && r.order === order;
const told = (g) => (g.kept ? ' keeps the light of the row before' : g.on ? ' lit' : ' dark');
// (Spin turns the picture about its middle: it follows no motion of the surface, and lights none. Left and Right of a strip and the two turns of a rosette light the slide and the turn that they go by, which on
// ∗∞∞, 22∞, 2∗∞, ∗22∞ and ∗5• no generator is by itself: until Wed 30 Dec 2026 they were dark there. test/play-way-dial.test.js has every strip and rosette)
const VIEW_MOVE = /^spin$/;

section('his notes of Wed 16 and Thu 17 Dec 2026: a mouse, a Pencil or the keyboard over a choice of Play\'s list or Reload\'s lights its generator, in every print', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);

  // 1. Every print the menu lists for ∗642, his surface: three hands, two lists.
  const first = await openBare(desk, 'k=*642&print=jets');
  const listed = await first.page.evaluate(() => window.orbiflow.state().listed);
  await first.ctx.close();
  ok(Array.isArray(listed) && listed.length >= 6 && listed.includes('jets') && listed.includes('clocks') && listed.includes('weave'), 'the menu lists the prints to sweep', JSON.stringify(listed));
  const noPlay = [];
  for (const print of listed || []) {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=' + print);
    await rest(P).catch(() => {});
    const cdp = await ctx.newCDPSession(P);
    const got = {};
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const play = await P.evaluate(() => { const s = window.orbiflow.path.state(); return s.open && document.querySelectorAll('#path-ways .path-way').length > 0; });
    if (play) {
      got.mouse = await point(P, cdp, 'mouse', '#path-ways [data-way="orbit.6"]');
      got.mouseOff = await point(P, cdp, 'mouse', null);
      got.pen = await point(P, cdp, 'pen', '#path-ways [data-way="mirror.0"]');
      got.penTurn = await point(P, cdp, 'pen', '#path-ways [data-way="orbit.2"]');
      got.penOff = await point(P, cdp, 'pen', null);
      await P.focus('#path-ways [data-way="orbit.4"]');
      await waitFrames(P, 2);
      got.key = await lit(P);
      await P.evaluate(() => window.orbiflow.path.close());
      await waitFrames(P, 2);
      got.closed = await lit(P);
      ok(turnOf(got.mouse, 6) && !got.mouseOff.on && !got.mouseOff.ink && got.pen.on && got.pen.ink && got.pen.type === 'mirror' && turnOf(got.penTurn, 2)
        && !got.penOff.on && turnOf(got.key, 4) && !got.closed.on && !got.closed.ink,
        print + ': in Play\'s list a mouse lights the turn about ∗6, a Pencil the mirror ∗6–∗4 then the turn about ∗2, the keyboard the turn about ∗4, and leaving or closing puts each out',
        JSON.stringify(got));
    } else noPlay.push(print);
    const r = {};
    await P.evaluate(() => window.orbiflow.centre.open());
    await waitFrames(P, 3);
    r.open = await P.evaluate(() => window.orbiflow.centre.state());
    r.atOpen = await lit(P);
    r.mouse = await point(P, cdp, 'mouse', '#centre-pop [data-centre-id]:nth-child(1)');
    r.mouseOff = await point(P, cdp, 'mouse', null);
    r.pen = await point(P, cdp, 'pen', '#centre-pop [data-centre-id]:nth-child(2)');
    r.hovered = await P.evaluate(() => window.orbiflow.centre.state().hovered);
    r.penOff = await point(P, cdp, 'pen', null);
    await P.keyboard.press('ArrowDown');
    await waitFrames(P, 2);
    r.key = await lit(P);
    await P.keyboard.press('Escape');
    await waitFrames(P, 2);
    r.closed = await lit(P);
    r.after = await P.evaluate(() => window.orbiflow.centre.state().open);
    ok(r.open.open && r.open.items.length === 3 && !r.atOpen.on && turnOf(r.mouse, 6) && !r.mouseOff.on && !r.mouseOff.ink && turnOf(r.pen, 4) && r.hovered === r.open.items[1].id
      && !r.penOff.on && r.key.on && r.key.ink && r.key.type === 'turn' && !r.closed.on && !r.closed.ink && r.after === false,
      print + ': in Reload\'s list a mouse lights the turn about ∗6, a Pencil the one about ∗4, the keyboard the next place\'s, nothing is lit as the list opens, and leaving or Escape puts each out',
      JSON.stringify(r));
    await ctx.close();
  }
  ok(noPlay.length === 0, 'Play\'s list opens in every print the menu lists', noPlay.join(' '));

  // 2. Every choice of both lists, on each kind of surface, in the Jets, under a mouse.
  const sweep = ['*642', '2222', '23*', '532', '*532', 'o22', '23i', '22x', '*33i', '222f', 'oo', '4*2', '**', '3x', '*22i', '*2223', '*ii', '2*i', '*5.', '5.'];
  let tried = 0;
  for (const sig of sweep) {
    const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=jets');
    await rest(P).catch(() => {});
    const cdp = await ctx.newCDPSession(P);
    const dark = [], table = [];
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const ways = await P.evaluate(() => [...document.querySelectorAll('#path-ways .path-way')].map((b) => ({ id: b.dataset.way, label: (b.textContent || '').trim() })));
    for (const w of ways) {
      const g = await point(P, cdp, 'mouse', '#path-ways [data-way="' + w.id + '"]');
      table.push(w.label + '=' + (g.on ? g.type : 'dark'));
      if (g.kept || (VIEW_MOVE.test(w.id) ? g.on : !(g.on && g.ink))) dark.push('Play ' + w.label + told(g));
      tried++;
    }
    await point(P, cdp, 'mouse', null);
    await P.evaluate(() => window.orbiflow.path.close());
    await P.evaluate(() => window.orbiflow.centre.open());
    await waitFrames(P, 3);
    const places = await P.evaluate(() => [...document.querySelectorAll('#centre-pop [data-centre-id]')].map((b) => ({ id: b.dataset.centreId, label: (b.textContent || '').trim() })));
    for (let i = 0; i < places.length; i++) {
      const g = await point(P, cdp, 'mouse', '#centre-pop [data-centre-id]:nth-child(' + (i + 1) + ')');
      table.push(places[i].label + '@=' + (g.on ? g.type : 'dark'));
      if (g.kept || !(g.on && g.ink)) dark.push('Reload ' + places[i].label + told(g));
      tried++;
    }
    const off = await point(P, cdp, 'mouse', null);
    ok(dark.length === 0 && !off.on && ways.length > 0, sig + ': every path of Play\'s list and every place of Reload\'s lights a generator under the mouse', dark.join('; ') + ' | ' + table.join(' '));
    await ctx.close();
  }
  ok(tried > 110, 'the sweep pointed at every choice of both lists', String(tried));

  // 3. The Pencil on the iPad, where a finger has no hover: a tap chooses, and leaves nothing lit.
  {
    const pad = contextOf(pickDevices('ipad-chrome')[0]);
    const { ctx, page: P } = await openBare(pad, 'k=*642&print=clocks&marks=0');
    await rest(P).catch(() => {});
    const cdp = await ctx.newCDPSession(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const a = await point(P, cdp, 'pen', '#path-ways [data-way="orbit.6"]');
    const aOff = await point(P, cdp, 'pen', null);
    await P.evaluate(() => window.orbiflow.path.close());
    await P.evaluate(() => window.orbiflow.centre.open());
    await waitFrames(P, 3);
    const b = await point(P, cdp, 'pen', '#centre-pop [data-centre-id]:nth-child(3)');
    const bOff = await point(P, cdp, 'pen', null);
    const v0 = await P.evaluate(() => window.orbiflow.state().address);
    await P.tap('#centre-pop [data-centre-id]:nth-child(3)');
    await rest(P).catch(() => {});
    const c = await lit(P);
    const after = await P.evaluate(() => ({ open: window.orbiflow.centre.state().open, address: window.orbiflow.state().address }));
    ok(turnOf(a, 6) && !aOff.on && turnOf(b, 2) && !bOff.on && !c.on && !c.ink && !after.open && after.address !== v0,
      'the iPad, Clocks: a Pencil held over ∗6 in Play\'s list and over ∗2 in Reload\'s lights each; a finger\'s tap on ∗2 centres on it and leaves nothing lit',
      JSON.stringify({ a, aOff, b, bOff, c, moved: after.address !== v0, open: after.open }));
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page during the hovers', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
