import { MENU_IDS } from '../helpers/print-menu.mjs';
import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, mainTab, rest } from '../harness.mjs';

section('his notes of Sat 12 Dec 2026, 21:31 ("it should show up, as another button ... and use a single icon"), Sun 13 Dec, 08:20 and 12:54, and Mon 14 Dec, 14:24 ("the green dot is unnecessary ... layers, views, colors, and then information"): the key of Time + Color stands in the bar before the ⓘ, under every print that takes an assignment and under no other, at each of his screens; nothing on it says that one is on; under the other prints the keys beside it keep their places; its card lies over none of the bar\'s keys where the window is wide, and the key shuts it again', async () => {
  const err0 = errors.length, { takesTc } = await import(path.join(here, '..', 'src', 'print-kinds.js'));
  const look = (pg) => pg.evaluate(() => {
    const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const up = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const top = (e) => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)); };
    const k = document.getElementById('print-tc'), pop = document.getElementById('tc-pop'), of = (id) => box(document.getElementById(id));
    const keys = [...document.querySelectorAll('.win-bar .btn-icon')].filter(up), all = [...document.querySelectorAll('.win-bar .tab, .win-bar .btn-icon')].filter(up), open = !pop.hidden, q = box(pop);
    return { print: window.orbiflow.state().print, there: up(k), hit: up(k) && top(k), key: box(k), pick: of('print-pick'), views: of('views-key'), info: of('info-btn'), order: keys.map((e) => e.id).join(' '), drawings: k.querySelectorAll('svg').length, words: k.textContent.trim(), name: k.getAttribute('aria-label') || '', title: k.title,
      mark: getComputedStyle(k, '::before').content, over: document.documentElement.scrollWidth - window.innerWidth, open, said: k.getAttribute('aria-expanded'), inside: q.l >= 0 && q.t >= 0 && q.r <= innerWidth + 0.5 && q.b <= innerHeight + 0.5, pop: q,
      covered: open ? all.filter((e) => { const a = box(e); return a.l < q.r && a.r > q.l && a.t < q.b && a.b > q.t; }).map((e) => e.id || 'tab') : [], wide: innerWidth > 700 };
  });
  const bad = [], cards = [], places = [], moved = [], marked = [];
  // (as large as the rest: 38 px wide, and 35 where the column of keys has less room for five of them, the laptop's window in Spacesheep's frame. Four stood there at 38 until his note of
  //  Thu 24 Dec 2026, 11:03, "I need a better location for the cut button, so I can always activate it", since which the scissors' place is kept in the Pattern too)
  const LEAST = 35;
  let stood = 0, gone = 0, opened = 0, lit = 0;
  const devices = pickDevices('all');
  // Commas and Ripples now open by link only. Retain the same coverage of both.
  const linked = ['drops', 'waves'];
  const withKey = devices.length * MENU_IDS.filter(takesTc).length;
  const withoutKey = devices.length * (MENU_IDS.length + linked.length) - withKey;
  for (const device of devices) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=*632&print=jets');
    await rest(P);
    const first = await look(P);
    const prints = await P.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].map((b) => b.dataset.print));
    if (prints.join() !== MENU_IDS.join()) bad.push(device.id + ': unexpected menu ' + prints.join());
    for (const pr of [...prints, ...linked]) {
      await P.evaluate((k) => window.orbiflow.setPrint(k), pr); await waitFrames(P, 3);
      const g = await look(P), timed = pr !== 'scrolls';
      const well = takesTc(pr)
        ? g.there && g.hit && g.order === 'print-pick views-key print-tc info-btn' && g.drawings === 1 && g.words === '' && g.name === (timed ? 'Time + Color' : 'Color') && g.title === g.name && Math.abs(g.key.t - g.pick.t) < 0.6 && Math.abs(g.key.h - g.pick.h) < 0.6 && Math.abs(g.key.w - g.pick.w) < 0.6 && g.key.w >= LEAST - 0.5 && g.info.l - g.key.r >= -0.5 && g.info.l - g.key.r < 12
        : !g.there && g.order === 'print-pick views-key info-btn';
      if (!well || g.over > 0) bad.push(`${device.id} ${pr}: ${g.order}; ${g.there ? `there, reached ${g.hit}, ${g.drawings} drawings, "${g.words}", named "${g.name}", ${Math.round(g.key.w)} by ${Math.round(g.key.h)} px, ${(g.info.l - g.key.r).toFixed(1)} px from the ⓘ` : 'not there'}${g.over > 0 ? `, the page ${g.over} px too wide` : ''}`);
      const off = ['pick', 'views', 'info'].map((e) => Math.max(Math.abs(g[e].l - first[e].l), Math.abs(g[e].t - first[e].t), Math.abs(g[e].w - first[e].w)));
      if (Math.max(...off) > 0.5) moved.push(`${device.id} ${pr}: the list's key ${off[0].toFixed(1)} px, the views' ${off[1].toFixed(1)}, the ⓘ ${off[2].toFixed(1)}`);
      if (takesTc(pr)) stood++; else gone++;
      if (!takesTc(pr)) continue;
      // (its card, by the key: whole in the window, over no key of the bar where the window is wide; shut by the key, or by its cross where the sheet of a phone lies over the bar)
      await P.click('#print-tc'); await waitFrames(P, 4);
      const c = await look(P);
      await P.click(c.covered.includes('print-tc') ? '#tc-close' : '#print-tc'); await waitFrames(P, 4);
      const d = await look(P);
      opened++;
      if (!(c.open && c.said === 'true' && c.inside && (!c.wide || c.covered.length === 0) && !d.open && d.said === 'false')) cards.push(`${device.id} ${pr}: open ${c.open}, inside ${c.inside}, over ${c.covered.join(' ') || 'no key'} (${Math.round(c.pop.l)}, ${Math.round(c.pop.t)} to ${Math.round(c.pop.r)}, ${Math.round(c.pop.b)}); then open ${d.open}`);
      if (pr === 'jets') places.push(`${device.id} ${Math.round(c.pop.l)},${Math.round(c.pop.t)}`);
      // (with an assignment on: the same drawing to the pixel, no dot on it, and its name says what is on)
      const leave = async () => {
        await P.mouse.move(3, 3);
        await P.evaluate(async () => {
          if (document.activeElement) document.activeElement.blur();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          await Promise.all(document.getElementById('print-tc').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null)));
        });
        const alone = await P.addStyleTag({ content: '*:not(#print-tc):not(#print-tc *):not(:has(#print-tc)) { visibility: hidden !important; } :has(#print-tc) { background: none !important; backdrop-filter: none !important; }' });
        await waitFrames(P, 2);
        const b64 = (await P.locator('#print-tc').screenshot()).toString('base64');
        await alone.evaluate((e) => e.remove());
        return b64;
      };
      const bare = await leave();
      await P.evaluate((p) => { location.hash = `k=*632&marks=0&print=${p}&tc=c2.0.1.0`; }, pr);
      await P.waitForFunction((p) => window.orbiflow.state().print === p && window.orbiflow.tc().text === 'c2.0.1.0', pr, { timeout: 5000 }).catch(() => null);
      const dressed = await leave(), on = await look(P);
      if (on.name !== (timed ? 'Time + Color: 2 colors' : 'Color: 2 colors') || on.mark !== 'none' || dressed !== bare) marked.push(`${device.id} ${pr}: "${on.name}", a mark ${on.mark}, the key ${dressed === bare ? 'as it was' : 'looks different'}`); else lit++;
      await P.evaluate((p) => { location.hash = `k=*632&marks=0&print=${p}`; }, pr); await P.waitForFunction(() => window.orbiflow.tc().text === '', null, { timeout: 5000 }).catch(() => null); await waitFrames(P, 3);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && stood === withKey && gone === withoutKey, 'the bar is the list of prints, the views, Time + Color and the ⓘ, in that order: under the Jets, the Clocks, the Scrolls and Draw one drawing with no words, next to the ⓘ and as large as the rest, under the finger and inside the window; under the other prints there is none; on the laptop, the iPad and both phones, in their own windows and in Spacesheep\'s frame',
    bad.length ? bad.slice(0, 6).join('; ') : `(${stood} views with it, ${gone} without)`);
  ok(moved.length === 0, 'from print to print the list\'s key, the views\' and the ⓘ stay where they are, whether this one is there or not', moved.length ? moved.slice(0, 6).join('; ') : `(${stood + gone} views)`);
  ok(marked.length === 0 && lit === withKey, 'with two colors on the key looks as it did, to the pixel, with no dot on it, and its name says "Time + Color: 2 colors"', marked.length ? marked.slice(0, 6).join('; ') : `(${lit} views)`);
  ok(cards.length === 0 && opened === withKey, 'a press on it opens the card, whole in the window, and where the window is wide over none of the bar\'s keys; a second press shuts it (on a phone, where the sheet may lie over the bar, its cross)',
    cards.length ? cards.slice(0, 6).join('; ') : `(${opened} times; the card's corner under the Jets: ${places.join('; ')})`);
  // (the Surface has no such key, and the card goes with the pattern it is about)
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('pixel-10')[0]), 'k=*632&print=clocks');
    await rest(P);
    await P.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(P, 4);
    const a = await look(P);
    await mainTab(P, 'surface'); await rest(P);
    const b = await look(P);
    await mainTab(P, 'pattern'); await rest(P);
    const c = await look(P);
    ok(a.open && !b.open && !b.there && !c.open && c.there, 'with the Surface in front on a phone there is neither the key nor the card; back on the Pattern the key is there again', `(the card open ${a.open}, then ${b.open}; the key ${b.there}, then ${c.there})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
