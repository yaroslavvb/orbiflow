import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, open, state, rest } from '../harness.mjs';
import { toFigure } from '../helpers/to-figure.mjs';

// ---- an open funnel on the shape: a bell in its own colour. (His note of Fri 11 Dec 2026, 22:59: "on the FF surface is
// kind of weird looking": a gray-lipped spool, the same at every Length, where fff's funnels were bells in their colours.
// So were f∗, f∗23 and the half funnels of ∗|∗|∗; and fff's own names stood on its bells, orange on orange.)
section('an open funnel is a bell in its own colour on every figure, with its name beside it while cutting, clear of it; ff is two of them, and its shape follows the Length', async () => {
  const err0 = errors.length, ipad = pickDevices('ipad-chrome')[0];
  const { featuresOf, makeModel, parseSignature } = await import(path.join(here, '..', 'src', 'model.js')), { precoded } = await import(path.join(here, 'jets-list.mjs'));
  // The class: every surface of the catalogue with a funnel or a half funnel, and one he can type for each way they are drawn
  const LIST = [...new Set([...precoded(), 'f*', 'fx', 'f*2', 'f*23', 'f*2i', 'f*2345', '*22|*', '*2|*|*', '*237|*', '*i|*|*', '*2i|*', '*|*|*|*', '22ff', 'of*', 'ofx', 'f2*3'])].filter((s) => { const g = parseSignature(s); return (g.funnels || 0) + (g.halfFunnels || 0) > 0; });
  const funnelsOf = (s) => featuresOf(makeModel(s)).filter((x) => x.kind === 'funnel' || x.kind === 'halfFunnel' || x.funnelToo).map((x) => ({ key: x.key, name: x.name, rgb: x.color.slice(1).match(/../g).map((h) => parseInt(h, 16)) }));
  // In the page: how much of the picture (css px) is in each funnel's colour, told by the shares of red, green and blue; the
  // box of the figure; and each name, with the part of the ground under it that is in its own colour.
  // (Under the scissors a figure keeps its print since Thu 24 Dec 2026, and there a funnel is as the Pattern has it: its colour laid thin over the ground, which by day is a pale tint. That one is told by
  // the way it leans from gray. A gray lip leans no way)
  const read = (P, want) => P.evaluate((want) => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true });
    S.expose({ ...S.view });
    const box = c.getBoundingClientRect(), k = c.width / box.width, W = (o.width = c.width), H = (o.height = c.height);
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, W, H).data, share = (a, i) => { const s = a[i] + a[i + 1] + a[i + 2] || 1; return [a[i] / s, a[i + 1] / s, a[i + 2] / s]; };
    const like = (i, w) => { if (d[i + 3] < 200) return false; const s = share(d, i); return Math.abs(s[0] - w[0]) + Math.abs(s[1] - w[1]) + Math.abs(s[2] - w[2]) < 0.2; };
    const shares = want.map((f) => share(f.rgb, 0)), px = want.map(() => 0), fig = [W, H, 0, 0];
    const lean = (a, i) => { const m = (a[i] + a[i + 1] + a[i + 2]) / 3, v = [a[i] - m, a[i + 1] - m, a[i + 2] - m]; return [...v, Math.hypot(...v)]; }, leans = want.map((f) => lean(f.rgb, 0));
    const painted = !['', 'plane'].includes(window.orbiflow.state().surfacePrint), tint = (i, [x, y, z, l]) => { const v = lean(d, i); return v[3] > 9 && v[0] * x + v[1] * y + v[2] * z > 0.93 * v[3] * l; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 4 * (y * W + x); if (d[i + 3] < 200) continue; if (x < fig[0]) fig[0] = x; if (x > fig[2]) fig[2] = x; if (y < fig[1]) fig[1] = y; if (y > fig[3]) fig[3] = y; for (let j = 0; j < want.length; j++) if (like(i, shares[j]) || (painted && tint(i, leans[j]))) px[j]++; }
    const names = [...document.querySelectorAll('#labels3 .fig-label')].filter((el) => el.style.visibility !== 'hidden' && el.textContent.trim()).map((el) => {
      const q = el.getBoundingClientRect(), w = getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number), s = share(w, 0); let all = 0, on = 0;
      for (let y = Math.round((q.top - box.top) * k); y < (q.bottom - box.top) * k; y += 2) for (let x = Math.round((q.left - box.left) * k); x < (q.right - box.left) * k; x += 2) { if (x < 0 || y < 0 || x >= W || y >= H) continue; all++; if (like(4 * (y * W + x), s)) on++; }
      return { text: el.textContent.trim(), rgb: w, on: all ? on / all : 1, inside: q.left >= box.left - 1 && q.right <= box.right + 1 && q.top >= box.top - 1 && q.bottom <= box.bottom + 1 };
    });
    return { px: px.map((n) => n / k / k), fig: fig.map((v) => v / k), names };
  }, want);
  const judge = (sig, r, want, bad, tally) => {
    want.forEach((f, i) => {
      tally.n++;
      if (r.px[i] < 150) bad.push(`${sig}: ${r.px[i].toFixed(0)} px of ${f.name} (${f.key}) in its colour`);
      const own = r.names.filter((n) => n.text === f.name && n.rgb.every((v, e) => Math.abs(v - f.rgb[e]) <= 1));
      if (own.length !== 1) bad.push(`${sig}: ${own.length} names ${f.name} on the figure`);
      else if (own[0].on > 0.12 || !own[0].inside) bad.push(`${sig}: ${f.name} stands ${own[0].inside ? (100 * own[0].on).toFixed(0) + ' % on what is in its own colour' : 'out of the picture'}`);
    });
  };
  {
    const { ctx: xc, page: P } = await open({ ...contextOf(ipad), colorScheme: 'dark' }, 'k=532&tab=surface&print=commas', true, true);
    const bad = [], tally = { n: 0 };
    for (const sig of LIST) {
      await toFigure(P, sig);
      await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P);
      judge(sig, await read(P, funnelsOf(sig)), funnelsOf(sig), bad, tally);
    }
    ok(bad.length === 0 && LIST.length >= 28 && tally.n >= 50, `at the iPad's size, on each of the ${LIST.length} surfaces with a funnel or a half funnel: every one of them is there in its feature's colour, and while the scissors are on its name stands beside it, in that colour and not on it`, bad.length ? `${bad.length} faults on ${tally.n} funnels: ${bad.slice(0, 8).join('; ')}` : `(${tally.n} funnels)`);
    // (the Length: a thin waist between two trumpets, and a wide hoop. The picture holds still while it changes. It is the bare figure that does so, under Plain. Since Thu 24 Dec 2026 these two wear
    // their print as every other surface does, and on a figure that wears one a slider moves the pattern and not the shape: skin-sheet.js)
    const tall = {};
    for (const sig of ['ff', 'f*']) for (const L of [0.6, 2.4, 7]) { await toFigure(P, sig, `&coat=plane&c=${L}_0_1`); const { fig } = await read(P, []); tall[sig + L] = { h: fig[3] - fig[1], w: fig[2] - fig[0] }; }
    const way = (s, L) => tall[s + L].h / tall[s + L].w, big = (s, L) => Math.hypot(tall[s + L].h, tall[s + L].w), say = Object.entries(tall).map(([k, v]) => `${k}: ${v.w.toFixed(0)} x ${v.h.toFixed(0)}`).join(', ');
    ok(['ff', 'f*'].every((s) => way(s, 0.6) > 1.2 * way(s, 2.4) && way(s, 2.4) > 1.2 * way(s, 7)) && way('ff', 0.6) > 2 && way('ff', 7) < 1, 'ff, bare, is the surface at its own Length: the shorter its cut, the thinner its waist and the longer its two bells; and f∗ is the one half of it', `(${say})`);
    ok(['ff', 'f*'].every((s) => [0.6, 7].every((L) => big(s, L) > 0.72 * big(s, 2.4) && big(s, L) < 1.3 * big(s, 2.4))), 'and it fills the picture alike at each of them', `(${say})`);
    // (a tap, with the scissors on, on a bell; the middle of what is in its colour lies on it. No two in a row are of one surface: a figure that wears its print stays as it is when its address comes again)
    const took = [];
    for (const [sig, key, at] of [['ff', 'c1+', [0.5, 0.12]], ['fx', 'c1', [0.15, 0.5]], ['ff', 'c1-', [0.5, 0.85]], ['*|*|*', 'c1', [0.5, 0.03]]]) {
      await toFigure(P, sig); await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P);
      const { fig } = await read(P, []), b = await P.locator('#c3').boundingBox();
      await P.mouse.click(b.x + fig[0] + at[0] * (fig[2] - fig[0]), b.y + fig[1] + at[1] * (fig[3] - fig[1])); await waitFrames(P, 3);
      const { sel } = await state(P); if (String(sel) !== key) took.push(`${sig}: ${sel || 'nothing'} for ${key}`);
    }
    ok(took.length === 0, 'a tap on a bell of a tube, on the band of f× or on the skirt of a half funnel chooses it, as a tap on a ball\'s bell does', took.join('; '));
    await xc.close();
  }
  {
    // (in a print; and under Plain, where the scissors find the page's own figure without one, and its bells are of the full colour)
    const print = { bad: [], tally: { n: 0 } }, bare = { bad: [], tally: { n: 0 } };
    for (const device of pickDevices('ipad-chrome,laptop,pixel-10')) for (const colorScheme of ['light', 'dark']) {
      const { ctx: xc, page: P } = await open({ ...contextOf(device), colorScheme }, 'k=532&tab=surface&print=commas&theme=' + colorScheme, true, true);
      if ((await state(P)).dark !== (colorScheme === 'dark')) print.bad.push(`${device.name}: the page is not in its ${colorScheme} look`);
      for (const [coat, { bad, tally }] of [['', print], ['&coat=plane', bare]]) for (const sig of ['ff', 'f*', 'fx', 'f*23', '*|*|*', 'fff']) { await toFigure(P, sig, coat); await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P); judge(`${device.name}, ${colorScheme}: ${sig}`, await read(P, funnelsOf(sig)), funnelsOf(sig), bad, tally); }
      await xc.close();
    }
    const said = ({ bad, tally }) => (bad.length ? `${bad.length} faults on ${tally.n} funnels: ${bad.slice(0, 6).join('; ')}` : `(${tally.n} funnels)`);
    ok(print.bad.length === 0 && print.tally.n === 66, 'and so at the iPad\'s size, the laptop\'s and the Pixel 10\'s, by day and by night, on one figure of each kind', said(print));
    ok(bare.bad.length === 0 && bare.tally.n === 66, 'and under Plain, with the scissors on, each bell of those figures is of its feature\'s full colour, and its name is beside it', said(bare));
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 20);
