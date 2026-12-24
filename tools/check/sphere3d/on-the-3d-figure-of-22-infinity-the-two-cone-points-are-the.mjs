import { section, ok, open, rest } from '../harness.mjs';

// ---- 22∞'s cone points are the pillow's own corners (his note of Sun 6 Dec 2026, 11:57)
section('his note of Sun 6 Dec 2026, 11:57: on the 3D figure of 22∞ the two cone points are the pillow\'s own corners, drawn out to a point; no cap stands on the pillow', async () => {
  // (on the page as it is, dark, the figure as it opens and turned; and on the light page, which an address asks for)
  // (22∞ wears its print since Thu 24 Dec 2026, as every closed shape does. So the pillow's teal and the points' own colors are asked of the figure in Plain, and of the painted one its shape alone:
  //  what the canvas has there, and what it has not)
  for (const [scheme, coat] of [['dark', '&coat=plane'], ['light', '&coat=plane'], ['dark', '']]) {
    const { ctx, page: R } = await open({ viewport: { width: 1000, height: 800 }, colorScheme: scheme }, 'k=22i&tab=surface' + coat + (scheme === 'light' ? '&theme=light' : ''), true, true);
    await rest(R);
    const read = (turn) => R.evaluate((turn) => {
      const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
      o.width = c.width; o.height = c.height;
      const g = o.getContext('2d', { willReadFrequently: true });
      S.expose(turn ? { ...S.view, az: S.view.az + turn[0], el: (S.view.el || 0) + turn[1] } : { ...S.view });
      g.drawImage(c, 0, 0);
      const alpha = g.getImageData(0, 0, o.width, o.height).data;
      g.fillStyle = getComputedStyle(document.body).backgroundColor; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0);
      const box = c.getBoundingClientRect(), k = c.width / box.width, ground = g.getImageData(2, 2, 1, 1).data;
      const off = (d) => Math.abs(d[0] - ground[0]) + Math.abs(d[1] - ground[1]) + Math.abs(d[2] - ground[2]);
      // (the pixel at a point of the figure; and the strongest ink within n px of it, as a distance in colour from the ground)
      const px = (w) => { const q = S.project(w); if (!q) return null; const d = g.getImageData(Math.round(q.x * k), Math.round(q.y * k), 1, 1).data; return { rgb: [d[0], d[1], d[2]], far: off(d), x: q.x, y: q.y }; };
      const ink = (w, n) => { const q = S.project(w); if (!q) return null; const d = g.getImageData(Math.round(q.x * k) - n, Math.round(q.y * k) - n, 2 * n + 1, 2 * n + 1).data; let far = 0; for (let i = 0; i < d.length; i += 4) far = Math.max(far, off([d[i], d[i + 1], d[i + 2]])); return far; };
      // (the most, or the least, that the canvas has of anything within n px of it, 0 to 255)
      const cover = (w, n, pick) => { const q = S.project(w); if (!q) return null; const x = Math.round(q.x * k), y = Math.round(q.y * k); let a = null; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const v = alpha[4 * ((y + j) * o.width + x + i) + 3]; a = a === null ? v : pick(a, v); } return a; };
      const own = S.pose.named || S.pose, p = own.pieces[0], t = p.tube, W = (q) => [p.c[0] + q[0], p.c[1] + q[1], p.c[2] + q[2]];
      const cones = (t.cones || []).map((ic) => {
        const along = (f) => [ic.corner[0] + (ic.tip[0] - ic.corner[0]) * f, 0, ic.corner[2] + (ic.tip[2] - ic.corner[2]) * f], side = [-ic.dir[2], 0, ic.dir[0]];
        const a = S.project(W(ic.corner)), b = S.project(W(ic.tip)), m = along(0.7);
        return { key: ic.key, corner: !!ic.corner, px: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0, inside: !!b && b.x > 2 && b.y > 2 && b.x < box.width - 2 && b.y < box.height - 2, at: (() => { const q = S.project(W(m)); return q ? [box.left + q.x, box.top + q.y] : null; })(),
          point: px(W(m)), past: ink(W(along(1.35)), 3), sideA: ink(W([m[0] + side[0] * 0.11, 0, m[2] + side[2] * 0.11]), 1), sideB: ink(W([m[0] - side[0] * 0.11, 0, m[2] - side[2] * 0.11]), 1), root: px(W(along(-0.6))),
          on: cover(W(along(0.55)), 1, Math.min), off: Math.max(cover(W(along(1.35)), 3, Math.max), cover(W([m[0] + side[0] * 0.11, 0, m[2] + side[2] * 0.11]), 1, Math.max), cover(W([m[0] - side[0] * 0.11, 0, m[2] - side[2] * 0.11]), 1, Math.max)) };
      });
      return { style: t.style, painted: S.pose.model || '', cones, sheet: px(W([0, 0, 0])), err: S.gl ? S.gl.getError() : 0 };
    }, turn);
    const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    for (const [turn, how] of scheme === 'dark' ? [[null, ''], [[0.9, 0.35], ', the figure turned']] : [[null, ', on the light page']]) {
      const r = await read(turn), c = r.cones;
      if (!coat) {
        ok(r.style === 'half-pillow' && r.painted && r.err === 0 && c.length === 2 && c.every((q) => q.corner && q.inside && q.px > 14 && q.on > 200 && q.off < 24),
          `22∞ in its print${how}: each of its two cone points is a corner of the pillow drawn out to a point, with the ground past the point and on both sides of it (no cap)`,
          `(${c.map((q) => `${q.px.toFixed(0)} px long; of the figure ${q.on} of 255 in the point, ${q.off} past it and beside it`).join('; ')})`);
        continue;
      }
      ok(r.style === 'half-pillow' && r.err === 0 && c.length === 2 && c.every((q) => q.corner && q.inside && q.px > 14 && q.point && q.root && q.point.far > 90 && apart(q.point.rgb, r.sheet.rgb) > 90 && apart(q.root.rgb, r.sheet.rgb) < 70 && q.past < 24 && q.sideA < 24 && q.sideB < 24) && apart(c[0].point.rgb, c[1].point.rgb) > 90,
        `22∞${how}: each of its two cone points is a corner of the pillow drawn out to a point in its own colour, the pillow's own teal behind it, and the ground past the point and on both sides of it (no cap)`,
        `(${c.map((q) => `${q.px.toFixed(0)} px long; the point ${q.point ? q.point.rgb.join(' ') : '-'} against the sheet's ${r.sheet.rgb.join(' ')}, ${q.root ? apart(q.root.rgb, r.sheet.rgb) : '-'} off it at the root; ink ${q.past} past it, ${q.sideA} and ${q.sideB} beside it`).join('; ')})`);
    }
    await ctx.close();
  }
}, 10);
