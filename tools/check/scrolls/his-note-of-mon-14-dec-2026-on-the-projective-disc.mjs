import path from 'node:path';
import { here, section, browser, errors, ok } from '../harness.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

const GROUPS17 = ['o', '2222', '333', '442', '632', '*632', '*442', '*333', '*2222', '2*22', '4*2', '3*3', '22*', '22x', '**', '*x', 'xx'];

section('his note of Mon 14 Dec 2026, 08:03, on o\'s Clocks in the projective disc (n-1214-080328): every wallpaper\'s Clocks and Scrolls on the projective disc draw on the GPU painter, match the print\'s law up to the rim, expose motion as the mean of sharp pictures in linear light, and leave no ghosts or pops', async () => {
  const err0 = errors.length;
  const dir = path.join(here, '..', 'src'), imp = (f) => import(new URL('file://' + path.join(dir, f)).href);
  const [CL, BALL, TK, TS, FD, MO, TG, EC] = await Promise.all(['clocks', 'clocks-ball-gl', 'tc-kernel', 'tc-store', 'fluid-domain', 'model', 'tc-group', 'euclid-chart'].map((f) => imp(f + '.js')));

  // -- 1) All 17 wallpapers in proj (clocks + scrolls) use the GPU painter and keep light up to the rim
  {
    const bad = [], seen = [];
    const { ctx, page } = await stepped('k=o&e=1.41421_0&chart=proj&print=clocks&marks=0&dec=0&paused=1&time=1.5', 'pixel-10');
    const to = (hash) => page.evaluate(async (h) => {
      const S = window.__step, f = window.orbiflow;
      location.hash = h;
      await S.breathe();
      await S.frames(12);
      const c = f.clocks(), p = f.paintView(), g = window.__ink.grab(2);
      const box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect();
      const dx = cv.left - box.left, dy = cv.top - box.top;
      let inner = 0, rim = 0, nIn = 0, nRim = 0;
      const gnd = 19 / 255;
      const gndLin = gnd <= 0.04045 ? gnd / 12.92 : ((gnd + 0.055) / 1.055) ** 2.4;
      for (let i = 0; i < 2000; i++) {
        const u = (i * 0.7548776662466927) % 1, a = 2 * Math.PI * ((i * 0.5698402909980532) % 1);
        const q = i < 1000 ? p.Rpx * Math.sqrt(u) * 0.7 : p.Rpx * (0.85 + 0.13 * u);
        const x = Math.floor(2 * (p.cx + dx + q * Math.cos(a))), y = Math.floor(2 * (p.cy + dy + q * Math.sin(a)));
        if (x > 1 && y > 1 && x < g.w - 2 && y < g.h - 2) {
          const j = 3 * (y * g.w + x);
          const lum = (0.2126 * g.o[j] + 0.7152 * g.o[j + 1] + 0.0722 * g.o[j + 2]) - gndLin;
          if (i < 1000) { inner += lum; nIn++; } else { rim += lum; nRim++; }
        }
      }
      return { sig: f.state().sig, print: f.state().print, ball: !!c.ball, inner: inner / Math.max(1, nIn), rim: rim / Math.max(1, nRim) };
    }, hash);
    for (const sig of GROUPS17) {
      for (const print of (sig === 'o' || sig === '*2222' || sig === '632' ? ['clocks', 'scrolls'] : ['clocks'])) {
        const r = await to(`k=${sig}&chart=proj&print=${print}&marks=0&dec=0&paused=1&time=1.5`);
        seen.push(r);
        if (!(r.ball && r.inner > 0.004 && r.rim > 0.004 && r.rim > 0.4 * r.inner && r.rim < 2.2 * r.inner)) {
          bad.push(`${sig} ${print}: ball=${r.ball} inner=${pct(r.inner)} rim=${pct(r.rim)}`);
        }
      }
    }
    await ctx.close();
    ok(bad.length === 0 && seen.length === 20, 'all seventeen wallpapers in the projective disc draw on the GPU painter and keep even light up to the rim', bad.length ? bad.slice(0, 5).join('; ') : `(${seen.length} views)`);
  }

  // -- 2) Pixel-law accuracy on proj (his exact episode 15224/16170 poses, plus light theme and scrolls)
  {
    const wrong = [], asked = [], byte = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
    for (const [k, tc, print, more, z] of [
      ['k=o&e=1.41421_0', '', 'clocks', '&v=-35.4850699_-3.248194_0', 1],
      ['k=o&e=1.41421_0', 'c2.1.0', 'clocks', '&v=-10.9862466_-184.0207837_0', 1],
      ['k=*632', 'c2.0.1.0_t2.1.0.1', 'scrolls', '&theme=light', 1.8],
    ]) {
      const { ctx, page } = await stepped(`${k}${tc ? '&tc=' + tc : ''}&print=${print}&chart=proj&marks=0&dec=0&paused=1&time=1.5${more}`, 'ipad-chrome');
      const day = /light/.test(more), m = MO.decode(k);
      TS.tcClear(); if (tc) TS.tcSet({ ...TS.tcParse(tc), sig: FD.tcSigOf(m) });
      const b = FD.baseFluidDomain(m), plan = tc ? FD.tcPlanOn(m, b) : null;
      const set = CL.buildClocks(TK.tcGroup(b), plan ? plan.tc : null, { e1: b.e1, e2: b.e2, inv: b.inv, frieze: false, stripHalf: 0 }, false), cell = BALL.flatCell(set);
      const v = await page.evaluate(async (z) => {
        const f = window.orbiflow; f.setZoom(z, true); await window.__step.frames(8);
        const p = f.paintView(), g = window.__ink.grab(2), box = document.getElementById('stage2').getBoundingClientRect(), cv = document.getElementById('c2').getBoundingClientRect(), dx = cv.left - box.left, dy = cv.top - box.top, pts = [];
        const seen = Math.min(0.98, (0.5 * Math.hypot(g.w, g.h)) / 2 / p.Rpx);
        for (let i = 0; i < 6000; i++) {
          const u = (i * 0.7548776662466927) % 1, a = 2 * Math.PI * ((i * 0.5698402909980532) % 1);
          const q = p.Rpx * Math.sqrt(u) * seen;
          const x = Math.floor(2 * (p.cx + dx + q * Math.cos(a))), y = Math.floor(2 * (p.cy + dy + q * Math.sin(a)));
          if (x > 1 && y > 1 && x < g.w - 2 && y < g.h - 2) { const j = 3 * (y * g.w + x); pts.push([(x + 0.5) / 2 - dx, (y + 0.5) / 2 - dy, g.o[j], g.o[j + 1], g.o[j + 2]]); }
        }
        return { pts, G: p.euclidGeom, V: Array.from(f.model().st.view), inks: f.clocks().classes, t: f.clocks().t };
      }, z);
      const back = TG.invIso('E', v.V), ground = day ? [255, 255, 255] : [19, 19, 23];
      const emptyOf = (ink) => ground.map((c, i) => c + CL.CLOCK_FAINT * (ink[i] - c));
      const off = []; let n = 0;
      for (const [x, y, ...c] of v.pts) {
        const at = EC.unprojectEuclid(v.G, x, y); if (!at || !at.p) continue;
        const ux = (x - v.G.cx) / v.G.Rpx, uy = -(y - v.G.cy) / v.G.Rpx, pz = Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy));
        const px = (set.r * v.G.Rpx * pz * pz * pz) / v.G.projR;
        if (!(px > 14)) continue;
        const p = TG.apply3(back, at.p), law = CL.clockAt(set, TK.tcLocate, p, v.t), q = BALL.cellAt(cell, p);
        const [f0, f1] = print === 'scrolls' ? [0, 1] : CL.fillSpan(law.phase), s = law.inside ? CL.alongScroll(law.at[0], law.at[1]) : 0;
        const hair = Math.max(1.8, 0.004 * px);
        if (q && Math.abs(q.d) * px < hair) continue;
        if (law.inside && ((f0 > 0 && Math.abs(s - f0) * CL.SCROLL.total * px < hair) || (f1 < 1 && Math.abs(s - f1) * CL.SCROLL.total * px < hair))) continue;
        const want = !law.inside ? ground : law.full || print === 'scrolls' ? v.inks[law.vi].ink : emptyOf(v.inks[law.vi].ink); n++;
        if (Math.max(...want.map((w, i) => Math.abs(w - byte(c[i])))) > 6) off.push(`${x.toFixed(1)} ${y.toFixed(1)}: ${c.map(byte).join(' ')} for ${want.map(Math.round).join(' ')}`);
      }
      asked.push(n);
      if (n < 300 || off.length) wrong.push(`${k.slice(2)} ${print}: ${off.length} of ${n} (${off.slice(0, 2).join('; ')})`);
      await ctx.close();
    }
    TS.tcClear();
    ok(wrong.length === 0 && asked.reduce((a, b) => a + b, 0) > 2000, 'every pixel in the projective disc matches the print\'s law at his poses, with colorings and on the light ground', wrong.length ? wrong.join('; ') : `(${asked.reduce((a, b) => a + b, 0)} pixels in ${asked.length} views)`);
  }

  // -- 3) Motion: Play on his Pixel 10 views and fast Scrolls at iPad size leave 0 ghosts, 0 pops, 0 allocations
  {
    const bad = [], said = [];
    for (const [dev, hash] of [
      ['pixel-10', 'k=o&e=1.41421_0&chart=proj&print=clocks&marks=0&tc=c2.1.0&v=-10.9862466_-184.0207837_0&dec=0&play=1&rate=8'],
      ['ipad-chrome', 'k=o&e=1.41421_0&chart=proj&print=scrolls&marks=0&dec=0&play=1&rate=8'],
    ]) {
      const { ctx, page } = await stepped(hash, dev);
      const r = await page.evaluate(async () => {
        const f = window.orbiflow, S = window.__step, M = window.__made;
        await S.frames(30);
        f.fidelity.reset(); M.take();
        const g0 = f.fidelity.get().ghost.ghostFrames;
        const seen = [];
        for (let i = 0; i < 30; i++) {
          await S.frames(1);
          const k = f.clocks();
          seen.push([k.ball ? k.moments : 0, k.scale]);
        }
        const made = M.take(), q = f.fidelity.get();
        await S.frames(25);      // (a look at a picture that moves is judged with the looks after it)
        return {
          made,
          least: Math.min(...seen.map((v) => v[0])),
          most: Math.max(...seen.map((v) => v[0])),
          scale: Math.min(...seen.map((v) => v[1])),
          ghosts: q.ghost.ghostFrames - g0,
          moved: q.ghost.movingFrames,
          pops: f.fidelity.get().events.map((e) => e.kind),
        };
      });
      await ctx.close();
      const line = `${dev}: ${r.least}..${r.most} moments, scale ${r.scale.toFixed(2)}, ${r.ghosts} ghosts in ${r.moved} frames, ${r.made.textures} tex, ${r.made.programs} prog, ${r.pops.length} pops`;
      said.push(line);
      if (!(r.made.textures === 0 && r.made.programs === 0 && r.least >= 1 && r.most <= 7 && r.ghosts === 0 && r.moved >= 15 && r.pops.length === 0)) bad.push(line);
    }
    ok(bad.length === 0 && said.length === 2, 'Play in the projective disc at Pixel 10 and iPad sizes exposes every frame on the GPU with zero ghosts, zero pops and zero mid-motion allocations', (bad.length ? bad : said).join('; '));
  }

  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
