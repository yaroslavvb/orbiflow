import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his notes of Sat 12 Dec 2026, 21:50 ("I also want to highlight all the copies of the generators") and 21:55 ("I just selected star three dot ... there\'s no mirrors being highlighted ... rosettes also need the generator highlighting implemented"): a generator under the pointer is lit with every copy of it in the picture, on every kind of surface', async () => {
  const err0 = errors.length;
  const desk = { ...contextOf(pickDevices('laptop')[0]), deviceScaleFactor: 1 };
  const { EUCLID_FRIEZES, EUCLID_WALLPAPERS } = await import(path.join(here, '..', 'src', 'euclid-rosette.js'));
  /** Each row of the card with the pointer on it: what is drawn. */
  const rows = async (hash) => {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P);
    await P.waitForFunction(() => !window.orbiflow.tc().info.wait, null, { timeout: 15000 }).catch(() => null);
    await P.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(P, 8);
    const out = [], n = await P.locator('#tc-pop .tc-gen').count();
    for (let i = 0; i < n; i++) {
      await P.hover(`#tc-pop .tc-gen[data-gen="${i}"] .tc-what`); await waitFrames(P, 5);
      out.push(await P.evaluate((i) => {
        const t = window.orbiflow.tc(), o = t.over, c = document.getElementById('tc-over'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let ink = 0;
        for (let j = 3; j < d.length; j += 4) if (d[j] > 40) ink++;
        const k = o.copies || {};
        return { what: t.card.gens[i].what, on: o.on, ink, copies: (k.lines || 0) + (k.marks || 0) + (k.ways || 0) + (k.horos || 0), lines: k.lines || 0, marks: k.marks || 0 };
      }, i));
    }
    await ctx.close();
    return out;
  };
  const said = (r) => r.map((x) => `${x.what} ${x.copies}`).join(', ');

  // ---- his two views
  const his = await rows('k=332&chart=lambert&print=clocks&marks=0&tc=t3.1.2&v=-0.1875718_0.0362422_-0.0813594_0.9782045&paused=1');
  ok(his.length === 2 && his.every((r) => r.on && r.what === '3-fold rotation' && r.marks === 3), 'on his 332, a third of a turn is lit with its three others: the four corners of the tetrahedron that the one generator turns about, and the four faces of the other', `(${said(his)})`);
  const star = await rows('k=*3.&print=clocks&marks=0');
  ok(star.length === 2 && star.every((r) => r.on && r.what === 'mirror' && r.lines === 2 && r.ink > 800), 'on ∗3• with the marks hidden, the mirror under the pointer is lit, and the two others with it', `(${said(star)}; ${star.map((r) => r.ink).join(' and ')} px of ink)`);

  // ---- how many there are is known for the mirror walls of a rosette and of the sphere (shown whole on Lambert/Peirce):
  // (∗n•: n mirror rays from the centre; ∗332: 12 triangle edges of each kind; ∗432: 24; ∗532: 60; ∗223: 6; ∗224: 8)
  const known = [
    ['*2.', 'plane', [1, 1]], ['*4.', 'plane', [3, 3]], ['*5.', 'plane', [4, 4]], ['*6.', 'plane', [5, 5]],
    ['*332', 'lambert', [11, 11, 11]], ['*432', 'peirce', [23, 23, 23]], ['*532', 'peirce', [59, 59, 59]],
    ['*223', 'lambert', [5, 5, 5]], ['*224', 'peirce', [7, 7, 7]],
  ];
  const wrong = [], told = [];
  for (const [sig, chart, want] of known) {
    const r = await rows(`k=${sig}&chart=${chart}&print=clocks&marks=0`), got = r.map((x) => x.lines).sort((a, b) => a - b);
    told.push(`${sig}: ${got.join(' ')}`);
    if (!(r.every((x) => x.on && x.ink > 300) && got.join() === want.join())) wrong.push(`${sig}: ${got.join(' ')} other mirrors, not ${want.join(' ')}`);
  }
  ok(wrong.length === 0, 'the mirrors lit with one mirror are as many as the group has of its kind: on ∗2•, ∗4•, ∗5•, ∗6•, ∗332, ∗432, ∗532, ∗223 and ∗224', wrong.length ? wrong.join('; ') : `(${told.join('; ')})`);

  // ---- every frieze and every wallpaper group, and some of the hyperbolic plane: every generator is lit, with copies of
  // it wherever the picture has any (the glide of ∞× is a single infinite line of its kind; and so is the mirror of ∞∗, which was lit a step of the strip at a time until Wed 30 Dec 2026: src/tc-mirror.js)
  const dark = [], alone = [], seen = [];
  for (const sig of EUCLID_FRIEZES.concat(EUCLID_WALLPAPERS, ['2222'], ['3333', '2223', '*237', '*23i', '3*4', 'oo'])) {
    const r = await rows(`k=${sig}&print=${sig.length % 2 ? 'clocks' : 'scrolls'}&marks=0`);
    seen.push(sig);
    if (!(r.length >= 1 && r.every((x) => x.on && x.ink > 60))) dark.push(`${sig}: ${said(r)}`);
    const single = { ix: 1, 'i*': 1 }[sig] || 0, lone = r.filter((x) => x.copies === 0).length;
    if (lone !== single) alone.push(`${sig}: ${lone} with no copy, not ${single} (${said(r)})`);
  }
  ok(dark.length === 0 && seen.length === 30, 'every generator of the seven friezes, the seventeen groups of the plane and six of the hyperbolic plane is lit over the picture', dark.length ? dark.join('; ') : `(${seen.length} surfaces)`);
  ok(alone.length === 0, 'and has copies of itself lit with it, but for the glide of ∞× and the mirror of ∞∗, each the only one of its kind', alone.slice(0, 6).join('; '));

  // ---- n-1213-100503: distinct mirror generators on kaleidoscopes across H, E, and S highlight disjoint edge sets
  // (no shared/overlapping web of identical lines between B and C on *23∞ or its peers)
  const sweep = [
    ['*23i&p=k0-k1-k2&c=&print=scrolls&marks=0&v=0_1.0218837677_0.2238150211_-2.2964231167&eye=2.971_0.378_1_2.799&dec=1', 'H disc'],
    ['*23i&chart=uhp&print=scrolls&marks=0', 'H uhp'],
    ['*23i&chart=klein&print=scrolls&marks=0', 'H klein'],
    ['*238&print=scrolls&marks=0', 'H *238'],
    ['*246&print=scrolls&marks=0', 'H *246'],
    ['*333&print=scrolls&marks=0', 'E *333'],
    ['*333&chart=riemann&print=clocks&marks=0', 'E riemann'],
    ['*442&print=scrolls&marks=0', 'E *442'],
    ['*2222&print=scrolls&marks=0', 'E *2222'],
    ['*ii&print=scrolls&marks=0', 'E *ii'],
    ['*234&print=clocks&marks=0', 'S globe'],
    ['*234&chart=lambert&print=clocks&marks=0', 'S lambert'],
  ];
  const overlapErr = [];
  for (const [q, label] of sweep) {
    const { ctx, page: P } = await openBare(desk, `k=${q}`);
    await rest(P);
    await P.waitForFunction(() => !window.orbiflow.tc().info.wait, null, { timeout: 15000 }).catch(() => null);
    await P.evaluate(() => window.orbiflow.tcCard('color'));
    await waitFrames(P, 8);
    // (the mirrors stand first; under them the surface's two translations, which are steps and no lines)
    const n = await P.evaluate(() => window.orbiflow.tc().card.gens.filter((g) => g.what === 'mirror').length);
    const masks = [];
    for (let i = 0; i < n; i++) {
      await P.hover(`#tc-pop .tc-gen[data-gen="${i}"] .tc-what`);
      await waitFrames(P, 6);
      masks.push(await P.evaluate((isKlein) => {
        const c = document.getElementById('tc-over');
        const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
        const cx = w / 2, cy = h / 2, rLim = 0.47 * Math.min(w, h) * 0.85;
        const idx = [];
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = y * w + x;
            if (d[4 * p + 3] <= 40) continue;
            if (isKlein && Math.hypot(x - cx, y - cy) > rLim) continue;
            idx.push(p);
          }
        }
        return { idx, ov: window.orbiflow.tc().over };
      }, label === 'H klein'));
    }
    await ctx.close();
    for (let i = 0; i < masks.length; i++) {
      const a = new Set(masks[i].idx);
      if (a.size < 100 || !masks[i].ov.on || !(masks[i].ov.copies?.lines >= 1)) {
        overlapErr.push(`${label} gen${i}: too little ink (${a.size})`);
        continue;
      }
      for (let j = i + 1; j < masks.length; j++) {
        const b = new Set(masks[j].idx);
        let shared = 0;
        for (const p of a) if (b.has(p)) shared++;
        const fracA = shared / a.size, fracB = shared / b.size;
        if (fracA > 0.3 || fracB > 0.3) overlapErr.push(`${label} gen${i} vs gen${j}: ${(100 * Math.max(fracA, fracB)).toFixed(0)}% pixel overlap`);
      }
    }
  }
  ok(overlapErr.length === 0, 'across H, E, and S kaleidoscopes (*23∞, *238, *246, *333, *442, *2222, *234, *∞∞), distinct mirror generators highlight disjoint edge sets without sharing lines', overlapErr.length ? overlapErr.join('; ') : `(${sweep.length} views)`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
