import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, baseFor, open } from '../harness.mjs';

// His note of Fri 18 Dec 2026, 13:32, from the iPad, on 732 unfolded: "I'm looking at the edges between tiles and they
// cut off at some point, so I want the edges between tiles to extend all the way to infinity."
// The cut was the pattern's own: at most 2200 edges, and none shorter than 0.015 of the disc's radius (tiling.js,
// OUTLINE). The class is every hyperbolic unfolding whose tile does not reach the rim: cone points, mirrors, a mirror
// with a cone point, a handle, a funnel; the disc and Klein's chart; his screens. A tile that reaches the rim keeps
// its cut: his note of Mon 14 Dec 2026, 22:13, on 24∞, asked that its edges be "essentially invisible" after a couple
// of recursions.
section('his note of Fri 18 Dec 2026, 13:32, on 732 unfolded ("I want the edges between tiles to extend all the way to infinity"): at the pattern the edges between the copies go out to the rim on every hyperbolic surface whose tile does not reach it', async () => {
  const err0 = errors.length;
  const at = async (P, hash) => {
    await P.goto(baseFor() + '#' + hash); await P.reload();
    return P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn && window.orbiflow.unfold.state().stop === 'pattern', null, { timeout: 60000 }).then(() => true, () => false);
  };
  // Thin dark lines across a circle of the pattern, by the picture: of 720 places on it, how many are darker than
  // both their neighbours two CSS px away along the circle. A line across the circle is such a dip; the step between
  // the print's two tones is none.
  const dipsOn = async (P, frac) => {
    const pts = await P.evaluate((frac) => {
      const U = window.orbiflow.unfold, out = [];
      const c = U.probe([0, 0, 0]).screen, e = U.probe([frac, 0, 0]).screen, da = 2 / Math.hypot(e[0] - c[0], e[1] - c[1]);
      for (let k = 0; k < 720; k++) {
        const a = (k * Math.PI) / 360, tri = [];
        for (const d of [-da, 0, da]) { const s = U.probe([frac * Math.cos(a + d), frac * Math.sin(a + d), 0]).screen; tri.push(s && s[2] ? [s[0], s[1]] : null); }
        out.push(tri);
      }
      return out;
    }, frac);
    const shot = await P.locator('#unfc').screenshot();
    return P.evaluate(async ([b64, pts]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, W, H).data, box = document.getElementById('unfc').getBoundingClientRect(), k = W / box.width;
      const lum = (p) => { const i = 4 * (Math.max(0, Math.min(H - 1, Math.round(p[1] * k))) * W + Math.max(0, Math.min(W - 1, Math.round(p[0] * k)))); return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; };
      let dips = 0, seen = 0;
      for (const t of pts) { if (!t[0] || !t[1] || !t[2]) continue; seen++; const a = lum(t[0]), m = lum(t[1]), b = lum(t[2]); if (m < a - 10 && m < b - 10) dips++; }
      return { dips, seen };
    }, [shot.toString('base64'), pts]);
  };
  // (sv=figure: since his note of Tue 22 Dec 2026, 12:28, a pillow whose closed surface wears its print opens in that print, which has no edges
  // of tiles; the sheet with its edges is the plain figure's)
  // [the surface, what else its address says, how far out its edges must go (a funnel's copies end at its own limit
  // points; in Klein's chart the same copies stand nearer the rim)]
  const cases = [['732', '&sv=figure', 0.97], ['*732', '', 0.97], ['2223', '&sv=figure', 0.97], ['3*4', '', 0.97], ['o2', '', 0.97], ['23f', '', 0.9], ['732', '&chart=klein', 0.99]];
  const bad = [], said = [], eye = [], eyeSaid = [];
  for (const id of ['ipad-chrome', 'laptop', 'pixel-10']) {
    const dev = pickDevices(id)[0];
    const { ctx, page: P } = await open({ ...contextOf(dev), colorScheme: 'light' }, 'k=732&tab=surface&theme=light&unf=1&sv=figure', true, true);
    for (const [sig, extra, reach] of cases) {
      const name = `${sig}${extra} on the ${id}`;
      if (!(await at(P, `k=${encodeURIComponent(sig)}&tab=surface&theme=light&unf=1${extra}`))) { bad.push(`${name}: the pattern did not come`); continue; }
      const s = await P.evaluate(() => { const u = window.orbiflow.unfold.state(); return { j: u.j, copies: u.copies, shown: u.shown, edges: u.edges, o: u.outlines }; });
      const o = s.o || {};
      // every edge of every copy is an outline; each is drawn by its copy or by the neighbour that shares it, so at
      // least a third of them are on the screen (a kaleidoscope's mirrors are shared by two, a pillow's seams too)
      const all = (s.copies - 1) * s.edges;
      if (!(s.j === 1 && s.shown === s.copies && o.whole === true && o.capped === false && o.of === all && o.n >= all / 3 && o.n <= all && o.faintest >= 0.3 - 1e-9 && o.far > reach && o.far <= 1 + 1e-6)) {
        bad.push(`${name}: ${o.n} of ${o.of} outlines drawn for ${s.copies} copies of ${s.edges} edges, the palest ${o.faintest}, out to ${o.far}, whole ${o.whole}, cut ${o.capped}`);
      }
      said.push(`${name} ${o.n} to ${Number(o.far).toFixed(3)}`);
    }
    // by the picture, on his surface: at 0.955 of the radius the edges cross the circle (they ended near 0.88: there were
    // 46, 28 and 22 such places of 720 on these three screens, and are 134, 100 and 155)
    if (await at(P, 'k=732&tab=surface&theme=light&unf=1&sv=figure')) {
      const d = await dipsOn(P, 0.955);
      eyeSaid.push(`${id} ${d.dips} of ${d.seen}`);
      if (!(d.seen >= 700 && d.dips >= 80)) eye.push(`732 on the ${id}: ${d.dips} of ${d.seen} places at 0.955 of the radius show a line across`);
    } else eye.push(`732 on the ${id}: the pattern did not come`);
    // a tile that reaches the rim keeps its cut and its fade
    for (const sig of ['24i', '*23i']) {
      if (!(await at(P, `k=${encodeURIComponent(sig)}&tab=surface&theme=light&unf=1`))) { bad.push(`${sig} on the ${id}: the pattern did not come`); continue; }
      const o = await P.evaluate(() => window.orbiflow.unfold.state().outlines);
      if (!(o && o.whole === false && o.of <= 2200 && o.n > 0)) bad.push(`${sig} on the ${id}: a tile that reaches the rim has ${o && o.of} outlines, whole ${o && o.whole}`);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === 21, 'on 732, ∗732, 2223, 3∗4, o2, 23f and 732 in Klein\'s chart, at the iPad, the laptop and the Pixel 10, every edge of every copy is handed to the renderer at the pattern, none paler than 0.3, the farthest within 3 in a hundred of the rim (a funnel\'s: 10); 24∞ and ∗23∞, whose tiles reach the rim, keep their cut',
    bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(eye.length === 0 && eyeSaid.length === 3, 'by the picture, on 732: at 0.955 of the radius, where no edge was drawn, 80 or more of 720 places on the circle show a line across it', eye.length ? eye.join('; ') : `(${eyeSaid.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
