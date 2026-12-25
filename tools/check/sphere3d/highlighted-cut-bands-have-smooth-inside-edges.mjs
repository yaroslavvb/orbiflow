import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { stands, shapeOf } from '../helpers/cut-shape.mjs';

// ---- n-1214-131537: highlighted ball/end cut bands have smooth inside edges ----
// Until Thu 24 Dec 2026 the figure that is cut was made of balls and necks, and the yellow band of a chosen end lay over a ball in teeth, where
// the neck's skirt came through the ball's faces. The page has a meter of such teeth (src/cut-band-jagged.js), and this section went by it.
// Now the page's own closed shape is cut (src/body-figure.js). It is one mesh, the band is a cuff along the rim of the cut, and there is no
// ball for a neck to come through. So the inside edge of every band is measured in the picture itself: it has to be a smooth curve, to a part
// of a pixel, with no crack along it. And the page's own meter, which measures the same edges in its mesh since that day (src/cut-band-edge.js),
// has to see each band that is measured here, and to find none jagged.

/**
 * The bands of the chosen side of a cut, looked at in the sharp picture. a, b: a point on either rim of the cut, in the stage's world, where the eye is nearest. Lines are laid across the band, from
 * the gap into the figure, two pixels of the canvas from one another, and each tells where the band's inside edge is, to a part of a pixel. What is left of that when the smooth line through the places
 * beside it is taken away is a tooth. -> [{ lines, half, bare, rms, max } for the band at a, and for the one at b], px of the canvas: half, how far the band goes to either side of its middle; bare, how
 * many places along the edge have nothing of the figure
 */
const bandsAt = (page, a, b) => page.evaluate(([a, b]) => {
  const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
  o.width = c.width; o.height = c.height;
  const g = o.getContext('2d', { willReadFrequently: true });
  S.expose({ ...S.view }); g.drawImage(c, 0, 0);
  const img = g.getImageData(0, 0, o.width, o.height).data, k = c.width / c.getBoundingClientRect().width, W = o.width, H = o.height;
  // (how yellow a place is, red above blue; how much of the figure is there; and the same against its red, for the shade. The chosen band has .75 of that, the shape's gold inside .4, and its teal none)
  const at = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    if (x0 < 0 || y0 < 0 || x0 + 1 >= W || y0 + 1 >= H) return null;
    let red = 0, blue = 0, cover = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const w = (i ? fx : 1 - fx) * (j ? fy : 1 - fy), q = 4 * ((y0 + j) * W + x0 + i); red += w * img[q]; blue += w * img[q + 2]; cover += w * img[q + 3]; }
    return [red - blue, cover, (red - blue) / Math.max(1, red)];
  };
  const look = (from, to) => {
    const p = S.project(from), q = S.project(to), l = Math.hypot(p.x - q.x, p.y - q.y) || 1, d = [(p.x - q.x) / l, (p.y - q.y) / l], u = [-d[1], d[0]], x0 = p.x * k, y0 = p.y * k;
    const on = (s, t) => at(x0 + u[0] * s + d[0] * t, y0 + u[1] * s + d[1] * t);
    // (a bead stands on either rim since Thu 24 Dec 2026, body-twist.js, and a chosen end's is of its band's color: the lines that go through one tell of it and not of the band)
    // (how large one is there: the three ways of its radius on the screen, whose squares are twice that of the circle it is seen as)
    const beads = S.rimBeads().map((b) => { const m = S.project(b.at), r = k * Math.sqrt([0, 1, 2].reduce((sum, i) => { const q = S.project(b.at.map((v, j) => v + (j === i ? b.r : 0))); return sum + ((q.x - m.x) ** 2 + (q.y - m.y) ** 2) / 2; }, 0)); return { s: (m.x * k - x0) * u[0] + (m.y * k - y0) * u[1], r: 1.15 * r + 3 }; }), hidden = (s) => beads.some((b) => Math.abs(s - b.s) < b.r);
    /** Where the band's inside edge is on the line s: two pixels of the band, and then the figure's own teal behind it. (The line may meet the other band first, or this one's far wall: the gap or the gold inside is behind that) */
    const edgeOn = (s) => {
      let last = null, since = 0;
      for (let t = -1.2 * l * k; t < 130 * k; t += 0.25) {
        const v = on(s, t);
        if (!v) return null;
        if (since < 8) since = v[2] > 0.55 && v[1] > 245 ? since + 1 : 0;
        else if (v[0] < 60) {
          const inside = t - 0.25 * ((60 - v[0]) / Math.max(1e-6, last - v[0])), behind = on(s, inside + 3 * k);
          if (behind && behind[0] < -8 && behind[1] > 245) return inside;
          since = 0;
        }
        last = v[0];
      }
      return null;
    };
    // (either way until the edge is at its end: where it jumps, or 24 lines have none. The point it begins from may be at the very side of the figure, and the first lines meet nothing)
    let edges = [], under = 0;
    for (const way of [1, -1]) for (let s = way < 0 ? -2 : 0, missed = 0, over = 0, was = way < 0 && edges[0]?.[0] === 0 ? edges[0][1] : null; missed < (was === null ? 80 * k : 24) && Math.abs(s) < 600 * k; s += 2 * way) {
      if (hidden(s)) { over++; under++; continue; }
      const inside = edgeOn(s);
      if (inside === null) { missed++; continue; }
      if (was !== null && Math.abs(inside - was) > 8 * (1 + missed + over)) break;
      let bare = 0;
      for (let t = inside - 2 * k; t < inside + 3 * k; t += 0.5) if (on(s, t)[1] < 245) bare++;
      missed = over = 0; was = inside;
      edges.push([s, inside, bare]);
    }
    edges.sort((e, f) => e[0] - f[0]);
    if (edges.length < 20) return { lines: edges.length, bare: 0, rms: 0, max: 0, half: 0 };
    // how far each place is off the smooth line through those beside it, a fifth of the band's half to either side: a parabola, by least squares. Told square to the edge
    const half = (edges.at(-1)[0] - edges[0][0]) / 2, w = Math.max(24, 0.2 * half), off = [];
    let bare = 0;
    for (const [s, t, none] of edges) {
      if (s - w < edges[0][0] || s + w > edges.at(-1)[0]) continue;
      const M = Array.from({ length: 3 }, () => [0, 0, 0, 0]);
      for (const [q, v] of edges) { const x = (q - s) / w; if (Math.abs(x) > 1) continue; const B = [1, x, x * x]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += B[i] * B[j]; M[i][3] += B[i] * v; } }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let q = i; q < 4; q++) M[j][q] -= f * M[i][q]; }
      off.push((t - M[0][3] / M[0][0]) / Math.hypot(1, M[1][3] / M[1][1] / w)); bare += none;
    }
    return { lines: off.length + under, under, bare, half: Math.round(half), rms: +Math.sqrt(off.reduce((s, v) => s + v * v, 0) / Math.max(1, off.length)).toFixed(3), max: +Math.max(0, ...off.map(Math.abs)).toFixed(3) };
  };
  return [look(a, b), look(b, a)];
}, [a, b]);

/** For a handle the points that its two names mark, and for another cut a point of the rim of either piece, where the eye is nearest to the cut. */
const rimsBy = (s, c) => {
  if (s.names[c + '-']) return [s.names[c + '-'].x, s.names[c + '+'].x];
  const x = s.numbers[c].x, off = (q) => Math.hypot(...q.map((v, k) => v - x[k]));
  const near = s.pieces.map((p) => p.rims.flat().reduce((a, b) => (a && off(a) <= off(b) ? a : b), null)).filter(Boolean).sort((a, b) => off(a) - off(b));
  return near.length > 1 ? near.slice(0, 2) : null;
};
/** The eye in front of the cut c, a third of a radian aside, and `tilt` above or below. choose: its ends are chosen, as a tap on them does. */
async function facing(page, c, { zoom, tilt, choose = false }) {
  const s = await stands(page);
  await page.evaluate(([c, x, zoom, tilt, choose]) => {
    const S = window.orbiflow.stage, d = x.map((v, k) => v - S.pose.centre[k]), el = Math.asin(d[2] / Math.hypot(...d));
    if (choose) S.setPose(S.pose, { ...S.deco, selected: new Set([c, c + '-', c + '+']) });
    S.view = { az: Math.atan2(-d[0], d[1]) + 0.35, el: el + (el > 0 ? -tilt : tilt), zoom, roll: 0 };
    S.render(performance.now());
  }, [c, s.numbers[c].x, zoom, tilt, choose]);
  await page.waitForTimeout(150);
  const own = await page.waitForFunction(() => window.orbiflow.stage.cutBandInfo(), null, { timeout: 3000 }).then((h) => h.jsonValue(), () => null);
  return Object.assign(await bandsAt(page, ...rimsBy(await shapeOf(page), c)), { own });
}
/** Does the page's own meter see the bands that were measured in the picture, all of them as smooth as they are there? */
const agrees = (bands) => !!bands.own && bands.own.checked >= bands.filter((b) => b.lines >= 60).length && bands.own.jagged === 0;
const its = ({ own }) => (own ? `the page's meter: ${own.jagged} of ${own.checked} jagged, ${own.maxPx} css px at the most` : "the page's meter says nothing");
/**
 * Limits as they were for the bands on a ball: half a pixel of the canvas in the mean, and nine tenths at the most. No band was as wide then as a cut round the whole figure is now, up to 880 px to either
 * side. Its edge has corners as every line of a mesh has, some 1.3 px there: from 500 px on, more than his handle has at 2.5 times, the most goes up with the width. And beside a bead (under: so many
 * lines go through one) the smooth line is told from one side alone: a tenth more.
 */
const smooth = (bands, lines, most = 0.9) => bands.every((b) => b.lines >= lines && b.bare === 0 && b.rms < 0.5 && b.max < most * (b.under ? 1.1 : 1) * Math.max(1, b.half / 500));
const say = (bands) => bands.map((b) => `${b.half} px to either side, ${b.rms} px off in the mean and ${b.max} at the most${b.lines < 60 ? `, ${b.lines} lines` : ''}${b.bare ? `, ${b.bare} bare` : ''}`).join(' and ');
const sane = (page) => page.evaluate(() => { const m = window.orbiflow.stage.meshStats(), a = window.orbiflow.fidelity.get().anomalies.filter((x) => x.kind === 'cut-band-jagged').length; return { ok: m.nonFiniteVerts === 0 && m.glErr === 0 && a === 0, jagged: a }; });

section('his note of Mon 14 Dec 2026, 13:15 (n-1214-131537): highlighted cut bands have smooth inside edges across every ball-end join', async () => {
  const err0 = errors.length;
  const HASH = 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_-0.226_4&print=chain&marks=0&v=0_0.3863447319_0.5149846874_1.746038839&eye=-0.288_0.341_1_0.108&s=aA&tab=surface&coat=plane';

  // 1. his o**, with both ends of its handle chosen by the address: as large as the page shows it, and 2.5 times
  const themes = [];
  for (const scheme of ['dark', 'light']) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0], { colorScheme: scheme }), HASH + (scheme === 'light' ? '&theme=light' : ''));
    await rest(P);
    themes.push({ scheme, one: await facing(P, 'c1', { zoom: 1, tilt: 0.35 }), near: await facing(P, 'c1', { zoom: 2.5, tilt: 0.1 }), sane: await sane(P) });
    await ctx.close();
  }
  ok(themes.every((t) => t.sane.ok && smooth(t.one, 60)), 'o** cut handle highlighted: the inside edges of both bands are smooth, dark and light, and the page counts no jagged band',
    `(${themes.map((t) => `${t.scheme}: ${say(t.one)}`).join('; ')})`);
  ok(themes.every((t) => smooth(t.near, 150)), 'rendered inner yellow edge at 2.5x zoom has zero hairline cracks and smooth sub-pixel contour in both themes',
    `(${themes.map((t) => `${t.scheme}: ${say(t.near)}`).join('; ')})`);

  ok(themes.every((t) => agrees(t.one) && agrees(t.near) && t.one.own.handleEnds === t.one.own.checked), 'the page\'s own meter sees the two bands as ends of a handle, and none as jagged', `(${themes.map((t) => `${t.scheme}: ${its(t.one)}; near ${its(t.near)}`).join('; ')})`);

  // 2. Principle 0: every kind of cut that has a band. Handles, cuts between two pieces, those on a cushion of six points, the neck of a crown. (The first cut of 234567 goes round its smallest
  //    end, P and Q, and no eye has both of its bands well in sight)
  const SWEEP = [
    ['the cut of o**', HASH.replace('&s=aA', ''), ['c4']],
    ['the handles of oo', 'k=oo&dec=1&tab=surface&coat=plane', ['c1', 'c2']],
    ['those of ooo', 'k=ooo&dec=1&tab=surface&coat=plane', ['c1', 'c2', 'c3']],
    ['that of oxx', 'k=oxx&dec=1&tab=surface&coat=plane', ['c1']],
    ['the cut of 3333', 'k=3333&p=01a.a23&c=2.63392_0_1&dec=1&tab=surface&coat=plane', ['c1']],
    ['the cuts of 234567', 'k=234567&p=01a.a2b.b3c.c45&c=2.4_0_1/2.4_0_2/2.4_0_3&dec=1&tab=surface&coat=plane', ['c2', 'c3']],
    // (seen from the side. The mesh has few points round so thin a ring, and its corners are larger for that: 1.07 px)
    ['the neck of 333*4', 'k=333*4&dec=1&tab=surface&coat=plane', ['c1'], 1.1, 1.3],
  ];
  const wrong = [], most = { rms: 0, max: 0, bands: 0 };
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), SWEEP[0][1]);
    for (const [label, hash, cuts, tilt = 0.2, limit = 0.9] of SWEEP) {
      await P.evaluate((h) => { location.hash = h; }, hash);
      await P.waitForTimeout(200);
      await rest(P);
      for (const c of cuts) {
        const bands = await facing(P, c, { zoom: 1.8, tilt, choose: true });
        for (const b of bands) { most.bands++; most.rms = Math.max(most.rms, b.rms); most.max = Math.max(most.max, b.max); }
        if (!smooth(bands, 60, limit)) wrong.push(`${label}, ${c}: ${say(bands)}`);
        if (!(limit > 0.9 ? bands.own?.checked : agrees(bands))) wrong.push(`${label}, ${c}: ${its(bands)}`);
      }
      const s = await sane(P);
      if (!s.ok) wrong.push(`${label}: its mesh or its card is not sane, or ${s.jagged} jagged bands are counted`);
    }
    await ctx.close();
  }
  ok(!wrong.length && most.bands === 22, 'every highlighted band across orbifold families, of handles, of cuts between two pieces and of a crown\'s neck, has smooth inside edges', wrong.length ? wrong.join('; ') : `(${most.bands} bands: ${most.rms} px in the mean at the most, ${most.max} at the most)`);

  // 3. Multi-device screen sweep (laptop, ipad-chrome, pixel-10) on o** at 1.8x zoom.
  const devices = [];
  for (const dev of pickDevices('laptop,ipad-chrome,pixel-10')) {
    const { ctx, page: P } = await openBare(contextOf(dev), HASH);
    await rest(P);
    devices.push({ id: dev.id, bands: await facing(P, 'c1', { zoom: 1.8, tilt: 0.1 }), sane: await sane(P) });
    await ctx.close();
  }
  ok(devices.every((d) => d.sane.ok && smooth(d.bands, 40) && agrees(d.bands)), 'multi-device sweep (laptop, ipad-chrome, pixel-10): the bands stay smooth on every screen',
    `(${devices.map((d) => `${d.id}: ${say(d.bands)}; ${its(d.bands)}`).join('; ')})`);
  ok(errors.length === err0, 'no page or console errors across the cut-band sweep', `(${errors.length - err0} new errors)`);
}, 5);
