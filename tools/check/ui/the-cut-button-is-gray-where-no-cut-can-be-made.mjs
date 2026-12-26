import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, settled, open, rest } from '../harness.mjs';

// (This section runs by itself, once the pool is done, as the peak latency's does. Its two sweeps ask that no band
// of the weave is searched for late, and the page puts a search off while a slider moves if its last walk took over
// 8 ms (`SEARCH_CHEAP` in page-weave.js). With ten browsers at once on the mini a walk does take longer: "the weave under
// a Twist" failed in one whole run of two on main, Fri 4 Dec 2026, and in two of three with one section more in the
// pool; alone the section passed every time. The README had it twice before: "hangs on timing".)
// ---- the prints that put one figure round every feature (his notes of Sat 5 Dec 2026, 22:23 and 23:50: "some other
// pattern to use instead of commas ... a uniform setting across by defaults, because right now the commas sometimes
// it's, there's blue commas and sometimes it's other commas. Make it in the style of, um, Kagome and Voronoi. But I
// want some interesting asymmetric pattern ... a couple of choices ... something that allows me to use chirality, and
// it should also respect the dark and light theme"; "I really need a good pattern to replace comma")
// ---- his note of Sun 6 Dec 2026, 00:07: "When no cuts are available, the cut button should be grayed out"
section('his note of Sun 6 Dec 2026, 00:07: the Cut button is gray where no cut can be made', async () => {
  const err0 = errors.length;
  // (the button as it is painted: a colour comes as rgb(...) or as color(srgb ...), here its three parts 0 to 255)
  const btn = (pg) => pg.evaluate(() => {
    const b = document.getElementById('cut'), cs = getComputedStyle(b), r = b.getBoundingClientRect();
    const parts = (c) => { const v = c.match(/[\d.]+/g).map(Number); return /^color\(/.test(c) ? v.slice(0, 3).map((x) => 255 * x) : v.slice(0, 3); };
    return { shown: cs.display !== 'none' && r.width > 30 && r.height > 20, disabled: b.disabled, none: b.dataset.none, bg: parts(cs.backgroundColor), ink: parts(cs.color), op: Number(cs.opacity), title: b.title, sub: document.getElementById('sub3').textContent };
  });
  const gray = (c) => Math.max(...c) - Math.min(...c) < 14;        // (no hue to speak of)
  const teal = (c) => c[1] - c[0] > 25 && c[2] - c[0] > 25;        // (the accent, pale or full)
  const txt = (c) => c.map((v) => Math.round(v)).join(',');
  const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const go = async (pg, sig, shown) => {
    await pg.evaluate((h) => { location.hash = h; }, `k=${sig}&print=chain&dec=1`);
    await pg.waitForFunction((shown) => window.orbiflow.state().sig === shown && !window.orbiflow.state().moving, shown, { timeout: 20000 }).catch(() => null);
    await rest(pg);
  };
  for (const scheme of ['dark', 'light']) {
    const { ctx, page: P } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: scheme }, `k=2345&print=chain&theme=${scheme}`, true, false);
    await rest(P);
    const when = scheme === 'dark' ? 'by night' : 'by day';
    // -- a surface that takes a cut: the button waits, in the pale accent; with two features chosen it is the accent
    const wait = await btn(P);
    await P.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); }); await waitFrames(P, 3);
    const ready = await btn(P);
    ok(wait.shown && wait.disabled && wait.none === '0' && teal(wait.bg) && !wait.title && !ready.disabled && ready.none === '0' && teal(ready.bg) && far(wait.bg, ready.bg) > 60,
      `${when}, 2345 (one cut to make): the button waits in the pale accent, not gray, and with two features chosen it is the accent itself`, `(waiting ${txt(wait.bg)}, ready ${txt(ready.bg)}; "${wait.sub}")`);
    // -- the cut made: every piece is a pair of pants, and the button is gray
    await P.evaluate(() => window.orbiflow.cut()); await settled(P); await rest(P);
    const done = await btn(P);
    ok(done.shown && done.disabled && done.none === '1' && gray(done.bg) && gray(done.ink) && done.op === 1 && far(done.bg, wait.bg) > 40 && /nothing is left to cut/i.test(done.title),
      `${when}, the cut made: nothing is left to cut, and the button is gray (solid: the picture does not show through), with a word of why`, `(${txt(done.bg)}, its word ${txt(done.ink)}; "${done.sub}"; title "${done.title}")`);
    // -- joined again: it waits again
    const id = await P.evaluate(() => window.orbiflow.state().cuts.slice(-1)[0].id);
    await P.evaluate((id) => window.orbiflow.join(id), id); await settled(P); await rest(P);
    const again = await btn(P);
    ok(again.disabled && again.none === '0' && teal(again.bg) && far(again.bg, wait.bg) < 6 && !again.title, `${when}, the cut joined again: the button waits as before`, `(${txt(again.bg)})`);
    // -- surfaces that take no cut at all
    const bad = [], seen = [];
    for (const [sig, shown] of [['237', '237'], ['o2', 'o2'], ['*2223', '*2223'], ['333', '333'], ['ii', '∞∞'], ['5.', '5•'], ['532', '532']]) {
      await go(P, sig, shown);
      const b = await btn(P);
      seen.push(`${sig} ${txt(b.bg)}`);
      if (!(b.shown && b.disabled && b.none === '1' && gray(b.bg) && gray(b.ink) && far(b.bg, done.bg) < 6)) bad.push(`${sig}: shown ${b.shown}, none ${b.none}, ${txt(b.bg)}`);
    }
    ok(bad.length === 0, `${when}, a surface that takes no cut (one pair of pants, a rigid polygon of mirrors, a flat one, a frieze, a rosette, a sphere): the button is gray from the start`, bad.length ? `(${bad.join('; ')})` : `(${seen.join('; ')})`);
    // -- and a surface that takes one, typed after them: it waits again (the mark follows the surface)
    await go(P, 'o33', 'o33');
    const o = await btn(P);
    await go(P, '2222', '2222');
    const flat = await btn(P);
    ok(o.none === '0' && teal(o.bg) && flat.none === '0' && teal(flat.bg), `${when}, o33 and the flat 2222 after them take a cut: the button waits, in the pale accent`, `(o33 ${txt(o.bg)}; 2222 ${txt(flat.bg)})`);
    await ctx.close();
  }
  // -- a phone
  {
    const { ctx, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' }, 'k=237&print=chain', true, false);
    await rest(P);
    const a = await btn(P);
    await go(P, '2345', '2345');
    const b = await btn(P);
    ok(a.none === '1' && gray(a.bg) && b.none === '0' && teal(b.bg) && (!a.shown || !b.shown || far(a.bg, b.bg) > 40), 'on a phone the same: gray on 237, the pale accent on 2345', `(237 ${txt(a.bg)}, shown ${a.shown}; 2345 ${txt(b.bg)}, shown ${b.shown})`);
    await ctx.close();
  }
  // -- and the key at the end of the features' row, which on a phone lies over the last of them until the row is slid (until Thu 24 Dec 2026 their names were read through its word while it waited)
  {
    const through = [], over = [];
    for (const device of pickDevices('pixel-10,pixel-9,pixel-10-frame')) for (const scheme of ['dark', 'light']) for (const sig of ['oooo', 'ooooooo']) {
      const { ctx, page: P } = await open(contextOf(device, { colorScheme: scheme }), `k=${sig}&print=chain&dec=1&theme=${scheme}`, true, false);
      await rest(P);
      const k = await P.evaluate(() => {
        const b = document.getElementById('cut2'), r = b.getBoundingClientRect(), cs = getComputedStyle(b), parts = cs.backgroundColor.match(/[\d.]+/g).map(Number);
        const under = [...document.querySelectorAll('#feats .feat')].filter((e) => { const q = e.getBoundingClientRect(); return q.right > r.left + 2 && q.left < r.right - 2 && q.bottom > r.top && q.top < r.bottom; });
        return { under: under.map((e) => e.textContent.trim()), waits: b.disabled && b.dataset.none !== '1', op: Number(cs.opacity) * (parts[3] ?? 1) };
      });
      const at = `${device.id} ${scheme} ${sig}`;
      if (k.under.length) over.push(`${at} ${k.under.join(' ')}`);
      if (!(k.waits && k.op === 1)) through.push(`${at}: ${k.waits ? 'waiting' : 'not waiting'}, ${k.op} of it painted, over ${k.under.join(' ') || 'nothing'}`);
      await ctx.close();
    }
    ok(through.length === 0 && over.length >= 6, 'on their phones the Cut key at the end of the features\' row is solid while it waits, by night and by day: no name shows through it', through.length ? through.slice(0, 5).join('; ') : `(it lies over: ${over.join('; ') || 'nothing'})`);
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 8);
