import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, rest, waitFrames, openBare } from '../harness.mjs';
import { isUp as unfoldIsUp, load, shownAt, to } from '../helpers/opens.mjs';

// From Sun 20 Dec 2026, 19:08 (33925c10) to Tue 22 Dec the page stood still for good on 45 of the 106 names of three cone
// points of orders 2 to 9: his own pages hung on 777, 888 and 999, and 999 typed into the field crashed the tab (Hub
// #507). The page asks for a printed pillow as a surface opens, whatever is in front, and the search for the pillow's
// tile did not end. test/hyp-pillow-names.test.js has all the names and the tiles; this is the page itself. The same
// pillow stood under Unfold's name for 237, and the commas of its sheet, which were fitted to Unfold's own cell, ran
// into one another: seven commas stand round a point of order seven, and there were none.
section('opening 777, 999 and the other names of cone points (Hub #507): each is up in a moment, by its address and typed a sign at a time, and Unfold of 237 has its commas whole', async () => {
  const err0 = errors.length;
  const isUp = (P, orders) => P.waitForFunction((o) => { const s = window.orbiflow && window.orbiflow.state && window.orbiflow.state(); return !!s && s.address.split('&')[0] === 'k=' + o && !s.moving; }, orders, { timeout: 30000 }).then(() => true, () => false);

  // 1. by the address, each in the tab the last one left; the Surface in front of the last
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=237&print=jets');
    const up = [], stuck = [];
    for (const name of ['777', '999', '888', '299', '589', '2.3.30', '10.10.10', '2.2.2.20', '99.99.99']) {
      await P.evaluate((h) => { location.hash = h; }, `k=${name}&print=jets${name === '99.99.99' ? '&tab=surface' : ''}`);
      if (await isUp(P, name)) up.push(name); else { stuck.push(name); break; }          // (a tab that hangs answers nothing more)
    }
    ok(!stuck.length && up.length === 9, 'nine names whose cells are large, one after another in one tab: each is up', stuck.length ? `(${stuck[0]} gave no answer in 30 s, after ${up.join(' ') || 'none'})` : `(${up.join(' ')})`);
    await ctx.close();
  }

  // 2. typed, one sign at a time: 9 and 99 are spheres, and 999 is the triangle of the hyperbolic plane
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=237&print=jets');
    await P.click('#custom-in', { clickCount: 3 });
    const said = [];
    for (const [text, key] of [['9', '9'], ['99', '9'], ['999', '9']]) {
      await P.keyboard.press(key);
      if (!(await isUp(P, text))) { said.push(`${text}: no answer in 30 s`); break; }
      said.push(text);
    }
    ok(said.join(' ') === '9 99 999', 'typing 9, 99, 999 opens each of the three', `(${said.join(' ')})`);
    // (and a name that the page cannot open is refused in its own words: 3∗|∗ was answered "Cannot read properties of undefined")
    await P.fill('#custom-in', '3*|*'); await waitFrames(P, 2);
    const why = await P.evaluate(() => ({ text: document.getElementById('custom-pop').textContent, shown: !document.getElementById('custom-pop').hidden, k: window.orbiflow.state().address.split('&')[0] }));
    ok(why.shown && /half-funnels/.test(why.text) && why.k === 'k=999', '3∗|∗ is refused in words, and 999 stays', `("${why.text}")`);
    await ctx.close();
  }

  // 3. the sheet of 237: on a ring round the point of order seven stand seven commas. (Until Thu 24 Dec 2026 Unfold had a sheet of paper with commas of its own, and the ring was a quarter of the plane's unit
  // out. The page's own figure opens now, and wears the commas of the Pattern: the ring goes through the heads of those, a sixth of the unit out. It is asked at the pattern, where the edges of the
  // copies lie over it and tell where the point is, and a hair before, on the stage's own sheet)
  {
    const { apply, boost, toDisc } = await import(path.join(here, '..', 'src', 'vendor/folding/hyperbolic/h2.js')), R = 0.17;
    // (in a narrow window: on one with the page's column beside the picture the commas, which a pane of their own draws, stand in the window's middle and the disc's lines in the middle of the room that is
    // left, in the Pattern as well, and before 24 December too. The sheet of paper had its own commas and hid that)
    const { ctx, page: P } = await openBare({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2, colorScheme: 'light' }, 'k=237&print=jets&theme=light');
    await load(P, 'k=237&print=commas&tab=surface&theme=light&unf=1');
    const there = await unfoldIsUp(P, 60000), rows = [];
    for (const [j, where] of [[1, 'at the pattern'], [0.9999, 'a hair before it']]) {
      await to(P, j, 4); await rest(P);
      // (the third of its points has order seven: of all its copies the one that is nearest the middle)
      const at7 = await P.evaluate(() => window.orbiflow.scene().cones.filter((q) => q.f === 2).sort((a, b) => a.p[2] - b.p[2])[0].p), B = boost(at7);
      const ring = Array.from({ length: 720 }, (_, i) => { const a = (i * Math.PI) / 360; return toDisc(apply(B, [Math.sinh(R) * Math.cos(a), Math.sinh(R) * Math.sin(a), Math.cosh(R)])); });
      const light = (await shownAt(P, ring)).seen.map((d) => (d ? 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2] : null)), seen = light.filter((l) => l !== null).sort((a, b) => a - b);
      // (the ground is the lighter of the print's two tones; a thin edge between two copies crosses the ring as well)
      const ground = seen[Math.floor(0.95 * seen.length)], dark = light.map((l) => l !== null && l < ground - 12);
      let runs = 0, len = 0;
      const from = dark.indexOf(false), lap = dark.slice(from).concat(dark.slice(0, from));
      for (const d of [...lap, false]) { if (d) { len++; continue; } if (len > 20) runs++; len = 0; }
      rows.push({ where, seen: seen.length, runs, share: dark.filter(Boolean).length / 720 });
    }
    ok(there && rows.every((r) => r.seen === 720 && r.runs === 7), 'round the point of order seven on the sheet of 237 stand seven commas, apart from one another', `(${rows.map((r) => `${r.where} ${r.runs}, over ${(100 * r.share).toFixed(0)} % of the ring, of which ${r.seen} of 720 places are seen`).join('; ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 2).join(' | '));
}, 14);
