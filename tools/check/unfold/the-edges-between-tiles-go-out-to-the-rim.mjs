import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, open, rest, waitFrames } from '../harness.mjs';
import { isUp, load, shownAt } from '../helpers/opens.mjs';

// His note of Fri 18 Dec 2026, 13:32, from the iPad, on 732 unfolded: "I'm looking at the edges between tiles and they
// cut off at some point, so I want the edges between tiles to extend all the way to infinity."
// The class is every hyperbolic unfolding whose tile does not reach the rim: cone points, mirrors, a mirror
// with a cone point, a handle, a funnel; the disc and Klein's chart; his screens. A tile that reaches the rim keeps
// its cut: his note of Mon 14 Dec 2026, 22:13, on 24∞, asked that its edges be "essentially invisible" after a couple
// of recursions.
// (Since Thu 24 Dec 2026 the stage draws them, each side of each copy as wide as any other, and paler toward the rim by the place where it is: src/open-edges.js. So what was asked of the palest line is asked
// of the picture; and how far out they go is asked of the side where they go least far, and not only of the one where they go farthest. A pattern has at most 1200 copies there, and the smallest triangles
// come to 0.945 of the way with those. So the edges of a small tile are a net of thousands more: open-copies.js)
section('his note of Fri 18 Dec 2026, 13:32, on 732 unfolded ("I want the edges between tiles to extend all the way to infinity"): at the pattern the edges between the copies go out to the rim on every hyperbolic surface whose tile does not reach it', async () => {
  const err0 = errors.length;
  const at = async (P, hash) => { await load(P, hash); if (!(await isUp(P))) return false; await rest(P); await waitFrames(P, 3); return P.evaluate(() => window.orbiflow.unfold.state().stop === 'pattern'); };
  // Thin dark lines across a circle of the pattern, by the picture: of 720 places on it, how many are darker than both their neighbours two CSS px away along the circle.
  // A line across the circle is such a dip; the step between the two tones of a tile is none.
  const dipsOn = async (P, frac) => {
    const step = await P.evaluate((frac) => { const U = window.orbiflow.unfold, c = U.probe([0, 0, 0]).screen, e = U.probe([frac, 0, 0]).screen; return 2 / Math.hypot(e[0] - c[0], e[1] - c[1]); }, frac);
    const places = [];
    for (let k = 0; k < 720; k++) for (const d of [-step, 0, step]) places.push([frac * Math.cos((k * Math.PI) / 360 + d), frac * Math.sin((k * Math.PI) / 360 + d), 0]);
    const light = (await shownAt(P, places)).seen.map((c) => c && 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
    let dips = 0, seen = 0;
    for (let k = 0; k < 720; k++) { const [a, m, b] = light.slice(3 * k, 3 * k + 3); if (a === null || m === null || b === null) continue; seen++; if (m < a - 10 && m < b - 10) dips++; }
    return { dips, seen };
  };
  // [the surface, what else its address says, how far out its edges must go on the side where they go least far (none do where a funnel has a side of the rim for itself; in Klein's chart the same copies
  // stand nearer the rim)]. His address, in a print, and under Plain
  const cases = [['732', '', 0.97], ['732', '&coat=plane', 0.97], ['*732', '', 0.97], ['2223', '', 0.97], ['3*4', '', 0.97], ['o2', '', 0.97], ['23f', '', 0], ['732', '&chart=klein', 0.99]];
  const bad = [], said = [], eye = [], eyeSaid = [];
  for (const id of ['ipad-chrome', 'laptop', 'pixel-10']) {
    const dev = pickDevices(id)[0];
    const { ctx, page: P } = await open({ ...contextOf(dev), colorScheme: 'light' }, 'k=732&tab=surface&theme=light&unf=1', true, true);
    for (const [sig, extra, reach] of cases) {
      const name = `${sig}${extra} on the ${id}`;
      if (!(await at(P, `k=${encodeURIComponent(sig)}&tab=surface&theme=light&unf=1${extra}`))) { bad.push(`${name}: the pattern did not come`); continue; }
      const s = await P.evaluate(() => { const u = window.orbiflow.unfold.state(); return { j: u.j, copies: u.copies, shown: u.shown, edges: u.edges, own: u.own, o: u.outlines }; });
      // (every edge of every copy, and of the net's tiles beyond them. A funnel has few copies: what lies past its waist is no tile)
      const o = s.o || {}, all = (s.copies - 1) * s.edges;
      if (!(s.own && s.j === 1 && s.copies > (reach ? 100 : 20) && s.shown === s.copies && o.whole === true && o.of >= all && o.n === o.of && o.near >= reach && o.far > 0.97 && o.far <= 1 + 1e-6)) bad.push(`${name}: ${o.n} of ${o.of} edges drawn for ${s.copies} copies of ${s.edges} edges, out to ${o.far}, and ${o.near} where they go least far, whole ${o.whole}`);
      said.push(`${name} ${o.n} to ${Number(o.far).toFixed(3)}, ${Number(o.near).toFixed(3)}`);
    }
    // by the picture, on his surface: at 0.955 of the radius the edges cross the circle (they ended near 0.88: there were 46, 28 and 22 such places of 720 on these three screens)
    // (under Plain no print has lines of its own beside them. A small tile's edges are paler, lest the rim be a dark ring: src/open-edges.js. On the phone, whose disc is 400 px wide, a tile there is some ten
    // px large, and between two places two px apart there is less to see of its lines: more than twice as many as there were are asked there)
    // (with the generators hidden, here and below: since Mon 28 Dec 2026 they are twice as large, and a mirror in the print is a line across the circle as an edge is: 87 on ∗23∞, for 17 before)
    for (const extra of ['', '&coat=plane']) {
      const least = extra && id === 'pixel-10' ? 50 : 80;
      if (!(await at(P, `k=732&tab=surface&theme=light&unf=1&marks=0${extra}`))) { eye.push(`732${extra} on the ${id}: the pattern did not come`); continue; }
      const d = await dipsOn(P, 0.955);
      eyeSaid.push(`${id}${extra ? ', Plain' : ''} ${d.dips} of ${d.seen}`);
      if (!(d.seen >= 700 && d.dips >= least)) eye.push(`732${extra} on the ${id}: ${d.dips} of ${d.seen} places at 0.955 of the radius show a line across`);
    }
    // a tile that reaches the rim keeps its cut
    for (const sig of ['24i', '*23i']) {
      if (!(await at(P, `k=${encodeURIComponent(sig)}&tab=surface&theme=light&unf=1&marks=0`))) { bad.push(`${sig} on the ${id}: the pattern did not come`); continue; }
      const o = await P.evaluate(() => window.orbiflow.unfold.state().outlines), d = await dipsOn(P, 0.955);
      if (!(o && o.whole === false && o.n > 0 && 4 * o.n < o.of && d.dips < 80)) bad.push(`${sig} on the ${id}: a tile that reaches the rim has ${o && o.n} of ${o && o.of} edges, whole ${o && o.whole}; ${d.dips} of ${d.seen} places at 0.955 of the radius show a line across`);
      said.push(`${sig} on the ${id} ${o.n} of ${o.of}, ${d.dips} lines`);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === 30, 'on 732, ∗732, 2223, 3∗4, o2, 23f and 732 in Klein\'s chart, at the iPad, the laptop and the Pixel 10, every edge of every copy is drawn at the pattern, out to within 3 in a hundred of the rim on every side (a funnel\'s side of it is its own); 24∞ and ∗23∞, whose tiles reach the rim, have those of their first few copies',
    bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(eye.length === 0 && eyeSaid.length === 6, 'by the picture, on 732 in its print and under Plain: at 0.955 of the radius, where no edge was drawn, 80 or more of 720 places on the circle show a line across it (50 under Plain on the phone)', eye.length ? eye.join('; ') : `(${eyeSaid.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 4).join(' | '));
}, 60);
