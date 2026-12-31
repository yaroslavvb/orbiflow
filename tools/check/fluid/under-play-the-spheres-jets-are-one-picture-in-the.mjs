import { section, errors, ok, openBare, pictured } from '../harness.mjs';

// His note of Fri 11 Dec 2026, 10:27, on `∗223` on his iPad, the stereographic view, the Jets, Play on: "The
// stereographic view of the jets seems broken. I have a circular thing in the middle and the thing outside. Yeah
// there's like a sharp transition ... The 3D globe works fine ... It's like a circular rotation inside and outside."
// The moving picture is drawn in two passes: the first lays the dye out on a sheet (a stereographic picture out to the
// radius 2), the second reads that sheet where 1 + z > 0.56 and the dye itself beyond. The view's matrix for "beyond"
// was the scratch array the first pass had just written into (fluid-sphere-gl.js, since the refactor of Thu 10 Dec),
// so beyond the circle of stereographic radius sqrt(1.44 / 0.56) the picture was turned wrongly.
section('his note of Fri 11 Dec 2026, 10:27 ("The stereographic view of the jets seems broken. I have a circular thing in the middle and the thing outside ... a sharp transition"): under Play the sphere\'s Jets are one picture in the stereographic view, with no circle where the moving picture passes from its sheet to the dye itself', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  const rows = [];
  for (const sig of ['*532', '*223']) {
    // (as large as the map opened on that day: since Wed 30 Dec 2026 it opens 1.54 times as large, and the circle lies beside this picture)
    const { ctx, page: P } = await openBare(desk, `k=${sig}&chart=stereo&print=jets&play=1&z=1`);
    await P.waitForFunction(() => { const s = window.orbiflow.state(); return s.chart === 'stereo' && s.moving; }, null, { timeout: 15000 }).catch(() => null);
    await pictured(P);
    await P.waitForTimeout(4500);
    const geo = await P.evaluate(() => { const pv = window.orbiflow.disc.paintView(), c = document.getElementById('stage2').getBoundingClientRect(), s = window.orbiflow.state(); return { S: pv.sphereGeom ? pv.sphereGeom.S : 0, w: c.width, h: c.height, chart: s.chart, moving: s.moving }; });
    const got = [];
    for (let i = 0; i < 4; i++) {
      const b64 = (await P.locator('#stage2').screenshot()).toString('base64');
      got.push(await P.evaluate(async ([b64, S, cw]) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data, w = cv.width, h = cv.height, k = w / cw;
        const cx = w / 2, cy = h / 2, R = S * Math.sqrt(1.44 / 0.56) * k, gap = 3 * k;
        const at = (x, y) => { const j = 4 * (Math.round(y) * w + Math.round(x)); return [d[j], d[j + 1], d[j + 2]]; };
        // (how much the picture changes over 6 px across the circle of radius r, on the average round the circle)
        const ring = (r) => {
          let sum = 0, n = 0;
          for (let a = 0; a < 360; a += 0.5) {
            const c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
            const x0 = cx + (r - gap) * c, y0 = cy + (r - gap) * s, x1 = cx + (r + gap) * c, y1 = cy + (r + gap) * s;
            if (x0 < 1 || y0 < 1 || x1 < 1 || y1 < 1 || x0 > w - 2 || y0 > h - 2 || x1 > w - 2 || y1 > h - 2) continue;
            const p = at(x0, y0), q = at(x1, y1);
            sum += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); n++;
          }
          return n >= 300 ? sum / n : -1;
        };
        return { seam: ring(R), in60: ring(0.6 * R), in75: ring(0.75 * R), in88: ring(0.88 * R), R: R / k };
      }, [b64, geo.S, geo.w]));
      await P.waitForTimeout(450);
    }
    await ctx.close();
    // (against the picture's own change over the same 6 px, on three circles inside it)
    const ratio = got.map((m) => m.seam / Math.max(1, (m.in60 + m.in75 + m.in88) / 3));
    rows.push({ sig, geo, got, worst: Math.max(...ratio), measured: got.every((m) => m.seam >= 0 && m.in60 >= 0 && m.in75 >= 0 && m.in88 >= 0) });
  }
  for (const r of rows) {
    // (with the fault the change across the circle was 1.9 to 4.1 times the change across the circles inside; mended, 0.8 to 0.9)
    ok(r.geo.chart === 'stereo' && r.geo.moving && r.measured && r.worst < 1.4,
      `${r.sig}, stereographic, Play on: across the circle where the moving picture's second pass leaves the first pass's sheet the picture changes no more than it does across circles inside it: one picture, no "circular thing in the middle and the thing outside"`,
      `(the circle at ${r.got[0] ? r.got[0].R.toFixed(0) : '?'} px of a picture ${r.geo.w.toFixed(0)} px wide; in four frames the change across it was ${r.got.map((m) => m.seam.toFixed(0)).join(', ')}, across the circles inside ${r.got.map((m) => ((m.in60 + m.in75 + m.in88) / 3).toFixed(0)).join(', ')}: at most ${r.worst.toFixed(2)} times)`);
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 4);
