import { section, errors, ok, open, mainTab, rest } from '../harness.mjs';

// ---- the marks
section('the marks', async () => {
  const phone = { viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const { ctx: xc, page: P } = await open(phone, 'k=2345', true, true);
  await rest(P);
  /**
   * The marks of the cone points in the picture, the largest first: what goes from it, at each copy in sight, as the marks are hidden. (The painter that folds the disc has the chainmail at rest, lays the marks itself and lists none: until
   * Sun 27 Dec 2026 this section counted the list, which was empty, and looked for their ink on #c2, where a WebGL painter had left none since before Fri 11 Dec.)
   *   of     the point's order
   *   n      how many corners its mark has (a lens 2), by the symmetry of its ink: a shape that comes to itself by an n-th of a turn has no moment of a lower order
   *   ink    px² of it, and `area` those of such a shape at its size: 7.5 px in the middle of the picture, and as much smaller as the chart shows the place (10 for a day, until his note of Tue 29 Dec 2026, 11:07: "the double the size for generator was too much; maybe do the extra 50%"; and 5 until his note of Mon 28 Dec 2026, 12:18, of 222: "the generators are nearly invisible … make them at least two times larger")
   *   faint  how strong the ink is in its middle
   */
  const marked = async () => {
    await P.evaluate(() => { const sh = window.orbiflow.shot(); window.__on = sh.data.slice(); window.__w = sh.w; window.orbiflow.setMarks(false); }); await rest(P);
    await P.evaluate(() => { window.__off = window.orbiflow.shot().data.slice(); window.orbiflow.setMarks(true); }); await rest(P);
    return P.evaluate(() => {
      const fn = window.orbiflow, { orders } = fn.model().st, A = window.__on, B = window.__off, W = window.__w, H = A.length / 4 / W, k = W / document.getElementById('stage2').getBoundingClientRect().width;
      const INK = document.documentElement.dataset.theme === 'light' ? 34 : 232, share = (X, Y) => { const i = 4 * (Y * W + X); return Math.abs(A[i] - B[i]) / Math.abs(INK - B[i]); }, out = [];
      for (const q of fn.scene().cones) {
        const at = q.port || q.corner ? null : fn.disc.toScreen(q.p);
        if (!at) continue;
        // (looked at as far as the mark goes with the line round it, and no farther: toward the rim the next one stands close by)
        const r = q.p.length > 2 ? 15 / (1 + q.p[2]) : 7.5, R = (1.3 * r + 2) * k, x = at[0] * k, y = at[1] * k, ink = [];
        if (x < R || y < R || x > W - R || y > H - R) continue;
        for (let Y = Math.floor(y - R); Y <= y + R; Y++) for (let X = Math.floor(x - R); X <= x + R; X++) { const u = X + 0.5 - x, v = Y + 0.5 - y, w = share(X, Y); if (w > 0.02 && Math.hypot(u, v) < R) ink.push([u, v, w]); }
        const of = orders[q.f], faint = share(Math.floor(x), Math.floor(y)), sum = ink.reduce((s, e) => s + e[2], 0), mx = ink.reduce((s, e) => s + e[2] * e[0], 0) / sum, my = ink.reduce((s, e) => s + e[2] * e[1], 0) / sum;
        const moment = (n) => { let c = 0, s = 0, t = 0; for (const [u, v, w] of ink) { const r = w * Math.hypot(u - mx, v - my) ** n, a = n * Math.atan2(v - my, u - mx); c += r * Math.cos(a); s += r * Math.sin(a); t += r; } return Math.hypot(c, s) / t; };
        const area = r * r * (of === 2 ? (4 / 3) * 1.25 * 0.95 : (of / 2) * (of === 3 ? 1.25 : 1.08) ** 2 * Math.sin((2 * Math.PI) / of));
        out.push({ of, n: [2, 3, 4, 5].find((n) => moment(n) > 0.15) || 0, ink: sum / faint / (k * k), area, r, faint });
      }
      // (a smaller one is a few pixels, and no shape can be told of it)
      return out.filter((m) => m.area > 10).sort((a, b) => b.area - a.area);
    });
  };
  /** How many of each order there are, and with how many corners each. */
  const said = (all) => [...new Set(all.map((m) => m.of))].sort().map((of) => { const l = all.filter((m) => m.of === of); return `${l.length} of order ${of} with ${[...new Set(l.map((m) => m.n))].join(' and ')} corners`; }).join(', ');
  const go = async (k, sig = k) => { await P.evaluate((k) => { location.hash = 'k=' + k; }, k); await P.waitForFunction((sig) => window.orbiflow.state().sig === sig, sig); await rest(P); };
  let m = await marked();
  ok([2, 3, 4, 5].every((n) => m.some((x) => x.of === n)) && m.every((x) => x.n === x.of), 'the pattern of 2345 marks its four cone points as crystallographers do: lenses, triangles, squares and pentagons', `(${said(m)})`);
  await P.evaluate(() => window.orbiflow.setTheme('light')); await rest(P);
  { const first = (all) => [2, 3, 4, 5].map((n) => all.find((x) => x.of === n)).filter(Boolean), both = [first(m), first(await marked())];
    ok(both.every((l) => l.length === 4 && l.every((x) => x.ink > 0.8 * x.area && x.ink < 1.25 * x.area)), 'each is drawn in its own shape: the ink of the largest of each is that shape\'s area, and none is more than 7.5 px in radius', both.map((l, i) => `(by ${i ? 'day' : 'night'} ${l.map((x) => `${x.of}: ${x.ink.toFixed(0)} of ${x.area.toFixed(0)}`).join('; ')} px²)`).join(' '));
    ok(both.every((l) => l.length === 4 && l.every((x) => x.faint > 0.8 && x.faint < 0.92)), 'and they are found at a glance: at .85 of their ink, where they had half of it until Mon 28 Dec 2026', both.map((l, i) => `(by ${i ? 'day' : 'night'} ${l.map((x) => x.faint.toFixed(2)).join(' ')} of the ink)`).join(' '));
  }
  await P.evaluate(() => window.orbiflow.setTheme('dark'));
  await go('3333');
  m = await marked();
  ok(m.length >= 8 && m.every((x) => x.of === 3 && x.n === 3) && m[0].r > 5.2, 'on 3333 every mark is a triangle', `(${said(m)}, the largest ${m[0]?.r.toFixed(1)} px)`);
  // (the corners of a polygon stand in the middle of its picture. Those of 33∗23, which this asked for until Sun 27 Dec 2026, are far out, and since his note of Thu 17 Dec, 12:06, "as everything around it shrinks, the generator size should
  // also shrink", their marks are dots there. This picture is the other painter's, which lists what it lays: the mirrors' lines run through a corner's mark, and its ink is not told from theirs)
  for (const [sig, corners, points] of [['*2223', [2, 3], []], ['3*22', [2], [3]]]) {
    await go(sig);
    m = await P.evaluate(() => window.orbiflow.marks());
    ok([...corners, ...points].every((n) => m.n[n] >= 1 && m.big[n].corner === corners.includes(n)) && Object.keys(m.n).length === corners.length + points.length, `a mirror's corners have their marks too (${sig.replace('*', '∗')}: ${points.length ? 'lenses at the corners of order 2, triangles at the cone points' : 'lenses at the corners of order 2, triangles at those of order 3'})`, `(${m.n[2] || 0} lenses, ${m.n[3] || 0} triangles)`);
  }
  await go('2222');
  m = await marked();
  ok(m.length >= 4 && m.every((x) => x.n === 2), 'the flat 2222 has a lens at every cone point', `(${said(m)})`);
  await go('23i', '23∞');
  m = await marked();
  ok([2, 3].every((n) => m.some((x) => x.of === n)) && m.every((x) => x.n === x.of), 'a cusp has no such mark: 23∞ has lenses and triangles only', `(${said(m)})`);
  await P.evaluate(() => { location.hash = 'k=2345'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '2345'); await rest(P);
  await mainTab(P, 'surface'); await rest(P);
  // (they come with the figure's first picture, which may be a moment after the tab's)
  await P.waitForFunction(() => document.querySelectorAll('#labels3 .fig-label').length >= 4, null, { timeout: 8000 }).catch(() => null);
  let g = await P.evaluate(() => [...document.querySelectorAll('#labels3 .fig-label')].map((el) => { const p = el.querySelector('svg.fig-mark path'); return { text: el.textContent, d: p ? p.getAttribute('d') : '' }; }));
  { const corners = g.map((x) => (/Q/.test(x.d) ? 2 : (x.d.match(/L/g) || []).length + 1)).sort().join('');
    ok(g.length === 4 && corners === '2345' && g.every((x) => x.text === ''), 'on the surface a mark stands at every cone point\'s tip: a lens, a triangle, a square and a pentagon, and no name', `(${corners})`);
  }
  await P.tap('#dec'); await rest(P);
  g = await P.evaluate(() => [...document.querySelectorAll('#labels3 .fig-label:not(.is-cut)')].map((el) => { const s = el.querySelector('svg.fig-mark'), r = s && s.getBoundingClientRect(), t = el.getBoundingClientRect(); return { text: el.textContent, mark: !!s, before: !!s && r.left <= t.left + 1 && r.width >= 12 }; }));
  ok(g.length === 4 && g.every((x) => x.mark && x.before && /^[PQRS][2345]$/.test(x.text)), 'with the scissors on its name stands beside the mark', `(${g.map((x) => x.text).join(' ')})`);
  { const before = errors.length;
    await P.evaluate(() => { location.hash = 'k=23i'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '23∞'); await rest(P);
    g = await P.evaluate(() => ({ sig: window.orbiflow.state().sig, main: window.orbiflow.state().main }));
    ok(errors.length === before && g.sig === '23∞' && g.main === 'pattern', 'from there on to a surface with fewer features (23∞, the pattern its main picture again): no error', errors.length > before ? `(${errors[errors.length - 1]})` : '');
  }
  await xc.close();
}, 14);
