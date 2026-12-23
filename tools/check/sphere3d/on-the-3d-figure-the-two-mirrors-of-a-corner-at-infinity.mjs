import { section, ok, open, rest } from '../harness.mjs';

// ---- a corner at infinity of the 3D figure: its two mirrors never meet, and fade out apart. (His note of Sat 5 Dec 2026,
// 23:40, made of the tongue cut off square a horn that narrowed to a hair; his note of Fri 11 Dec 2026, 20:43, leaves the
// two "unmet, so we have a ... this asymptotic thing")
section('his notes of Sat 5 Dec 2026, 23:40, and Fri 11 Dec 2026, 20:43: on the 3D figure the two mirrors of a corner at infinity come toward each other, never meet and fade out: neither a point nor a tongue cut off square', async () => {
  for (const [sig, want] of [['*23i', 1], ['*2ii', 2], ['*iii', 3], ['*i', 1], ['3*i', 1]]) {
    for (const scheme of sig === '*23i' ? ['light', 'dark'] : ['light']) {
      // (the page opens dark on a light device too: the light look is asked for by its name)
      const { ctx, page: R } = await open({ viewport: { width: 1000, height: 800 }, colorScheme: scheme }, 'k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&theme=' + scheme, true, true);
      await rest(R);
      const r = await R.evaluate(() => {
        const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
        o.width = c.width; o.height = c.height;
        const g = o.getContext('2d', { willReadFrequently: true });
        S.expose({ ...S.view });
        g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0);
        const k = c.width / c.getBoundingClientRect().width, ground = g.getImageData(2, 2, 1, 1).data;
        // (the strongest ink within n px of a point of the figure, as a distance in colour from the ground; and how red it is)
        const ink = (w, n) => {
          const q = S.project(w); if (!q) return null;
          const x0 = Math.round(q.x * k), y0 = Math.round(q.y * k), d = g.getImageData(x0 - n, y0 - n, 2 * n + 1, 2 * n + 1).data;
          let far = 0, red = 0;
          for (let i = 0; i < d.length; i += 4) { const e = Math.abs(d[i] - ground[0]) + Math.abs(d[i + 1] - ground[1]) + Math.abs(d[i + 2] - ground[2]); if (e > far) far = e; red = Math.max(red, d[i] - Math.max(d[i + 1], d[i + 2])); }
          return { far, red, x: q.x, y: q.y };
        };
        const out = [];
        for (const p of S.pose.pieces) {
          if (!p.plate) continue;
          const W = (u, v) => [p.c[0] - u, p.c[1], p.c[2] + v];
          for (const hn of p.plate.horns || []) {
            const row = (t) => hn.rows[Math.round(t * (hn.rows.length - 1))], along = (f) => W(hn.mouth[0] + hn.dir[0] * f, hn.mouth[1] + hn.dir[1] * f), len = Math.hypot(hn.tip[0] - hn.mouth[0], hn.tip[1] - hn.mouth[1]);
            const a = S.project(W(...hn.mouth)), b = S.project(W(...hn.tip));
            out.push({ px: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, inside: !!b && b.x > 2 && b.y > 2 && b.x < c.getBoundingClientRect().width - 2 && b.y < c.getBoundingClientRect().height - 2,
              sheet: ink(W(...row(0.25).mid), 1), mid: ink(W(...row(0.45).mid), 1), sideA: ink(W(...row(0.45).a), 2), sideB: ink(W(...row(0.45).b), 2), late: ink(W(...row(0.8).mid), 1), lateA: ink(W(...row(0.8).a), 2), lateB: ink(W(...row(0.8).b), 2), past: ink(along(len * 1.06), 3),
              beside: ink(W(row(0.9).mid[0] + hn.side[0] * hn.half * 1.5, row(0.9).mid[1] + hn.side[1] * hn.half * 1.5), 1), last: hn.rows[hn.rows.length - 1].half / hn.half });
          }
        }
        return { out, err: S.gl ? S.gl.getError() : 0, dark: window.orbiflow.state().dark };
      });
      // (red: the mirror; far: how far the colour is from the ground's)
      ok(r.out.length === want && r.err === 0 && r.dark === (scheme === 'dark') && r.out.every((h) => h.inside && h.px > 60 && h.mid && h.sheet.far > 60 && h.sheet.red < 40 && h.mid.far > 60 && h.mid.red < 40 && h.sideA.red > 60 && h.sideB.red > 60
        && h.late.red < 40 && h.late.far < 0.6 * h.mid.far && Math.min(h.lateA.red, h.lateB.red) > 8 && Math.max(h.lateA.red, h.lateB.red) < 0.6 * Math.max(h.sideA.red, h.sideB.red) && h.past.far < 24 && h.beside.far < 24 && h.last > 0.3 && h.last < 0.6),
        `${sig}${scheme === 'dark' ? ', by night' : ''}: ${want === 1 ? 'its corner at infinity ends open' : 'each of its ' + want + ' corners at infinity ends open'}, inside the view (the sheet between two mirrors half way; further out the two still apart, with the sheet between them, and paler; the ground past the end and beside it)`,
        `(${r.out.map((h) => `${h.px.toFixed(0)} px long; the sheet ${h.sheet.far} (red ${h.sheet.red}) a quarter of the way; between the mirrors ${h.mid ? h.mid.far : '-'} (red ${h.mid ? h.mid.red : '-'}) half way and ${h.late.far} (red ${h.late.red}) further out; the mirrors' red ${h.sideA.red} and ${h.sideB.red}, then ${h.lateA.red} and ${h.lateB.red}; ink ${h.past.far} past it, ${h.beside.far} beside it; ${h.last.toFixed(2)} of the mouth left`).join('; ')})`);
      await ctx.close();
    }
  }

  // Sweep cusps with no mirror (ball horns and plate interior cusps): each stays open, carries its feature colour,
  // and fades smoothly into infinity instead of closing to a cap or needle.
  const cuspCases = [['iii', 3, 'ball'], ['3i', 1, 'ball'], ['23i', 1, 'ball'], ['222i', 1, 'ball'], ['oi', 1, 'ball'], ['oii', 2, 'ball'], ['fii', 2, 'ball'], ['i*2', 1, 'plate'], ['i*i', 1, 'plate']];
  for (const [sig, want, kind] of cuspCases) {
    for (const scheme of sig === 'iii' ? ['dark', 'light'] : ['dark']) {
      const { ctx, page: R } = await open({ viewport: { width: 1000, height: 800 }, colorScheme: scheme }, 'k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&theme=' + scheme, true, true);
      await rest(R);
      const r = await R.evaluate((kind) => {
        const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
        o.width = c.width; o.height = c.height;
        const g = o.getContext('2d', { willReadFrequently: true });
        S.expose({ ...S.view });
        g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0);
        const k = c.width / c.getBoundingClientRect().width, ground = g.getImageData(2, 2, 1, 1).data;
        const distTo = (ref, w, n) => {
          const q = S.project(w); if (!q) return null;
          const x0 = Math.round(q.x * k), y0 = Math.round(q.y * k), d = g.getImageData(x0 - n, y0 - n, 2 * n + 1, 2 * n + 1).data;
          let far = 0;
          for (let i = 0; i < d.length; i += 4) far = Math.max(far, Math.abs(d[i] - ref[0]) + Math.abs(d[i + 1] - ref[1]) + Math.abs(d[i + 2] - ref[2]));
          return far;
        };
        const out = [];
        for (const p of S.pose.pieces) {
          if (kind === 'plate' && p.plate) {
            const refQ = S.project([p.c[0] + 0.45, p.c[1], p.c[2]]);
            const ref = refQ ? g.getImageData(Math.round(refQ.x * k), Math.round(refQ.y * k), 1, 1).data : ground;
            for (const ic of p.plate.interiorCones || []) {
              if (!ic.cusp) continue;
              const at = (s) => [p.c[0] + ic.base[0] + ic.dir[0] * (ic.h * Math.pow(s, 1.35)), p.c[1] + ic.base[1] + ic.dir[1] * (ic.h * Math.pow(s, 1.35)), p.c[2] + ic.base[2] + ic.dir[2] * (ic.h * Math.pow(s, 1.35))];
              out.push({ mid: distTo(ref, at(0.42), 2), late: distTo(ref, at(0.92), 2), past: 0 });
            }
          } else {
            for (const e of p.ends || []) {
              if (!e.cusp) continue;
              const at = (f) => [p.c[0] + e.dir[0] * (p.R + e.h * f), p.c[1] + e.dir[1] * (p.R + e.h * f), p.c[2] + e.dir[2] * (p.R + e.h * f)];
              out.push({ mid: distTo(ground, at(Math.pow(0.42, 1.5)), 2), late: distTo(ground, at(Math.pow(0.88, 1.5)), 1), past: distTo(ground, at(1.16), 2) });
            }
          }
        }
        return { out, err: S.gl ? S.gl.getError() : 0, dark: window.orbiflow.state().dark };
      }, kind);
      ok(r.out.length === want && r.err === 0 && r.dark === (scheme === 'dark') && r.out.every((h) => h.mid > 50 && h.late < 0.72 * h.mid && h.past < 24),
        `${sig}${scheme === 'light' ? ', by day' : ''}: ${want === 1 ? 'its cusp horn fades out cleanly' : 'each of its ' + want + ' cusp horns fades out cleanly'} (mid-horn coloured, outer end fading, clear past tip)`,
        `(${r.out.map((h) => `mid ${h.mid}, late ${h.late}, past ${h.past}`).join('; ')})`);
      await ctx.close();
    }
  }
}, 10);
