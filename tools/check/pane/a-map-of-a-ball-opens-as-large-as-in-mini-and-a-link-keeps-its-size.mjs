import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { errors, ok, openBare, rest, section, waitFrames } from '../harness.mjs';

// His word of Wed 30 Dec 2026, asked whether Orbiflow Mini should open the stereographic map and Peirce's squares as large as this page did: "yes they should match, but maybe match full to the mini instead. Mini is meant to be a cleaner slate".
//
// test/mini-same-size.test.js and test/ball-maps.test.js hold the sizes in Node, on a pane of one shape. Here is the page as it is laid out. Its pane has another shape under the scissors on a phone, over the whole screen, and while the Surface is in front;
// and by that shape a link tells how near Mercator's strip is (src/page-address.js, zoomUnit). With the scissors on a phone it came a sixth too small on the day that this was made: its zoom was read before the cards stood.
const K = 1.8540746773013719, least = Math.min;
/** px to a unit of each map in a pane of w by h: as it opens, and at `z=1` of a link, the size that it opened with before. */
const OPENS = { stereo: (w, h) => 0.47 * least(w, h), peirce: (w, h) => (0.47 * least(w, h)) / K, mercator: (w, h) => least(w, h) / 5 };
const TOLD = { stereo: (w, h) => 0.65 * 0.47 * least(w, h), peirce: (w, h) => (0.39 * least(w, h)) / K, mercator: (w, h) => least((0.94 * w) / (2 * Math.PI), h / 5) };

/** A link at `z=1.4`, three steps of a wheel, and the key that brings the view home: what the address says of the zoom before that, and what the episode does. (On a slow machine the steps come in two bursts: from the first one's beginning to the last one's end) */
async function toldOf(page, chart) {
  await page.evaluate((words) => { location.hash = `#${words}`; }, `k=*532&chart=${chart}&print=quotient&marks=0&dec=0&full=0&z=1.4`); await waitFrames(page, 2); await rest(page);
  const z = () => page.evaluate(() => Number(new URLSearchParams(location.hash.slice(1)).get('z')));
  await page.evaluate(() => window.orbiflow.skipLog.flush('manual')); const first = await z();
  const [x, y] = await page.evaluate(() => { const r = document.querySelector('#c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await page.mouse.move(x, y); await page.keyboard.down('Control'); for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -60); await waitFrames(page, 2); } await page.keyboard.up('Control'); await rest(page); await page.waitForTimeout(500);
  const then = await z(); await page.click('#reset2'); await rest(page); await page.waitForTimeout(500);
  const got = await page.evaluate(() => { const e = window.orbiflow.skipLog.flush('manual'), v = window.orbiflow.paintView(), of = (op) => { const all = (e?.trace ?? []).filter((s) => s.op === op && Number.isFinite(s.from)); return all.length ? [all[0].from, all.at(-1).to] : null; }; return { zoom: e?.zoom, range: e?.diagnostics?.zoomRange, step: of('zoom'), home: of('centre'), W: v.W, H: v.H }; });
  return { chart, z: then, first, ...got };
}

section('his word of Wed 30 Dec 2026 ("match full to the mini"): the stereographic map, Peirce\'s square and Mercator\'s strip open as large as in Orbiflow Mini, and a link that says a zoom opens as it did, whatever is laid beside the picture', async () => {
  const err0 = errors.length, bad = [], told = [], shapes = new Set(); let asked = 0;
  for (const id of ['laptop', 'laptop-frame', 'pixel-10']) {
    const { ctx, page } = await openBare(contextOf(pickDevices(id)[0]), 'k=*532&print=quotient&marks=0');
    // (each layout after another one, for an address is read while the page still has the one before; and the whole screen last, for it stays)
    for (const layouts of [['', '&dec=1', '&tab=surface'], ['&full=1']]) for (const chart of Object.keys(OPENS)) for (const z of ['', '1.4']) for (const beside of layouts) {
      const words = `k=*532&chart=${chart}&print=quotient&marks=0${beside}${z && `&z=${z}`}`;
      await page.evaluate((words) => { location.hash = `#${words}`; }, words); await waitFrames(page, 2); await rest(page);
      if (/tab=surface/.test(beside)) { await page.evaluate(() => window.orbiflow.setMain('pattern')); await waitFrames(page, 2); await rest(page); }
      const r = await page.evaluate(() => { const v = window.orbiflow.paintView(); return { chart: v.chart, S: v.sphereGeom?.S, W: v.W, H: v.H, z: new URLSearchParams(location.hash.slice(1)).get('z') ?? '' }; });
      const want = z ? z * TOLD[chart](r.W, r.H) : OPENS[chart](r.W, r.H); asked++; shapes.add(`${Math.round(r.W)} by ${Math.round(r.H)}`);
      if (!(r.chart === chart && Math.abs(r.S / want - 1) < 1e-3 && r.z === z)) bad.push(`${id}, ${words}: ${r.chart}, ${r.S?.toFixed(1)} px to a unit and not ${want.toFixed(1)}, in ${Math.round(r.W)} by ${Math.round(r.H)}; the address says ${r.z || 'no zoom'}`);
    }
    if (id === 'laptop-frame') for (const chart of Object.keys(OPENS)) told.push(await toldOf(page, chart));
    await ctx.close();
  }
  ok(bad.length === 0, 'with no word of a zoom each has the size of Mini, with one that of the link, and the address goes on saying it so', bad.length ? bad.slice(0, 6).join(' | ') : `(${asked} views in panes of ${[...shapes].join(', ')} px)`);
  // (a replay of the visit opens by these numbers. Of the four places where the record hears of a zoom no other check knows)
  const near = (a, b) => Math.abs(a - b) < 0.02, off = told.filter(({ chart, z, first, zoom, range, step, home, W, H }) => { const opens = OPENS[chart](W, H) / TOLD[chart](W, H); return !(near(range?.start, 1.4) && near(range?.end, opens) && near(zoom, opens) && near(step?.[0], 1.4) && Math.abs(step?.[1] / z - 1) < 0.05 && near(home?.[0], z) && near(home?.[1], opens) && first === 1.4); });
  ok(told.length === 3 && off.length === 0, 'and the page\'s record of the visit tells the zoom by the number that the address has: as the view stands, over its whole way, in the steps of a wheel, and as the key brings it home', JSON.stringify(off.length ? off : told).slice(0, 700));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 16);
