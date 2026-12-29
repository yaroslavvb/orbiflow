import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open } from '../harness.mjs';

// The corners of a zipped mirror are points of its rim, each with a bead in its colour and the sign of its order, as on the
// Surface's own figure (src/zipcrown.js). Which corners a surface has is held to the figure in node, and that none stands on anything
// else, on every surface (test/zip-corners.test.js).
section('his note of Wed 23 Dec 2026, 12:38, on ∗22∗ ("if I do the zip it up, the cones are missing"): the corners of a zipped mirror are points of its rim, each with its bead and the sign of its order', async () => {
  const err0 = errors.length;
  const cases = [
    ['*22*', [2, 2]], ['*23*', [2, 3]], ['3*2', [2]], ['2*32', [2, 3]], ['2*22', [2, 2]], ['4*3', [3]], ['3*4', [4]], ['33*23', [2, 3]], ['o*23', [2, 3]], ['2*2*3', [2, 3]], ['*23*45', [2, 3, 4, 5]],
    ['o*i', [Infinity]], ['22*i', [Infinity]], ['333*i', [Infinity]], ['2*ii', [Infinity, Infinity]],
    // (a mirror alone, which was not zipped until his note of Mon 28 Dec 2026, 14:43: with as many corners as the catalogue has, at infinity, and open in places)
    ['*22', [2, 2]], ['*237', [2, 3, 7]], ['*288', [2, 8, 8]], ['*2222', [2, 2, 2, 2]], ['*222222', [2, 2, 2, 2, 2, 2]], ['*23i', [2, 3, Infinity]], ['*iii', [Infinity, Infinity, Infinity]], ['*22i', [2, 2]], ['*5.', [5]],
    ['**', []], ['2*', []], ['o*', []], ['fff', []], ['xx', []], ['5.', []], ['*ii', []],
  ];
  const bad = [], beads = [], strip = [], crowds = [], late = [], said = [];
  /** How far the place p is outside a cone point's spike, px, on a ball of radius r: a wedge, as wide at its foot as the foot is. */
  const outside = (p, { foot: f, tip, wide }, r) => { const v = [tip[0] - f[0], tip[1] - f[1]], t = Math.max(0, Math.min(1, ((p[0] - f[0]) * v[0] + (p[1] - f[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1))); return Math.hypot(p[0] - f[0] - t * v[0], p[1] - f[1] - t * v[1]) - r * Math.sin(wide) * (1 - t); };
  for (const [id, theme] of [['laptop', 'dark'], ['laptop', 'light'], ['ipad-chrome', 'dark'], ['pixel-10', 'light']]) {
    const { ctx, page: P } = await open(contextOf(pickDevices(id)[0], { colorScheme: theme }), 'k=*22*&tab=surface&gk=zip&zip=3', true, true);
    for (const [sig, want] of cases) {
      await P.evaluate((h) => { location.hash = h; }, `k=${encodeURIComponent(sig)}&tab=surface&gk=zip&zip=99`);
      // (the pane fades in as it opens: a still taken in the middle of that has the beads paler, or darker by night)
      await P.waitForFunction((sig) => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && z.pos === z.steps && !z.busy && !document.getElementById('zip-stage').style.opacity && window.orbiflow.state().address.includes(encodeURIComponent(sig).replace(/%2A/g, '*')); }, sig, { timeout: 30000 }).catch(() => null);
      await waitFrames(P, 3);
      const z = await P.evaluate(() => { const s = window.orbiflow.zip.state(), c = document.getElementById('zipc').getBoundingClientRect(), n = document.getElementById('zip-nav').getBoundingClientRect(); return { corners: s.corners, marks: s.marks.filter((m) => m.kind === 'corner'), cones: s.cones, signs: s.marks, r: s.ball.r, w: c.width, h: c.height, foot: n.top - c.top, steps: s.steps }; });
      const order = (o) => (Number.isFinite(o) ? o : Infinity), sorted = (list) => list.map((q) => order(q.order)).sort((a, b) => a - b).join(), where = `${id}/${theme}/${sig}`;
      if (sorted(z.corners) !== want.join() || sorted(z.marks) !== want.join()) { bad.push(`${where}: points ${sorted(z.corners) || 'none'}, signs ${sorted(z.marks) || 'none'} for ${want.join() || 'none'}`); continue; }
      for (const c of z.corners) {
        const m = z.marks.find((q) => q.id === c.id), long = c.tip && c.foot ? Math.hypot(c.tip[0] - c.foot[0], c.tip[1] - c.foot[1]) : 0;
        if (!(c.tip && c.foot && c.height > 0.25 && c.grow === 1 && long > 0.05 * Math.min(z.w, z.h) && Math.hypot(m.x - c.foot[0], m.y - c.foot[1]) > long + 6)) bad.push(`${where}, the corner of order ${c.order}: ${c.height.toFixed(2)} long, its foot at ${c.foot}, its tip at ${c.tip}, its sign at ${m.x.toFixed(0)}, ${m.y.toFixed(0)}`);
        if (!(m.x > 6 && m.x < z.w - 6 && m.y > 6 && m.y < z.foot - 6)) strip.push(`${where}: the sign of the corner of order ${c.order} at ${m.x.toFixed(0)}, ${m.y.toFixed(0)} of ${z.w} by ${z.foot.toFixed(0)} above the strip`);
        // (24 px: a sign is 12 px across, and so is the bead of a corner)
        const near = [...z.cones.flatMap((q) => [outside(c.tip, q, z.r), outside([m.x, m.y], q, z.r)].map((d) => [d - 4, `the spike of ${q.id}`])), ...z.signs.filter((q) => q.id !== c.id).map((q) => [Math.hypot(q.x - m.x, q.y - m.y) - 24, `the sign of ${q.id}`])].sort((a, b) => a[0] - b[0])[0];
        if (near && near[0] < 0) crowds.push(`${where}: the corner of order ${c.order} and ${near[1]}, ${(-near[0]).toFixed(0)} px too near`);
        said.push(long);
      }
      if (!z.corners.length) continue;
      // by the picture: the bead at the tip, in the colour of the sign beyond it
      const shot = (await P.locator('#zipc').screenshot()).toString('base64');
      const off = await P.evaluate(async ([b64, tips]) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const o = document.createElement('canvas'); o.width = img.width; o.height = img.height;
        const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const k = img.width / document.getElementById('zipc').getBoundingClientRect().width;
        return tips.map(({ tip, fill }) => { g.fillStyle = fill; const hex = parseInt(g.fillStyle.slice(1), 16), d = g.getImageData(Math.round(k * tip[0]), Math.round(k * tip[1]), 1, 1).data; return Math.max(Math.abs(d[0] - (hex >> 16)), Math.abs(d[1] - ((hex >> 8) & 255)), Math.abs(d[2] - (hex & 255))); });
      }, [shot, z.corners.map((c) => ({ tip: c.tip, fill: z.marks.find((q) => q.id === c.id).fill }))]);
      off.forEach((d, i) => { if (d > 40) beads.push(`${where}: at the tip of the corner of order ${z.corners[i].order} the picture is ${d} from its colour`); });
      // they rise while their mirror's hole goes to its place, and not before
      if (id === 'laptop' && theme === 'dark' && ['*22*', '3*2', '22*i'].includes(sig)) {
        const at = async (x) => { await P.evaluate((x) => window.orbiflow.zip.to(x), x); await waitFrames(P, 2); return P.evaluate(() => window.orbiflow.zip.state().corners); };
        const none = await at(z.steps - 0.5), some = await at(z.steps - 0.08), all = await at(z.steps - 0.002);
        const far = Math.max(...all.map((c) => { const q = z.corners.find((x) => x.id === c.id); return Math.hypot(c.tip[0] - q.tip[0], c.tip[1] - q.tip[1]); }));
        if (!(none.every((c) => c.grow === 0) && some.length === want.length && some.every((c) => c.grow > 0.2 && c.grow < 0.98) && far < 6)) late.push(`${sig}: ${none.map((c) => c.grow).join() || 'none'} half way, ${some.map((c) => c.grow.toFixed(2)).join()} near the end, and ${far.toFixed(1)} px from its place as the step lands`);
      }
    }
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === 4 * cases.reduce((s, [, w]) => s + w.length, 0), 'zipped to the end, a mirror has a point for each of its corners and the sign of its order beyond it, on surfaces with one mirror and with two, beside a handle and beside cone points, and at infinity; a mirror without corners, a funnel and a crosscap have none', bad.length ? bad.slice(0, 8).join('; ') : `(${said.length} points, ${Math.min(...said).toFixed(0)} to ${Math.max(...said).toFixed(0)} px long)`);
  ok(beads.length === 0, 'by the picture each point ends in a bead of its corner\'s colour', beads.slice(0, 6).join('; '));
  ok(strip.length === 0, 'every sign is in the picture and clear of the strip of keys, on the laptop, the iPad and the Pixel 10', strip.slice(0, 6).join('; '));
  ok(crowds.length === 0, 'no bead and no sign of a corner lies on a cone point or by another sign', crowds.slice(0, 6).join('; '));
  ok(late.length === 0, 'they rise at the end of the step that zips the mirror, and stand where the next picture has them as it lands', late.join('; '));
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 24);
