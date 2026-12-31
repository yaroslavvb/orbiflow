import path from 'node:path';
import { here, section, errors, ok } from '../harness.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { ballLight } from '../helpers/ball-light.mjs';
import { HIS_BALL } from '../helpers/his-ball.mjs';
import { stepped } from '../helpers/stepped.mjs';

const GROUPS17 = ['o', '2222', '333', '442', '632', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx'];
const ringsOf = (l) => l.rings.map((v) => (v === null ? '·' : (100 * v).toFixed(1))).join(' ');
const ballAtZoom = async (page, z, ground = null, frames = 8) => { await page.evaluate(async ([z, n]) => { window.orbiflow.setZoom(z, true); await window.__step.frames(n); }, [z, frames]); return ballLight(page, 0.5, ground); };
section('his notes of Sat 12 Dec 2026, 21:57 and 21:59, from the iPad, of the Clocks on ∗2222 on Riemann\'s sphere ("the rendering quality is quite bad around the edges"; "zooming out, it just disappears sometimes, so the whole Riemann sphere is rendered completely dark"): the ball is dark at no zoom, turn or surface, in no print; every pixel is what the print\'s law says of its point of the plane, up to the limb; and at the far point stands an even tint, the true mean', async () => {
  const err0 = errors.length, dir = path.join(here, '..', 'src'), imp = (f) => import(new URL('file://' + path.join(dir, f)).href);
  const [CL, BALL, TK, TS, FD, MO, TG, EC] = await Promise.all(['clocks', 'clocks-ball-gl', 'tc-kernel', 'tc-store', 'fluid-domain', 'model', 'tc-group', 'euclid-chart'].map((f) => imp(f + '.js')));
  const to = (page, hash) => page.evaluate(async (h) => { const S = window.__step, f = window.orbiflow; location.hash = h; await S.breathe(); await S.frames(/jets|fields/.test(h) ? 120 : 40); await S.breathe(); if (f.state().print === 'clocks') { f.clocks(1.5); await S.frames(6); } return [f.state().sig, f.state().print, f.state().chart].join(' '); }, hash);

  // -- never dark: the ball's light over the ground, at zooms from the least to the most. (The Clocks and the Scrolls paint no
  // ground, and the page's shows between them. Every other print stands on black since Fri 18 Dec 2026, his note of 14:58,
  // "it should be completely black": held against the page's gray the Pinwheels, thin figures on it, read as no light at all,
  // and a ball that was black from edge to edge would have passed)
  {
    const bad = [], said = [], { ctx, page } = await stepped(`${HIS_BALL}&ball=${ballAt(0.01)}`, 'ipad-chrome');
    for (const [hash, off, zooms] of [
      ...[0.01, 0.05, 0.4, 1.4, 2.4].map((a) => [HIS_BALL, a, [0.35, 0.6, 1, 2, 4, 8]]),
      ...GROUPS17.map((sig) => [`k=${sig}&print=clocks&chart=riemann&marks=0&dec=0`, 0.03, [0.35, 1, 8]]),
      ...['*2222', '442', '3*3', 'xx'].map((sig) => [`k=${sig}&print=scrolls&chart=riemann&marks=0&dec=0`, 0.03, [0.35, 1, 8]]),
      ...['chain', 'drops', 'pinwheels', 'weave', 'pebbles', 'fields', 'waves', 'jets'].map((p) => [`k=*2222&print=${p}&chart=riemann&marks=0&dec=0`, 0.03, [0.35, 1, 8]]),
    ]) {
      const shown = await to(page, `${hash}&ball=${ballAt(off)}`), own = / (clocks|scrolls) /.test(shown);
      for (const z of zooms) {
        const l = await ballAtZoom(page, z, own ? null : [0, 0, 0]), seen = l.rings.filter((v) => v !== null), mean = seen.reduce((a, b) => a + b, 0) / Math.max(1, seen.length); said.push(l);
        if (!(l.all > 0.004) || (own && off < 0.1 && !(seen.length > 2 && seen.every((v) => v > 0.6 * mean && v < 1.5 * mean)))) bad.push(`${shown}, the far point ${off} from the middle, zoom ${l.zoom.toFixed(2)}: ${(100 * l.all).toFixed(2)}% of light over the ground, round the far point ${ringsOf(l)}`);
      }
    }
    // (a rosette's plane is empty beyond its scrolls: it is asked in the view it opens in)
    for (const sig of ['5.', '*3.']) for (const z of [0.5, 1]) { if (z === 0.5) await to(page, `k=${sig}&print=clocks&chart=riemann&marks=0&dec=0`); const l = await ballAtZoom(page, z); said.push(l); if (!(l.all > 0.004)) bad.push(`${sig}, zoom ${z}: ${(100 * l.all).toFixed(2)}%`); }
    await ctx.close();
    ok(bad.length === 0 && said.length === 121, 'never dark, and as strong round the far point as anywhere: ∗2222 with the far point in the middle of the picture, close by, farther and behind the limb, the Clocks of all seventeen wallpapers, the Scrolls of four, eight other prints and two rosettes, from the least zoom to 8', bad.length ? `${bad.length} not: ${bad.slice(0, 6).join('; ')}` : `(${said.length} pictures, the least light ${(100 * Math.min(...said.map((l) => l.all))).toFixed(2)}% of white over the ground)`);
  }

  // -- the law: pixels of his view and of others, each against what the print says of the point of the plane under it
  {
    const wrong = [], asked = [], byte = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    for (const [k, tc, print, more, zooms] of [['k=*2222&e=1.41421', 'c2.1.0.0.0', 'clocks', '', [0.6, 1, 1.8, 8]], ['k=*2222&e=1.41421', 'c2.1.0.0.0', 'clocks', `&ball=${ballAt(0.5)}`, [1, 4]], ['k=*632', 'c2.0.1.0_t2.1.0.1', 'clocks', '&theme=light', [1, 1.8]], ['k=22x', '', 'scrolls', '', [1, 2.5]], ['k=5.', '', 'clocks', '', [1, 1.9]]]) {
      const { ctx, page } = await stepped(`${k}${tc ? '&tc=' + tc : ''}&print=${print}&chart=riemann&marks=0&dec=0${more}`, 'ipad-chrome'), day = /light/.test(more), m = MO.decode(k);
      TS.tcClear(); if (tc) TS.tcSet({ ...TS.tcParse(tc), sig: FD.tcSigOf(m) });
      const b = FD.baseFluidDomain(m), plan = tc ? FD.tcPlanOn(m, b) : null, set = CL.buildClocks(TK.tcGroup(b), plan ? plan.tc : null, b.rosette ? null : { e1: b.e1, e2: b.e2, inv: b.inv, frieze: false, stripHalf: 0 }, !!b.rosette), cell = BALL.flatCell(set);
      for (const z of zooms) {
        const v = await page.evaluate(async (z) => {
          const f = window.orbiflow; f.setZoom(z, true); await window.__step.frames(8);
          const p = f.paintView(), g = window.__ink.grab(2), box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect(), dx = cv.left - box.left, dy = cv.top - box.top, pts = [];
          // (half of them in the last twelfth of the ball's radius, where the limb is, if that is in the picture)
          const seen = Math.min(0.995, (0.5 * Math.hypot(g.w, g.h)) / 2 / p.Rpx);
          for (let i = 0; i < 9000; i++) { const u = (i * 0.7548776662466927) % 1, a = 2 * Math.PI * ((i * 0.5698402909980532) % 1), q = p.Rpx * (i % 2 || seen < 0.995 ? Math.sqrt(u) * seen : 0.917 + 0.078 * u), x = Math.floor(2 * (p.cx + dx + q * Math.cos(a))), y = Math.floor(2 * (p.cy + dy + q * Math.sin(a))); if (x > 1 && y > 1 && x < g.w - 2 && y < g.h - 2) { const j = 3 * (y * g.w + x); pts.push([(x + 0.5) / 2 - dx, (y + 0.5) / 2 - dy, g.o[j], g.o[j + 1], g.o[j + 2]]); } }
          return { pts, G: p.euclidGeom, V: Array.from(f.model().st.view), inks: f.clocks().classes, t: f.clocks().t };
        }, z);
        const back = TG.invIso('E', v.V), ground = day ? [255, 255, 255] : [19, 19, 23], emptyOf = (ink) => ground.map((c, i) => c + CL.CLOCK_FAINT * (ink[i] - c)), off = []; let n = 0, limb = 0;
        for (const [x, y, ...c] of v.pts) {
          const at = EC.unprojectEuclid(v.G, x, y); if (!at || !at.p) continue;
          const p = TG.apply3(back, at.p), ux = (x - v.G.cx) / v.G.Rpx, uy = (y - v.G.cy) / v.G.Rpx, pz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)), px = ((set.r * EC.projectEuclid(v.G, at.p)[2]) / (0.82 + 0.18 * pz)) * pz;   // (a reach there, css px, across the way the limb foreshortens)
          if (!(px > 14)) continue;                                                     // (a small scroll is read off the cell's picture: the tint is asked below)
          const law = CL.clockAt(set, TK.tcLocate, p, v.t), q = BALL.cellAt(cell, p), [f0, f1] = print === 'scrolls' ? [0, 1] : CL.fillSpan(law.phase), s = law.inside ? CL.alongScroll(law.at[0], law.at[1]) : 0;
          const hair = Math.max(1.6, 0.002 * px);                                       // (the scroll is baked to 1/500 of its reach)
          if (q && Math.abs(q.d) * px < hair) continue;                                 // (on an edge, within the outline)
          if (law.inside && ((f0 > 0 && Math.abs(s - f0) * CL.SCROLL.total * px < hair) || (f1 < 1 && Math.abs(s - f1) * CL.SCROLL.total * px < hair))) continue;
          const want = !law.inside ? ground : law.full || print === 'scrolls' ? v.inks[law.vi].ink : emptyOf(v.inks[law.vi].ink); n++; if (pz < 0.4) limb++;
          if (Math.max(...want.map((w, i) => Math.abs(w - byte(c[i])))) > 6) off.push(`${x} ${y}: ${c.map(byte).join(' ')} for ${want.map(Math.round).join(' ')}`);
        }
        asked.push({ n, limb }); if (n < 400 || off.length) wrong.push(`${k.slice(2)} ${print} zoom ${z}: ${off.length} of ${n} (${off.slice(0, 2).join('; ')})`);
      }
      await ctx.close();
    }
    TS.tcClear();
    ok(wrong.length === 0 && asked.reduce((a, b) => a + b.limb, 0) > 4000, 'every pixel is what the law says of the point of the plane under it: the ground, or its copy\'s ink, whole where the scroll is full and thin where it is empty, by the limb as in the middle', wrong.length ? wrong.join('; ') : `(${asked.reduce((a, b) => a + b.n, 0)} pixels in ${asked.length} views, ${asked.reduce((a, b) => a + b.limb, 0)} of them where the ball turns away)`);
  }

  // -- the far point: the scrolls that are too small to see leave one tint, their true mean
  {
    const { ctx, page } = await stepped(`${HIS_BALL}&ball=${ballAt(0.02)}`, 'ipad-chrome'), m = MO.decode('k=*2222&e=1.41421'); TS.tcClear(); TS.tcSet({ ...TS.tcParse('c2.1.0.0.0'), sig: FD.tcSigOf(m) });
    const b = FD.baseFluidDomain(m), set = CL.buildClocks(TK.tcGroup(b), FD.tcPlanOn(m, b).tc, { e1: b.e1, e2: b.e2, inv: b.inv, frieze: false, stripHalf: 0 }, false), cell = BALL.flatCell(set); TS.tcClear();
    const far = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step, out = [], box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect();
      for (const z of [0.35, 1, 3]) {
        f.setZoom(z, true); await S.frames(8); const p = f.paintView(), R = p.euclidGeom.riemannView, g = window.__ink.grab(2), w = Math.max(3, Math.round(4 * z)), x0 = Math.round(2 * (p.cx + cv.left - box.left - p.Rpx * R[2])), y0 = Math.round(2 * (p.cy + cv.top - box.top + p.Rpx * R[5])), s = [0, 0, 0], lo = [1, 1, 1], hi = [0, 0, 0]; let n = 0;
        for (let y = y0 - w; y <= y0 + w; y++) for (let x = x0 - w; x <= x0 + w; x++) { n++; for (let c = 0; c < 3; c++) { const v = g.o[3 * (y * g.w + x) + c]; s[c] += v; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); } }
        out.push({ z, mean: s.map((v) => v / n), lo, hi, inks: f.clocks().classes });
      }
      return out;
    });
    await ctx.close();
    // (by the law: of each kind of copy as much of the cell as its scrolls cover, the full part in its ink, the rest in that ink, thin)
    const areaOf = (poly) => Math.abs(poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, part = (areaOf(CL.SCROLL.poly) * set.r * set.r * cell.copies) / Math.abs(cell.a[0] * cell.b[1] - cell.a[1] * cell.b[0]), lin = (c) => (c <= 10.31 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4), byte = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    const mean = [0, 1, 2].map((c) => far[0].inks.reduce((a, k) => { const share = areaOf(CL.fillPoly(k.phase)) / areaOf(CL.SCROLL.poly), g = [19, 19, 23][c]; return a + (lin(g) * (1 - part) + part * (share * lin(k.ink[c]) + (1 - share) * lin(g + CL.CLOCK_FAINT * (k.ink[c] - g)))) / far[0].inks.length; }, 0));
    const spread = (g) => Math.max(...g.hi.map((v, c) => byte(v) - byte(g.lo[c])));
    ok(far.every((g) => spread(g) <= 6 && g.mean.every((v, c) => Math.abs(v - mean[c]) < 0.04 * mean[c])), 'at the far point stands one even tint, the true mean of the scrolls that are too small to see', `(${far.map((g) => `zoom ${g.z}: ${g.mean.map((v) => (100 * v).toFixed(1)).join(' ')}%, ${spread(g).toFixed(0)} of 255 from the darkest to the lightest`).join('; ')}; the mean by the law ${mean.map((v) => (100 * v).toFixed(1)).join(' ')}%)`);
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
