import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, baseFor, openBare } from '../harness.mjs';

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
    await P.click('#custom-in');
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

  // 3. the sheet of 237: on a ring round the point of order seven, a quarter of the plane's unit out, stand seven commas
  {
    const src = (f) => import(path.join(here, '..', 'src', f));
    const { buildUnfoldHyp } = await src('unfold-hyp.js'), { apply, boost, toDisc } = await src('vendor/folding/hyperbolic/h2.js');
    const { O } = buildUnfoldHyp('h:2.3.7').hyp, B = boost(O.K.verts[O.features.findIndex((f) => f.order === 7)]);
    const ring = Array.from({ length: 720 }, (_, i) => { const a = (i * Math.PI) / 360; return toDisc(apply(B, [Math.sinh(0.25) * Math.cos(a), Math.sinh(0.25) * Math.sin(a), Math.cosh(0.25)])); });
    const { ctx, page: P } = await openBare({ ...contextOf(pickDevices('laptop')[0]), colorScheme: 'light' }, 'k=237&print=jets&theme=light');
    await P.goto(baseFor() + '#k=237&print=commas&tab=surface&theme=light&unf=1&sv=figure'); await P.reload();
    const there = await P.waitForFunction(() => { const u = window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state(); return !!u && u.open && u.drawn && u.stop === 'pattern'; }, null, { timeout: 60000 }).then(() => true, () => false);
    await waitFrames(P, 3);
    const at = await P.evaluate((ring) => ring.map((q) => window.orbiflow.unfold.probe([q[0], q[1], 0]).screen), ring);
    const shot = await P.locator('#unfc').screenshot();
    const seen = await P.evaluate(async ([b64, at]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const k = img.width / document.getElementById('unfc').getBoundingClientRect().width;
      return at.map((p) => { const d = g.getImageData(Math.round(p[0] * k), Math.round(p[1] * k), 1, 1).data; return 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]; });
    }, [shot.toString('base64'), at]);
    // (the paper is the lighter of the print's two tones; a thin edge between two copies crosses the ring as well)
    const paper = seen.slice().sort((a, b) => a - b)[700], dark = seen.map((l) => l < paper - 12);
    let runs = 0, len = 0;
    const from = dark.indexOf(false), lap = dark.slice(from).concat(dark.slice(0, from));
    for (const d of [...lap, false]) { if (d) { len++; continue; } if (len > 20) runs++; len = 0; }
    ok(there && runs === 7, 'round the point of order seven on the sheet of 237 stand seven commas, apart from one another', `(${runs}, over ${(100 * dark.filter(Boolean).length / 720).toFixed(0)} % of the ring)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'nothing in the console', errors.slice(err0, err0 + 2).join(' | '));
}, 14);
